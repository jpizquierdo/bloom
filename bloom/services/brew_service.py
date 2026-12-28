"""Brew business logic: ownership, the domain EY calculation, and serialization."""

from decimal import Decimal

from sqlalchemy.orm import Session

from bloom.core.config import get_settings
from bloom.core.logger import get_logger
from bloom.db.models.bean_lot import BeanLot
from bloom.db.models.brew import Brew
from bloom.db.models.recipe import Recipe
from bloom.db.models.user import User
from bloom.domain.calculations import brew_ratio, classify_extraction, extraction_yield
from bloom.repositories import brews as brews_repo
from bloom.schemas.brew import BrewCreate, BrewFilters, BrewRead, BrewUpdate, ExtractionDiagnosticsRead
from bloom.schemas.recipe import BrewFromRecipeCreate, RecipeCreate, RecipeParameters, RecipeUpdate
from bloom.schemas.tasting import TastingRead
from bloom.services import bean_lot_service, bean_service, lookups_service, recipe_service
from bloom.services.access import owns_or_admin
from bloom.services.errors import ForbiddenError, NotFoundError, UnprocessableError

logger = get_logger(__name__)

_RECIPE_PARAMETER_FIELDS = (*RecipeParameters.model_fields, "dose_grams")


def serialize(brew: Brew, viewer: User) -> BrewRead:
    """Build a BrewRead for ``viewer``: the (unstored) ratio, extraction yield and diagnostics,
    plus the viewer's own tasting of it, if any."""
    category = brew.method.category
    ratio = brew_ratio(brew.dose_grams, brew.yield_grams, brew.water_grams, category)
    if ratio is not None:
        ratio = ratio.quantize(Decimal("0.01"))
    ey = extraction_yield(brew.tds_percent, brew.yield_grams, brew.dose_grams)
    if ey is not None:
        ey = ey.quantize(Decimal("0.01"))
    diagnostics = classify_extraction(brew.tds_percent, ey, category, get_settings().control_chart_ranges)
    read = BrewRead.model_validate(brew)
    read.ratio = ratio
    read.extraction_yield_percent = ey
    read.diagnostics = ExtractionDiagnosticsRead(strength=diagnostics.strength, extraction=diagnostics.extraction)
    mine = next((tasting for tasting in brew.tastings if tasting.user_id == viewer.id), None)
    read.my_tasting = TastingRead.model_validate(mine) if mine is not None else None
    return read


def list_brews(db: Session, user: User, filters: BrewFilters) -> tuple[list[Brew], int]:
    """One page of the shared brew log matching ``filters``, plus the total match count."""
    return brews_repo.list_page(
        db,
        viewer_id=user.id,
        limit=filters.limit,
        offset=filters.offset,
        author_id=user.id if filters.mine else None,
        bean_id=filters.bean_id,
        roaster_id=filters.roaster_id,
        method_id=filters.method_id,
        untasted=filters.untasted,
        q=filters.q.strip() if filters.q else None,
    )


def get_brew(db: Session, brew_id: int) -> Brew:
    """Fetch a brew (any user may read any brew), else raise NotFoundError."""
    brew = brews_repo.get(db, brew_id)
    if brew is None:
        raise NotFoundError("Brew not found")
    return brew


def get_owned_brew(db: Session, brew_id: int, user: User) -> Brew:
    """Fetch a brew the user may modify (its author or an admin), else 404/403."""
    brew = get_brew(db, brew_id)
    if not owns_or_admin(user, brew.user_id):
        raise ForbiddenError("You are not the author of this brew")
    return brew


def create_brew(db: Session, data: BrewCreate, user: User, recipe_id: int | None = None) -> Brew:
    """Create a brew (authored by ``user``) after validating its references.

    Beans are shared, so a brew may be made from any existing bean; ``user`` is
    recorded as the author. Extraction yield is not stored — it is derived from
    TDS, yield and dose on read (see :func:`serialize`).
    """
    # The bean only needs to exist — beans are shared, not owned per-brew.
    bean_service.get_bean(db, data.bean_id)
    lookups_service.get_active_brew_method(db, data.method_id)
    if data.grinder_id is not None:
        lookups_service.get_active_grinder(db, data.grinder_id)
    lot = _resolve_lot(db, data.lot_id, data.bean_id) if data.lot_id is not None else None

    recipe_service.check_bloom(data.bloom_seconds, data.brew_time_seconds)
    payload = data.model_dump(exclude_none=True)
    brew = brews_repo.add(db, user_id=user.id, recipe_id=recipe_id, **payload)
    db.commit()
    db.refresh(brew)
    logger.info("Brew %s created by user %s (bean %s)", brew.id, user.id, brew.bean_id)
    if lot is not None and lot.is_finished:
        logger.warning("Brew %s created on a finished lot (%s)", brew.id, lot.id)
    return brew


def create_brew_from_recipe(db: Session, recipe_id: int, data: BrewFromRecipeCreate, user: User) -> Brew:
    """Create an independent brew snapshot from a shared recipe plus overrides."""
    recipe = recipe_service.get_recipe(db, recipe_id)
    payload = {field: getattr(recipe, field) for field in _RECIPE_PARAMETER_FIELDS}
    payload.update(data.model_dump(exclude_unset=True))
    return create_brew(db, BrewCreate(bean_id=recipe.bean_id, method_id=recipe.method_id, **payload), user, recipe_id=recipe.id)


def create_recipe_from_brew(db: Session, brew_id: int, data: RecipeUpdate, user: User) -> Recipe:
    """Save a brew's parameters, plus overrides, as a recipe for the same coffee. Brew notes are never copied."""
    brew = get_brew(db, brew_id)
    payload = {field: getattr(brew, field) for field in (*_RECIPE_PARAMETER_FIELDS, "method_id")}
    payload.update(data.model_dump(exclude_unset=True))
    return recipe_service.create_recipe(db, brew.bean_id, RecipeCreate(**payload), user)


def _resolve_lot(db: Session, lot_id: int, bean_id: int) -> BeanLot:
    """Load a lot and confirm it belongs to ``bean_id`` (else 404 / 422)."""
    lot = bean_lot_service.get_lot(db, lot_id)  # 404 if the lot does not exist
    if lot.bean_id != bean_id:
        raise UnprocessableError("The lot does not belong to this bean")
    return lot


def update_brew(db: Session, brew: Brew, data: BrewUpdate) -> Brew:
    """Apply a partial update to an already-authorized brew."""
    changes = data.model_dump(exclude_unset=True)
    if changes.get("lot_id") is not None:
        _resolve_lot(db, changes["lot_id"], brew.bean_id)  # 404 / 422 if it does not fit the bean
    # Keeping an archived grinder is fine (the form resends it); switching to one is not.
    if changes.get("grinder_id") not in (None, brew.grinder_id):
        lookups_service.get_active_grinder(db, changes["grinder_id"])
    recipe_service.check_bloom(changes.get("bloom_seconds", brew.bloom_seconds), changes.get("brew_time_seconds", brew.brew_time_seconds))
    for field, value in changes.items():
        setattr(brew, field, value)
    db.commit()
    db.refresh(brew)
    logger.info("Brew %s updated: %s", brew.id, ", ".join(changes) or "no fields")
    return brew


def delete_brew(db: Session, brew: Brew) -> None:
    """Delete an already-authorized brew (cascades to its tastings)."""
    brew_id = brew.id
    brews_repo.delete(db, brew)
    db.commit()
    logger.info("Brew %s deleted", brew_id)

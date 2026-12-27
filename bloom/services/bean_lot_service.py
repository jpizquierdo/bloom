"""Bean-lot business logic.

A lot is a physical purchase of a bean (coffee). Lots are a shared log like beans:
anyone may read them, but only the buyer (``lot.user_id``) or an admin may edit or
delete one.
"""

from datetime import date
from uuid import uuid4

from sqlalchemy.orm import Session

from bloom.core.logger import get_logger
from bloom.db.models.bean_lot import BeanLot
from bloom.db.models.user import User
from bloom.domain.freezing import new_frozen_code, split_price
from bloom.repositories import bean_lots as lots_repo
from bloom.schemas.bean_lot import BeanLotCreate, BeanLotFreeze, BeanLotUpdate
from bloom.services import bean_service
from bloom.services.access import owns_or_admin
from bloom.services.errors import ConflictError, ForbiddenError, NotFoundError, UnprocessableError

logger = get_logger(__name__)


def _check_freeze_dates(freeze_date: date | None, unfreeze_date: date | None) -> None:
    if unfreeze_date and not freeze_date:
        raise UnprocessableError("unfreeze_date needs a freeze_date")
    if freeze_date and unfreeze_date and unfreeze_date < freeze_date:
        raise UnprocessableError("unfreeze_date cannot be before freeze_date")


def _free_frozen_code(db: Session) -> str:
    # 31^6 codes: a clash is rare, and the unique index is the backstop if two requests race.
    for _ in range(5):
        code = new_frozen_code()
        if not lots_repo.frozen_code_taken(db, code):
            return code
    raise RuntimeError("Could not find a free frozen code")


def _sync_frozen_code(db: Session, lot: BeanLot) -> None:
    """Every lot with a freeze date carries a code; clearing the date drops it."""
    if lot.freeze_date is None:
        lot.frozen_id = None
    elif lot.frozen_id is None:
        lot.frozen_id = _free_frozen_code(db)


def list_for_bean(db: Session, bean_id: int) -> list[BeanLot]:
    """List a bean's lots (shared), after confirming the bean exists."""
    bean_service.get_bean(db, bean_id)  # 404 if the bean does not exist
    return lots_repo.list_for_bean(db, bean_id)


def get_open_lot(db: Session, bean_id: int, user: User) -> BeanLot | None:
    """The user's own bag in use: the most recently purchased one that is neither finished nor in the freezer.

    The web UI preselects a new brew's lot with the same rule (`brews/new.tsx`).
    """
    return next(
        (
            lot
            for lot in list_for_bean(db, bean_id)
            if lot.user_id == user.id and not lot.is_finished and (lot.freeze_date is None or lot.unfreeze_date is not None)
        ),
        None,
    )


def get_lot(db: Session, lot_id: int) -> BeanLot:
    """Fetch a lot (any user may read any lot), else 404."""
    lot = lots_repo.get(db, lot_id)
    if lot is None:
        raise NotFoundError("Lot not found")
    return lot


def find_by_frozen_code(db: Session, code: str) -> list[BeanLot]:
    """The lot carrying this bag code, if any (any user may read any lot). Codes are stored
    lower-case, and people type them back from a handwritten label, so case is ignored."""
    lot = lots_repo.get_by_frozen_code(db, code.strip().lower())
    return [lot] if lot else []


def get_owned_lot(db: Session, lot_id: int, user: User) -> BeanLot:
    """Fetch a lot the user may modify (its buyer or an admin), else 404/403."""
    lot = get_lot(db, lot_id)
    if not owns_or_admin(user, lot.user_id):
        raise ForbiddenError("You do not own this lot")
    return lot


def create_lot(db: Session, bean_id: int, data: BeanLotCreate, user: User) -> BeanLot:
    """Add a lot (bought by ``user``) to an existing bean."""
    bean_service.get_bean(db, bean_id)  # 404 if the bean does not exist
    _check_freeze_dates(data.freeze_date, data.unfreeze_date)
    lot = lots_repo.add(db, bean_id=bean_id, user_id=user.id, **data.model_dump(exclude_none=True))
    _sync_frozen_code(db, lot)
    db.commit()
    db.refresh(lot)
    logger.info("Lot %s created by user %s (bean %s)", lot.id, user.id, bean_id)
    return lot


def update_lot(db: Session, lot: BeanLot, data: BeanLotUpdate) -> BeanLot:
    """Apply a partial update to an already-authorized lot."""
    changes = data.model_dump(exclude_unset=True)
    # A PATCH may set only one of the two dates, so check against the stored other one.
    _check_freeze_dates(changes.get("freeze_date", lot.freeze_date), changes.get("unfreeze_date", lot.unfreeze_date))
    for field, value in changes.items():
        setattr(lot, field, value)
    _sync_frozen_code(db, lot)
    db.commit()
    db.refresh(lot)
    logger.info("Lot %s updated: %s", lot.id, ", ".join(changes) or "no fields")
    return lot


def freeze_lot(db: Session, lot: BeanLot, data: BeanLotFreeze) -> list[BeanLot]:
    """Freeze an already-authorized lot in portions: one new lot per portion, sharing a group.

    The lot keeps what is not frozen, with its weight and price reduced. If everything is
    frozen, the lot itself becomes the first portion rather than staying as an empty bag.
    Returns the lot first, then the new portions.
    """
    if lot.is_finished:
        raise ConflictError("A finished lot cannot be frozen")
    if lot.freeze_date is not None and lot.unfreeze_date is None:
        raise ConflictError("This lot is already frozen")
    if lot.weight_grams is None:
        raise UnprocessableError("Set the lot's weight before freezing it in portions")
    frozen_grams = sum(data.portions)
    if frozen_grams > lot.weight_grams:
        raise UnprocessableError(f"The portions add up to {frozen_grams} g, more than the lot's {lot.weight_grams} g")

    if lot.price is None:
        prices, remainder = [None] * len(data.portions), None
    else:
        prices, remainder = split_price(lot.price, lot.weight_grams, data.portions)
    portions = list(zip(data.portions, prices, strict=True))
    freezing = {
        "freeze_date": data.freeze_date,
        "unfreeze_date": None,
        "freezing_storage_type": data.freezing_storage_type,
        "frozen_notes": data.frozen_notes,
    }
    lot.frozen_group_id = lot.frozen_group_id or uuid4()

    rest = lot.weight_grams - frozen_grams
    if rest > 0:
        lot.weight_grams, lot.price = rest, remainder
    else:
        grams, price = portions.pop(0)
        lot.weight_grams = grams
        lot.price = None if price is None else price + remainder
        for field, value in freezing.items():
            setattr(lot, field, value)
        lot.frozen_id = _free_frozen_code(db)

    result = [lot]
    for grams, price in portions:
        result.append(
            lots_repo.add(
                db,
                bean_id=lot.bean_id,
                user_id=lot.user_id,
                roast_date=lot.roast_date,
                purchase_date=lot.purchase_date,
                best_bean_date=lot.best_bean_date,
                bag_open_date=lot.bag_open_date,
                weight_grams=grams,
                price=price,
                frozen_id=_free_frozen_code(db),
                frozen_group_id=lot.frozen_group_id,
                **freezing,
            )
        )
    db.commit()
    for frozen in result:
        db.refresh(frozen)
    logger.info("Lot %s frozen into %s portions (%s g kept)", lot.id, len(data.portions), rest)
    return result


def delete_lot(db: Session, lot: BeanLot) -> None:
    """Delete an already-authorized lot (brews that referenced it keep their history)."""
    lot_id = lot.id
    lots_repo.delete(db, lot)
    db.commit()
    logger.info("Lot %s deleted", lot_id)

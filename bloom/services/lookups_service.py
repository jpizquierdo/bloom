"""Business logic for shared lookup data (brew_method, grinder).

Reads are available to any authenticated user; writes are admin-gated at the
route layer.
"""

from sqlalchemy.orm import Session

from bloom.core.logger import get_logger
from bloom.db.models.brew_method import BrewMethod
from bloom.db.models.grinder import Grinder
from bloom.repositories import lookups as lookups_repo
from bloom.schemas.lookups import BrewMethodCreate, BrewMethodUpdate, GrinderCreate, GrinderUpdate
from bloom.services.errors import ConflictError, NotFoundError, UnprocessableError

logger = get_logger(__name__)


def list_brew_methods(db: Session) -> list[BrewMethod]:
    return lookups_repo.list_brew_methods(db)


def get_brew_method(db: Session, method_id: int) -> BrewMethod:
    method = lookups_repo.get_brew_method(db, method_id)
    if method is None:
        raise NotFoundError("Brew method not found")
    return method


def get_active_brew_method(db: Session, method_id: int) -> BrewMethod:
    """404 if missing, 422 if archived: only active methods can be picked for a brew or recipe."""
    method = get_brew_method(db, method_id)
    if not method.is_active:
        raise UnprocessableError(f"Brew method '{method.name}' is archived")
    return method


def create_brew_method(db: Session, data: BrewMethodCreate) -> BrewMethod:
    method = lookups_repo.add_brew_method(db, name=data.name, category=data.category, default_ratio=data.default_ratio)
    db.commit()
    db.refresh(method)
    return method


def update_brew_method(db: Session, method_id: int, data: BrewMethodUpdate) -> BrewMethod:
    method = get_brew_method(db, method_id)
    changes = data.model_dump(exclude_unset=True)
    if not lookups_repo.try_update_brew_method(db, method, changes):
        raise ConflictError(f"A brew method named '{changes.get('name')}' already exists")
    db.commit()
    db.refresh(method)
    logger.info("Brew method %s updated: %s", method.id, ", ".join(changes) or "no fields")
    return method


def delete_brew_method(db: Session, method_id: int) -> None:
    method = get_brew_method(db, method_id)
    # Brew and recipe method references are RESTRICT.
    if not lookups_repo.try_delete_brew_method(db, method):
        raise ConflictError("Brew method is in use and cannot be deleted")
    db.commit()
    logger.info("Brew method %s deleted", method_id)


def list_grinders(db: Session) -> list[Grinder]:
    return lookups_repo.list_grinders(db)


def get_grinder(db: Session, grinder_id: int) -> Grinder:
    grinder = lookups_repo.get_grinder(db, grinder_id)
    if grinder is None:
        raise NotFoundError("Grinder not found")
    return grinder


def get_active_grinder(db: Session, grinder_id: int) -> Grinder:
    """404 if missing, 422 if archived: only active grinders can be picked for a brew or recipe."""
    grinder = get_grinder(db, grinder_id)
    if not grinder.is_active:
        raise UnprocessableError(f"Grinder '{grinder.name}' is archived")
    return grinder


def create_grinder(db: Session, data: GrinderCreate) -> Grinder:
    grinder = lookups_repo.add_grinder(db, name=data.name, brand=data.brand, notes=data.notes)
    db.commit()
    db.refresh(grinder)
    logger.info("Grinder %s ('%s') created", grinder.id, grinder.name)
    return grinder


def update_grinder(db: Session, grinder_id: int, data: GrinderUpdate) -> Grinder:
    grinder = get_grinder(db, grinder_id)
    changes = data.model_dump(exclude_unset=True)
    lookups_repo.update_grinder(db, grinder, changes)
    db.commit()
    db.refresh(grinder)
    logger.info("Grinder %s updated: %s", grinder.id, ", ".join(changes) or "no fields")
    return grinder


def delete_grinder(db: Session, grinder_id: int) -> None:
    grinder = get_grinder(db, grinder_id)
    # Brew and recipe grinder references are SET NULL.
    lookups_repo.delete_grinder(db, grinder)
    db.commit()
    logger.info("Grinder %s deleted", grinder_id)

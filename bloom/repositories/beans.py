"""Bean repository — the only place that runs SQL for beans."""

from typing import Any

from sqlalchemy import and_, exists, func, not_, or_, select, update
from sqlalchemy.orm import Session, joinedload

from bloom.db.models.bean import Bean
from bloom.db.models.bean_lot import BeanLot
from bloom.db.models.brew import Brew
from bloom.db.models.recipe import Recipe
from bloom.db.models.roaster import Roaster


def get(db: Session, bean_id: int) -> Bean | None:
    return db.get(Bean, bean_id, options=[joinedload(Bean.roaster)])


def get_duplicate(db: Session, *, roaster_id: int, name: str, exclude_id: int | None = None) -> Bean | None:
    """Find another bean with the same name under the same roaster, case-insensitively.

    Both sides are folded by ``lower()`` in the database, never in Python: Python's
    ``str.lower()`` does not always agree with the DB collation (Turkish ``İ``), and a
    disagreement would let this miss a duplicate the user does consider one.
    """
    stmt = select(Bean).where(Bean.roaster_id == roaster_id, func.lower(Bean.name) == func.lower(name))
    if exclude_id is not None:
        stmt = stmt.where(Bean.id != exclude_id)
    return db.execute(stmt.order_by(Bean.id).limit(1)).scalars().first()


def list_beans(
    db: Session, *, owner_id: int | None = None, open_lot: bool = False, frozen_lot: bool = False, q: str | None = None
) -> list[Bean]:
    """List beans (shared), optionally only those owned by ``owner_id``. ``open_lot`` keeps beans
    with an unfinished lot outside the freezer, ``frozen_lot`` those with one still in it, whoever
    bought it; given both, a bean matching either is kept. Every word of ``q`` must appear in the
    bean's or its roaster's name."""
    stmt = select(Bean).options(joinedload(Bean.roaster)).order_by(Bean.id)
    if owner_id is not None:
        stmt = stmt.where(Bean.user_id == owner_id)
    for word in (q or "").split():
        stmt = stmt.where(or_(Bean.name.icontains(word, autoescape=True), Bean.roaster.has(Roaster.name.icontains(word, autoescape=True))))
    in_freezer = and_(BeanLot.freeze_date.is_not(None), BeanLot.unfreeze_date.is_(None))
    lot_matches = []
    if open_lot:
        lot_matches.append(not_(in_freezer))
    if frozen_lot:
        lot_matches.append(in_freezer)
    if lot_matches:
        stmt = stmt.where(exists().where(BeanLot.bean_id == Bean.id, BeanLot.is_finished.is_(False), or_(*lot_matches)))
    return list(db.execute(stmt).scalars().all())


def add(db: Session, *, user_id: int, **fields: Any) -> Bean:
    bean = Bean(user_id=user_id, **fields)
    db.add(bean)
    db.flush()
    return bean


def reassign_children(db: Session, *, source_id: int, target_id: int) -> tuple[int, int, int]:
    """Move every brew, lot and recipe of ``source_id`` onto ``target_id``."""
    brews = db.execute(
        update(Brew).where(Brew.bean_id == source_id).values(bean_id=target_id).execution_options(synchronize_session=False)
    ).rowcount
    lots = db.execute(
        update(BeanLot).where(BeanLot.bean_id == source_id).values(bean_id=target_id).execution_options(synchronize_session=False)
    ).rowcount
    recipes = db.execute(
        update(Recipe).where(Recipe.bean_id == source_id).values(bean_id=target_id).execution_options(synchronize_session=False)
    ).rowcount
    return brews, lots, recipes


def delete(db: Session, bean: Bean) -> None:
    db.delete(bean)

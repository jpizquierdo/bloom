"""API-key repository — the only place that runs SQL for API keys."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from bloom.db.models.api_key import ApiKey


def add(db: Session, **fields: object) -> ApiKey:
    key = ApiKey(**fields)
    db.add(key)
    db.flush()
    return key


def list_for_user(db: Session, user_id: int) -> list[ApiKey]:
    stmt = select(ApiKey).where(ApiKey.user_id == user_id).order_by(ApiKey.id)
    return list(db.execute(stmt).scalars().all())


def get_for_user(db: Session, key_id: int, user_id: int) -> ApiKey | None:
    return db.execute(select(ApiKey).where(ApiKey.id == key_id, ApiKey.user_id == user_id)).scalar_one_or_none()


def get_by_hash(db: Session, token_hash: str) -> ApiKey | None:
    return db.execute(select(ApiKey).where(ApiKey.token_hash == token_hash)).scalar_one_or_none()

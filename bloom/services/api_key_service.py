"""API-key business logic: managing a user's keys and authenticating requests made with one."""

from collections.abc import Iterable
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from bloom.core.config import get_settings
from bloom.core.logger import get_logger
from bloom.core.security import API_KEY_DISPLAY_LENGTH, generate_api_key, hash_api_key
from bloom.db.models.api_key import ApiKey
from bloom.db.models.user import User
from bloom.repositories import api_keys as api_keys_repo
from bloom.repositories import users as users_repo
from bloom.services.errors import NotFoundError, UnprocessableError

logger = get_logger(__name__)

# Recording every use would turn each read into a write; a minute is precise enough.
LAST_USED_RESOLUTION = timedelta(minutes=1)


def _pepper() -> str:
    pepper = get_settings().API_KEY_PEPPER
    if not pepper:
        raise NotFoundError("API keys are not enabled on this server")
    return pepper


def list_keys(db: Session, user: User) -> list[ApiKey]:
    """Return ``user``'s keys, revoked ones included."""
    _pepper()
    return api_keys_repo.list_for_user(db, user.id)


def create_key(db: Session, user: User, *, name: str, scopes: Iterable[str], expires_at: datetime | None) -> tuple[ApiKey, str]:
    """Create a key for ``user`` and commit; return it with its secret, which is never stored."""
    pepper = _pepper()
    if expires_at is not None and expires_at <= datetime.now(UTC):
        raise UnprocessableError("The expiry date must be in the future")
    secret = generate_api_key()
    key = api_keys_repo.add(
        db,
        user_id=user.id,
        name=name,
        prefix=secret[:API_KEY_DISPLAY_LENGTH],
        token_hash=hash_api_key(secret, pepper),
        scopes=sorted(set(scopes)),
        expires_at=expires_at,
    )
    db.commit()
    db.refresh(key)
    logger.info("API key %s (%s) created for user %s", key.id, key.prefix, user.id)
    return key, secret


def revoke_key(db: Session, user: User, key_id: int) -> None:
    """Revoke one of ``user``'s keys; the row is kept for the record. Idempotent."""
    _pepper()
    key = api_keys_repo.get_for_user(db, key_id, user.id)
    if key is None:
        raise NotFoundError("API key not found")
    if key.revoked_at is None:
        key.revoked_at = datetime.now(UTC)
        db.commit()
        logger.info("API key %s (%s) revoked by user %s", key.id, key.prefix, user.id)


def revoke_all_for_user(db: Session, user_id: int) -> None:
    """Revoke every live key of ``user_id`` without committing: the caller owns the transaction.

    Used when an account may be compromised (password reset by email, deactivation), so a key
    planted by an attacker does not outlive it; reactivating the account does not revive them.
    """
    count = api_keys_repo.revoke_all_for_user(db, user_id, datetime.now(UTC))
    if count:
        logger.info("Revoked %s API key(s) of user %s", count, user_id)


def authenticate(db: Session, secret: str) -> ApiKey | None:
    """Return the live key matching ``secret``, or ``None``."""
    pepper = get_settings().API_KEY_PEPPER
    if not pepper:
        return None
    key = api_keys_repo.get_by_hash(db, hash_api_key(secret, pepper))
    now = datetime.now(UTC)
    if key is None or key.revoked_at is not None or (key.expires_at is not None and key.expires_at <= now):
        return None
    return key


def authenticate_owner(db: Session, secret: str) -> tuple[ApiKey, User] | None:
    """Return the live key matching ``secret`` and its active owner, stripped of admin rights, or ``None``."""
    key = authenticate(db, secret)
    user = users_repo.get_by_id(db, key.user_id) if key is not None else None
    if user is None or not user.is_active:
        return None
    user.via_api_key = True
    return key, user


def record_use(db: Session, key: ApiKey) -> None:
    """Stamp ``last_used_at`` on a key whose request was accepted, at most once a minute."""
    now = datetime.now(UTC)
    if key.last_used_at is None or now - key.last_used_at >= LAST_USED_RESOLUTION:
        key.last_used_at = now
        db.commit()

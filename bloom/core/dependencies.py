"""FastAPI dependencies: database session and authentication guards."""

from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from bloom.core.config import get_settings
from bloom.core.security import API_KEY_PREFIX, decode_token
from bloom.db.models.user import User
from bloom.db.session import SessionLocal
from bloom.repositories import users as users_repo
from bloom.services import api_key_service

oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{get_settings().API_V1_STR}/auth/token")


def get_db() -> Iterator[Session]:
    """Yield a database session, closing it when the request finishes."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


DbSession = Annotated[Session, Depends(get_db)]

_READ_METHODS = {"GET", "HEAD", "OPTIONS"}


def get_current_user(
    request: Request,
    db: DbSession,
    token: Annotated[str, Depends(oauth2_scheme)],
) -> User:
    """Resolve the authenticated, active user from a bearer token: a session JWT or an API key.

    An API key needs the ``read`` scope for GET requests and ``write`` for any other method,
    and never carries admin rights (decision 27).
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if token.startswith(API_KEY_PREFIX):
        key = api_key_service.authenticate(db, token)
        user = users_repo.get_by_id(db, key.user_id) if key is not None else None
        if user is None or not user.is_active:
            raise credentials_exception
        scope = "read" if request.method in _READ_METHODS else "write"
        if scope not in key.scopes:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=f"This API key lacks the '{scope}' scope")
        api_key_service.record_use(db, key)
        user.via_api_key = True
        return user

    payload = decode_token(token, expected_type="access")
    if payload is None:
        raise credentials_exception
    subject = payload.get("sub")
    if subject is None:
        raise credentials_exception
    try:
        user_id = int(subject)
    except TypeError, ValueError:
        raise credentials_exception

    user = users_repo.get_by_id(db, user_id)
    if user is None or not user.is_active:
        raise credentials_exception
    # A password change ends every session: reject tokens minted before it (same iat_ms
    # mechanism as password-reset links, see decision 21).
    issued_ms = payload.get("iat_ms")
    if issued_ms is None or issued_ms < int(user.password_changed_at.timestamp() * 1000):
        raise credentials_exception
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_session(current_user: CurrentUser) -> User:
    """Refuse API keys, so a key can never manage keys or widen its own access."""
    if current_user.via_api_key:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not available with an API key; sign in instead")
    return current_user


SessionUser = Annotated[User, Depends(require_session)]


def require_admin(current_user: CurrentUser) -> User:
    """Ensure the current user is an admin signed in with a session (API keys never are)."""
    if not current_user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required",
        )
    return current_user


AdminUser = Annotated[User, Depends(require_admin)]

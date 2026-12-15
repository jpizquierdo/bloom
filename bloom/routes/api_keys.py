"""Personal API-key routes: each user manages their own keys from a signed-in session."""

from fastapi import APIRouter, Response, status

from bloom.core.dependencies import DbSession, SessionUser
from bloom.schemas.api_key import ApiKeyCreate, ApiKeyCreated, ApiKeyRead
from bloom.services import api_key_service

router = APIRouter(prefix="/api-keys", tags=["api-keys"])


@router.get("", response_model=list[ApiKeyRead])
def list_api_keys(db: DbSession, user: SessionUser) -> list[ApiKeyRead]:
    """List your own API keys, revoked ones included. Owner only; not usable with an API key.

    404 when API keys are not enabled on the server (``API_KEY_PEPPER`` unset).
    """
    return api_key_service.list_keys(db, user)


@router.post("", response_model=ApiKeyCreated, status_code=status.HTTP_201_CREATED)
def create_api_key(data: ApiKeyCreate, db: DbSession, user: SessionUser) -> ApiKeyCreated:
    """Create an API key that acts as you, limited to its scopes and never with admin rights.

    The secret is in this response only. Owner only; not usable with an API key.
    """
    key, secret = api_key_service.create_key(db, user, name=data.name, scopes=data.scopes, expires_at=data.expires_at)
    return ApiKeyCreated(**ApiKeyRead.model_validate(key).model_dump(), key=secret)


@router.delete("/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_api_key(key_id: int, db: DbSession, user: SessionUser) -> Response:
    """Revoke one of your API keys at once; it stays listed as revoked. Owner only; not usable with an API key."""
    api_key_service.revoke_key(db, user, key_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

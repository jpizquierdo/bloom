"""Pydantic v2 DTOs for personal API keys."""

from datetime import datetime
from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from bloom.schemas.common import CleanName

ApiKeyScope = Literal["read", "write"]


class ApiKeyCreate(BaseModel):
    """Payload for creating an API key."""

    name: CleanName = Field(
        max_length=100, description="Label to recognise the key, e.g. the integration using it.", examples=["Home Assistant"]
    )
    scopes: list[ApiKeyScope] = Field(
        min_length=1,
        description="`read` allows GET requests, `write` every other method. The key never gets admin rights.",
        examples=[["read"]],
    )
    expires_at: AwareDatetime | None = Field(
        default=None, description="When the key stops working; omit for a key that never expires.", examples=["2027-12-31T23:59:59Z"]
    )


class ApiKeyRead(BaseModel):
    """An API key's metadata; the secret itself is never shown again after creation."""

    model_config = ConfigDict(from_attributes=True)

    id: int = Field(examples=[1])
    name: str = Field(examples=["Home Assistant"])
    prefix: str = Field(description="The key's first characters, to tell keys apart.", examples=["bloom_Xk3fQa"])
    scopes: list[ApiKeyScope] = Field(examples=[["read"]])
    created_at: datetime = Field(examples=["2026-12-15T09:30:00Z"])
    expires_at: datetime | None = Field(description="Null when the key never expires.", examples=[None])
    last_used_at: datetime | None = Field(examples=["2026-12-15T10:02:00Z"])
    revoked_at: datetime | None = Field(description="Set once revoked; revoked keys are kept for the record.", examples=[None])


class ApiKeyCreated(ApiKeyRead):
    """A freshly created API key, including its secret."""

    key: str = Field(
        description="The secret, shown only in this response. Send it as `Authorization: Bearer <key>`.", examples=["bloom_Xk3fQa..."]
    )

"""Pydantic DTOs for roasters."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from bloom.schemas.common import CleanName, Website, reject_null


class RoasterBase(BaseModel):
    country: str | None = Field(default=None, description="Country the roaster is based in.", examples=["Spain"])
    city: str | None = Field(default=None, description="City the roaster is based in.", examples=["Barcelona"])
    website: Website | None = Field(default=None, description="Website (http or https).", examples=["https://nomadcoffee.es"])
    notes: str | None = Field(default=None, description="Your own notes.", examples=["Great subscriptions"])


class RoasterCreate(RoasterBase):
    name: CleanName = Field(description="Roaster name (unique, case-insensitive).", examples=["Nomad Coffee"])


class RoasterUpdate(RoasterBase):
    """All fields optional; only provided fields are applied (PATCH semantics)."""

    name: CleanName | None = Field(
        default=None,
        description="Rename the roaster — every bean referencing it follows.",
        examples=["Nomad Coffee Roasters"],
    )

    # name is NOT NULL: omit to leave it unchanged; an explicit null is a 422, not a rename.
    _no_null = reject_null("name")


class RoasterRead(RoasterBase):
    model_config = ConfigDict(from_attributes=True)

    # Not re-validated on the way out: rows stored before the http(s) rule must still load.
    website: str | None = Field(default=None, description="Website.", examples=["https://nomadcoffee.es"])

    id: int = Field(examples=[1])
    name: str = Field(examples=["Nomad Coffee"])
    created_at: datetime = Field(examples=["2026-07-12T18:00:00Z"])


class RoasterMerge(BaseModel):
    source_id: int = Field(
        description="Roaster to merge away: its beans move to the target and it is deleted.",
        examples=[7],
    )

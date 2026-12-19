"""Pydantic DTOs for brews (the central extraction entity)."""

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from bloom.schemas.common import Celsius, Grams, GrindSetting, Notes, Page, PageParams, Seconds, TdsPercent, reject_null
from bloom.schemas.tasting import TastingRead
from bloom.schemas.user import AuthorRead


class BrewBase(BaseModel):
    lot_id: int | None = Field(
        default=None,
        description="Optional: the physical lot this brew came from (must belong to the bean).",
        examples=[1],
    )
    grinder_id: int | None = Field(default=None, description="Grinder used (equipment id).", examples=[1])
    brewed_at: datetime | None = Field(
        default=None,
        description="When it was brewed (defaults to now).",
        examples=["2026-07-12T08:00:00Z"],
    )
    yield_grams: Grams | None = Field(default=None, description="Beverage mass in the cup (g).", examples=["250"])
    water_grams: Grams | None = Field(default=None, description="Water used (g); for pour-over, immersion and moka.", examples=["250"])
    grind_setting: GrindSetting | None = Field(default=None, description="Grinder setting (grinder-specific).", examples=["18"])
    water_temp_celsius: Celsius | None = Field(default=None, description="Water temperature (°C).", examples=["93.0"])
    brew_time_seconds: Seconds | None = Field(default=None, description="Total brew time (s).", examples=[150])
    bloom_seconds: Seconds | None = Field(
        default=None, description="Bloom or pre-infusion time (s), part of the total brew time.", examples=[45]
    )
    tds_percent: TdsPercent | None = Field(default=None, description="Measured TDS % (refractometer).", examples=["1.35"])
    notes: Notes | None = Field(default=None, description="Free-form notes.", examples=["Even extraction"])


class BrewCreate(BrewBase):
    bean_id: int = Field(description="Bean brewed (any shared bean).", examples=[1])
    method_id: int = Field(description="Brew method id.", examples=[1])
    dose_grams: Grams = Field(description="Dry coffee dose (g).", examples=["15"])


class BrewUpdate(BrewBase):
    """Partial update. bean_id/method_id are immutable after creation."""

    dose_grams: Grams | None = Field(default=None, description="Dry coffee dose (g).", examples=["15"])

    # dose_grams and brewed_at are NOT NULL columns (brewed_at has a server default): omit
    # them to leave them unchanged; an explicit null is a 422, never a DB error.
    _no_null = reject_null("dose_grams", "brewed_at")


class ExtractionDiagnosticsRead(BaseModel):
    """Where the brew sits on the brewing control chart."""

    strength: str | None = Field(description="TDS band: below / within / above target.", examples=["within"])
    extraction: str | None = Field(description="Extraction-yield band: below / within / above target.", examples=["above"])


class BrewRead(BrewBase):
    model_config = ConfigDict(from_attributes=True)

    id: int = Field(examples=[1])
    user_id: int = Field(description="Author id (who prepared the brew).", examples=[1])
    author: AuthorRead = Field(description="Author (who prepared the brew).")
    bean_id: int = Field(examples=[1])
    method_id: int = Field(examples=[1])
    recipe_id: int | None = Field(default=None, description="Recipe used as this brew's starting point, if any.", examples=[1])
    dose_grams: Decimal = Field(examples=["15"])

    ratio: Decimal | None = Field(default=None, description="Computed brew ratio (never stored).", examples=["16.67"])
    extraction_yield_percent: Decimal | None = Field(
        default=None,
        description="Extraction yield % — computed from TDS, yield and dose on read (never stored).",
        examples=["22.50"],
    )
    diagnostics: ExtractionDiagnosticsRead | None = None
    my_tasting: TastingRead | None = Field(default=None, description="Your own tasting of this brew, if you have scored it.")


class BrewFilters(PageParams):
    mine: bool = Field(default=False, description="Only brews you made.")
    bean_id: int | None = Field(default=None, description="Only brews of this bean.")
    roaster_id: int | None = Field(default=None, description="Only brews of this roaster's beans.")
    method_id: int | None = Field(default=None, description="Only brews made with this method.")
    untasted: bool = Field(default=False, description="Only brews you have not tasted yet.")
    q: str | None = Field(
        default=None,
        max_length=100,
        description="Case-insensitive search over bean, roaster, method and author names.",
    )


class BrewPage(Page[BrewRead]):
    """One page of the brew log, most recent first."""

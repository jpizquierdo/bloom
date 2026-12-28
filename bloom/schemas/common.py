"""Shared building blocks for the DTOs."""

import re
from decimal import Decimal
from typing import Annotated, Any

from pydantic import AfterValidator, BaseModel, BeforeValidator, Field, field_validator

from bloom.domain.naming import normalize_name

# Numeric caps match the PostgreSQL column capacity; text caps bound authenticated writes.
MAX_BREWING_MASS_GRAMS = Decimal("9999.99")
MAX_LOT_WEIGHT_GRAMS = 2_147_483_647
MAX_LOT_PRICE = Decimal("99999.99")
MAX_WATER_TEMP_CELSIUS = Decimal("999.9")
MAX_TDS_PERCENT = Decimal("99.99")
MAX_BREW_TIME_SECONDS = 2_147_483_647
MAX_RECIPE_NAME_LENGTH = 200
MAX_GRIND_SETTING_LENGTH = 100
MAX_BREWING_NOTES_LENGTH = 10_000
MAX_FROZEN_NOTES_LENGTH = 1_000
MAX_FREEZE_PORTIONS = 50

Grams = Annotated[Decimal, Field(gt=0, le=MAX_BREWING_MASS_GRAMS)]
Celsius = Annotated[Decimal, Field(ge=0, le=MAX_WATER_TEMP_CELSIUS)]
TdsPercent = Annotated[Decimal, Field(ge=0, le=MAX_TDS_PERCENT)]
Seconds = Annotated[int, Field(gt=0, le=MAX_BREW_TIME_SECONDS)]
GrindSetting = Annotated[str, Field(max_length=MAX_GRIND_SETTING_LENGTH)]
Notes = Annotated[str, Field(max_length=MAX_BREWING_NOTES_LENGTH)]
ScaScore = Annotated[Decimal, Field(ge=0, le=100, decimal_places=2)]
# Barcodes are often printed in groups ("8 412345 678905"): drop the spaces, then require digits.
Ean = Annotated[
    str,
    BeforeValidator(lambda value: "".join(value.split()) if isinstance(value, str) else value),
    Field(pattern=r"^[0-9]{8,14}$"),
]


def _web_address(value: str) -> str:
    # The UI renders it as a link: "nomad.es" alone would resolve inside Bloom, and other
    # schemes (javascript:, data:) are not web pages.
    if not re.fullmatch(r"https?://\S+", value, re.IGNORECASE):
        raise ValueError("must be an http:// or https:// address with no spaces")
    return value


Website = Annotated[str, AfterValidator(_web_address)]


MAX_PAGE_SIZE = 200


class PageParams(BaseModel):
    """Offset pagination for the logs that grow with every cup (brews, tastings)."""

    limit: int = Field(default=50, ge=1, le=MAX_PAGE_SIZE, description="Rows per page.")
    offset: int = Field(default=0, ge=0, description="Rows to skip.")


class Page[T](BaseModel):
    items: list[T]
    total: int = Field(description="Rows matching the filters, across all pages.", examples=[120])


class Message(BaseModel):
    """A human-readable outcome, for endpoints with nothing else to return."""

    message: str = Field(examples=["If that email is registered, a reset link is on its way."])


def _clean_name(value: str) -> str:
    name = normalize_name(value)
    if not name:
        raise ValueError("must not be blank")
    return name


# Names that are matched case-insensitively (roasters) or compared for duplicates
# (beans): normalized on the way in so spacing never decides whether two rows differ.
CleanName = Annotated[str, AfterValidator(_clean_name)]


def reject_null(*fields: str) -> Any:
    """Reject an explicit ``null`` on PATCH fields backed by a NOT NULL column.

    A PATCH DTO types every field as ``T | None`` so that omitting it means "leave
    unchanged". That makes an explicit ``"field": null`` indistinguishable from
    omission at the type level, and it would reach the database as a NOT NULL
    violation (a 500) instead of a validation error. Pydantic does not validate
    unset defaults, so this only fires when the key is actually present in the body.
    """

    def _check(value: Any) -> Any:
        if value is None:
            raise ValueError("must not be null; omit the field to leave it unchanged")
        return value

    return field_validator(*fields)(_check)

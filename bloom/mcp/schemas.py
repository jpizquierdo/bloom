"""Tool inputs and results that the REST DTOs do not already cover.

Results carry names next to ids, so an assistant can answer without extra lookups. Inputs
reject unknown fields: a misspelt one must come back as an error, not vanish from the log.
"""

from datetime import UTC, datetime
from typing import Annotated, Self

from pydantic import AfterValidator, AliasPath, BaseModel, ConfigDict, Field, model_validator

from bloom.schemas.bean import BeanCreate, BeanRead, Blend
from bloom.schemas.bean_lot import BeanLotPurchase, BeanLotRead
from bloom.schemas.brew import BrewRead, BrewUpdate
from bloom.schemas.common import MAX_RECIPE_NAME_LENGTH, CleanName, Page
from bloom.schemas.lookups import BrewMethodRead, GrinderRead
from bloom.schemas.recipe import RecipeRead, RecipeUpdate
from bloom.schemas.tasting import TastingBase, TastingCreate


class CoffeeSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    roaster: str = Field(validation_alias=AliasPath("roaster", "name"))
    origin_country: str | None
    process: str | None
    roast_type: str
    tasting_notes_label: str | None
    rating: int | None


class CoffeePage(Page[CoffeeSummary]):
    """Matching coffees, newest first."""


class NamedRecipe(RecipeRead):
    method: str
    grinder: str | None


class CoffeeDetail(BeanRead):
    lots: list[BeanLotRead]
    recipes: list[NamedRecipe]


class NamedBrew(BrewRead):
    coffee: str
    roaster: str
    method: str
    grinder: str | None
    my_tasting: TastingBase | None = Field(default=None, description="The user's own tasting of this brew, if any.")


class NamedBrewPage(Page[NamedBrew]):
    """One page of brews, most recent first."""


class BrewingOptions(BaseModel):
    methods: list[BrewMethodRead]
    grinders: list[GrinderRead]


def _utc_if_naive(value: datetime) -> datetime:
    # Otherwise the database would read it in its own session time zone.
    return value if value.tzinfo else value.replace(tzinfo=UTC)


class BrewInput(BrewUpdate):
    """A brew from a recipe (`recipe_id`, plus whatever differed) or from scratch (`bean_id`, `method_id`, `dose_grams`)."""

    model_config = ConfigDict(extra="forbid")

    recipe_id: int | None = Field(
        default=None, description="Start from this recipe: it sets the coffee, the method and any value you omit.", examples=[1]
    )
    bean_id: int | None = Field(default=None, description="Coffee brewed. Omit it with recipe_id.", examples=[1])
    method_id: int | None = Field(default=None, description="Brew method id. Omit it with recipe_id.", examples=[1])
    lot_id: int | None = Field(
        default=None, description="Lot (bag) used, if the user says which. Otherwise their open bag of this coffee is used.", examples=[1]
    )
    brewed_at: Annotated[datetime, AfterValidator(_utc_if_naive)] | None = Field(
        default=None,
        description="When it was brewed (defaults to now). Write it with the user's UTC offset, taken from what you know "
        "about them or from the system clock. Only if you cannot find it out, leave it off instead of asking: it is then read as UTC.",
        examples=["2026-07-12T08:00:00+02:00"],
    )

    @model_validator(mode="after")
    def _recipe_or_scratch(self) -> Self:
        if self.recipe_id is not None:
            if self.bean_id is not None or self.method_id is not None:
                raise ValueError("recipe_id already sets the coffee and the method: omit bean_id and method_id")
        elif self.bean_id is None or self.method_id is None or self.dose_grams is None:
            raise ValueError("give either recipe_id, or all of bean_id, method_id and dose_grams")
        return self


class TastingInput(TastingCreate):
    model_config = ConfigDict(extra="forbid")


class RecipeInput(RecipeUpdate):
    """A recipe from a brew (`brew_id`, plus whatever should differ) or from scratch (`bean_id`, `method_id`, `dose_grams`)."""

    model_config = ConfigDict(extra="forbid")

    name: CleanName = Field(
        max_length=MAX_RECIPE_NAME_LENGTH,
        description="Recipe name. If the user gives none, make up a short one, like the example.",
        examples=["Guji V60 15 g"],
    )
    brew_id: int | None = Field(
        default=None,
        description="Copy this brew (id from list_brews or log_brew): it sets the coffee, the method and any value you omit.",
        examples=[1],
    )
    bean_id: int | None = Field(default=None, description="Coffee the recipe is for. Omit it with brew_id.", examples=[1])

    @model_validator(mode="after")
    def _brew_or_scratch(self) -> Self:
        if self.brew_id is not None:
            if self.bean_id is not None or self.method_id is not None:
                raise ValueError("brew_id already sets the coffee and the method: omit bean_id and method_id")
        elif self.bean_id is None or self.method_id is None or self.dose_grams is None:
            raise ValueError("give either brew_id, or all of bean_id, method_id and dose_grams")
        return self


class LotInput(BeanLotPurchase):
    model_config = ConfigDict(extra="forbid")


class CoffeeInput(BeanCreate):
    model_config = ConfigDict(extra="forbid")

    # The web form shows its "single_origin" default before saving; here nobody would see it.
    blend: Blend = Field(default="unknown", description="Single origin or a blend, if known.", examples=["single_origin"])
    lot: LotInput | None = Field(default=None, description="The bag the user has, if they have one.")

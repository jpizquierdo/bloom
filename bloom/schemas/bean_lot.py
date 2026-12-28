"""Pydantic DTOs for bean lots (a single physical purchase of a coffee)."""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from bloom.schemas.bean import BeanRead
from bloom.schemas.common import MAX_FREEZE_PORTIONS, MAX_FROZEN_NOTES_LENGTH, MAX_LOT_PRICE, MAX_LOT_WEIGHT_GRAMS, reject_null
from bloom.schemas.user import AuthorRead

FreezingStorageType = Literal["unknown", "coffee_bag", "coffee_jar", "zip_lock", "vacuum_sealed", "tube"]


class BeanLotPurchase(BaseModel):
    roast_date: date | None = Field(default=None, description="Roast date.", examples=["2026-07-01"])
    purchase_date: date | None = Field(default=None, description="Purchase date.", examples=["2026-07-05"])
    weight_grams: int | None = Field(default=None, gt=0, le=MAX_LOT_WEIGHT_GRAMS, description="Bag weight in grams.", examples=[250])
    price: Decimal | None = Field(default=None, ge=0, le=MAX_LOT_PRICE, description="Price paid for the bag.", examples=["18.50"])
    best_bean_date: date | None = Field(default=None, description="Best-before date printed on the bag.", examples=["2026-10-01"])
    bag_open_date: date | None = Field(default=None, description="Date the bag was opened.", examples=["2026-07-08"])


class BeanLotBase(BeanLotPurchase):
    freeze_date: date | None = Field(default=None, description="Date the bag was frozen.", examples=["2026-07-10"])
    unfreeze_date: date | None = Field(
        default=None, description="Date the bag was taken out of the freezer; not before `freeze_date`.", examples=["2026-08-01"]
    )
    freezing_storage_type: FreezingStorageType | None = Field(
        default=None, description="Container the coffee was frozen in.", examples=["vacuum_sealed"]
    )
    frozen_notes: str | None = Field(
        default=None, max_length=MAX_FROZEN_NOTES_LENGTH, description="Notes about the freezing.", examples=["Split into 20 g doses"]
    )


class BeanLotCreate(BeanLotBase):
    is_finished: bool = Field(default=False, description="Whether the bag is used up.", examples=[False])


class BeanLotUpdate(BeanLotBase):
    """All fields optional; only provided fields are applied (PATCH semantics)."""

    is_finished: bool | None = Field(default=None, description="Whether the bag is used up.", examples=[True])

    _no_null = reject_null("is_finished")


class BeanLotRead(BeanLotBase):
    model_config = ConfigDict(from_attributes=True)

    id: int = Field(examples=[1])
    bean_id: int = Field(examples=[1])
    user_id: int = Field(description="Owner id (who bought this bag).", examples=[1])
    owner: AuthorRead = Field(description="Owner (who bought this bag).")
    is_finished: bool = Field(examples=[False])
    frozen_id: str | None = Field(description="Short code to write on the frozen bag. Set by Bloom.", examples=["a3f9c2"])
    frozen_group_id: UUID | None = Field(description="Shared by a bag and the portions frozen from it. Set by Bloom.")
    created_at: datetime = Field(examples=["2026-07-05T09:30:00Z"])


class BeanLotWithBeanRead(BeanLotRead):
    """A lot together with the coffee it belongs to, for lookups that start from the lot."""

    bean: BeanRead = Field(description="The coffee this lot belongs to.")


class BeanLotFreeze(BaseModel):
    """Freeze part or all of a lot, one new lot per portion."""

    freeze_date: date = Field(description="Date the portions go into the freezer.", examples=["2026-12-10"])
    freezing_storage_type: FreezingStorageType | None = Field(
        default=None, description="Container the portions are frozen in.", examples=["vacuum_sealed"]
    )
    frozen_notes: str | None = Field(default=None, max_length=MAX_FROZEN_NOTES_LENGTH, description="Notes about the freezing.")
    portions: list[Annotated[int, Field(gt=0)]] = Field(
        min_length=1,
        max_length=MAX_FREEZE_PORTIONS,
        description="Weight in grams of each portion. They may not add up to more than the lot's weight; what is left stays in the lot.",
        examples=[[100, 100, 50]],
    )

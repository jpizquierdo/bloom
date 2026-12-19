"""Brew method lookup table (3: lookup, not enum)."""

from __future__ import annotations

from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, Numeric, SmallInteger, Text, text
from sqlalchemy.orm import Mapped, mapped_column

from bloom.db.base import Base


class BrewMethod(Base):
    """A brewing method (V60, Espresso, AeroPress…) with a category."""

    __tablename__ = "brew_method"
    __table_args__ = (
        CheckConstraint(
            "category IN ('espresso', 'pourover', 'immersion', 'moka')",
            name="ck_brew_method_category",
        ),
    )

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    name: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    category: Mapped[str] = mapped_column(Text, nullable=False)
    default_ratio: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    # Archived (false) methods stay readable on old brews but can't be picked for new ones (28).
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))

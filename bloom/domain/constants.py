"""Domain constants: brew-method categories and brewing-control-chart ranges.

Pure data only — no ORM, no FastAPI. Values use ``Decimal`` to stay consistent
with the ``NUMERIC`` columns they are compared against (never floating point).
"""

from decimal import Decimal
from typing import Final

# Mirror the CHECK on brew_method.category (bloom/db/models/brew_method.py).
CATEGORY_ESPRESSO: Final = "espresso"
CATEGORY_POUROVER: Final = "pourover"
CATEGORY_IMMERSION: Final = "immersion"
CATEGORY_MOKA: Final = "moka"

CATEGORIES: Final = (CATEGORY_ESPRESSO, CATEGORY_POUROVER, CATEGORY_IMMERSION, CATEGORY_MOKA)

# Control-chart target ranges as (low, high) inclusive bounds. Each brew category has its own
# strength (TDS %) band — immersion (French press / AeroPress) brews stronger than a pour-over,
# a moka pot sits between those and espresso, which is the most concentrated; the yield band is
# shared.
STRENGTH_RANGE_POUROVER: Final[tuple[Decimal, Decimal]] = (Decimal("1.15"), Decimal("1.50"))
STRENGTH_RANGE_IMMERSION: Final[tuple[Decimal, Decimal]] = (Decimal("1.40"), Decimal("1.70"))
STRENGTH_RANGE_MOKA: Final[tuple[Decimal, Decimal]] = (Decimal("3.0"), Decimal("6.0"))
STRENGTH_RANGE_ESPRESSO: Final[tuple[Decimal, Decimal]] = (Decimal("8.0"), Decimal("12.0"))
EY_RANGE: Final[tuple[Decimal, Decimal]] = (Decimal("18.0"), Decimal("22.0"))

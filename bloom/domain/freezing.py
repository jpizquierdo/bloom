"""Pure rules for freezing a bag (lot) in portions."""

import secrets
from decimal import ROUND_DOWN, Decimal

# No 0/o or 1/l/i: the code is written on a bag by hand and read back later.
FROZEN_CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"
FROZEN_CODE_LENGTH = 6


def new_frozen_code() -> str:
    """A short random code to write on a frozen bag."""
    return "".join(secrets.choice(FROZEN_CODE_ALPHABET) for _ in range(FROZEN_CODE_LENGTH))


def split_price(price: Decimal, weight_grams: int, portions: list[int]) -> tuple[list[Decimal], Decimal]:
    """Price each portion by its share of the weight, rounded down to the cent.

    Returns the portion prices and the remainder, which is never negative because every
    share is rounded down. The caller gives the remainder to whichever lot keeps the rest,
    so the prices always add up to the original price.
    """
    shares = [(price * grams / weight_grams).quantize(Decimal("0.01"), rounding=ROUND_DOWN) for grams in portions]
    return shares, price - sum(shares, Decimal("0"))

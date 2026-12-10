"""Pure freezing rules: portion prices and frozen bag codes."""

from decimal import Decimal

from bloom.domain.freezing import FROZEN_CODE_ALPHABET, FROZEN_CODE_LENGTH, new_frozen_code, split_price


def test_split_price_by_weight_with_the_remainder_left_over():
    # 250 g for 18.00: 100 g is 7.20 exactly, and the 50 g left over keeps 3.60.
    prices, remainder = split_price(Decimal("18.00"), 250, [100, 100])
    assert prices == [Decimal("7.20"), Decimal("7.20")]
    assert remainder == Decimal("3.60")


def test_split_price_rounds_down_so_the_total_is_kept():
    # 10.00 in three equal portions: 3.333… rounds down to 3.33 each, and the cent left over
    # goes to the remainder, so nothing is lost or invented.
    prices, remainder = split_price(Decimal("10.00"), 300, [100, 100, 100])
    assert prices == [Decimal("3.33")] * 3
    assert remainder == Decimal("0.01")
    assert sum(prices) + remainder == Decimal("10.00")


def test_split_price_remainder_is_never_negative():
    # Tiny price, many portions: rounding down keeps the remainder at or above zero.
    prices, remainder = split_price(Decimal("0.05"), 7, [1] * 7)
    assert all(price == Decimal("0.00") for price in prices)
    assert remainder == Decimal("0.05")


def test_frozen_code_shape():
    code = new_frozen_code()
    assert len(code) == FROZEN_CODE_LENGTH
    assert set(code) <= set(FROZEN_CODE_ALPHABET)
    # Characters easy to misread on a handwritten label are left out.
    assert not set("0o1li") & set(FROZEN_CODE_ALPHABET)

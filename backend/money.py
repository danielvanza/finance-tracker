"""Money conversion helpers: money crosses the API as integer cents (`*_cents` fields); the database holds Numeric(12, 2) euros, converted at the schema boundary by to_cents() and to_decimal()."""

from decimal import ROUND_HALF_UP, Decimal

_CENT = Decimal("0.01")


def to_cents(value) -> int:
    """Decimal|float|str|int (euros) -> integer cents. Quantize HALF_UP."""
    if isinstance(value, bool):
        raise TypeError("bool is not a monetary value")
    if isinstance(value, int):
        d = Decimal(value)
    elif isinstance(value, Decimal):
        d = value
    else:
        # Decimal(float) keeps the float's binary error, str() first gives the shortest repr: https://docs.python.org/3/library/decimal.html#decimal.Decimal
        d = Decimal(str(float(value)))
    return int(d.quantize(_CENT, rounding=ROUND_HALF_UP) * 100)


def to_decimal(cents: int) -> Decimal:
    """Integer cents -> Decimal euros quantized to 0.01."""
    if isinstance(cents, bool) or not isinstance(cents, int):
        raise TypeError("cents must be an int")
    return (Decimal(cents) / 100).quantize(_CENT)


def eur(cents: int) -> str:
    """Integer cents as the app writes an amount: 123456 gives "€1.234,56"."""
    whole, rest = divmod(abs(cents), 100)
    return f"{'-' if cents < 0 else ''}€{whole:,}".replace(",", ".") + f",{rest:02d}"

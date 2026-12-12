from decimal import Decimal
from types import SimpleNamespace

from aggregate import effective_parts
from categorizer.rules import is_sign_compatible
from models import CategoryType


def _category(kind: CategoryType) -> SimpleNamespace:
    return SimpleNamespace(id=1, type=kind)


def test_money_coming_in_fits_a_savings_category() -> None:
    assert is_sign_compatible(Decimal(460), _category(CategoryType.savings))
    assert not is_sign_compatible(Decimal(460), _category(CategoryType.wants))


def test_money_coming_in_on_savings_is_a_refund_part() -> None:
    tx = SimpleNamespace(
        splits=[], category_id=1, category=_category(CategoryType.savings), amount=Decimal(460), is_refund=False
    )
    assert effective_parts(tx) == [(1, Decimal(460), True)]


def test_money_going_into_savings_stays_a_saving() -> None:
    tx = SimpleNamespace(
        splits=[], category_id=1, category=_category(CategoryType.savings), amount=Decimal(-300), is_refund=False
    )
    assert effective_parts(tx) == [(1, Decimal(-300), False)]

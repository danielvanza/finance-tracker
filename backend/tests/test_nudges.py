"""The words of the weekly recap and of the month that ended: whole euros, and only an overrun that matters named."""

from collections.abc import Callable
from datetime import date

import pytest

import nudges

Said = Callable[..., list[str]]


def category(name: str, spent: int, planned: int) -> dict:
    return {"category": name, "type": "needs", "spent_cents": spent, "planned_cents": planned}


OVERVIEW = {
    "to": "2026-11-23",
    "data": "bank files cover it",
    "free_to_spend_cents": 41250,
    "free_per_day_cents": 4125,
    "days_left_after_today": 9,
    "fixed_bills_still_to_come_cents": 0,
    "of_those_in_this_month": 0,
    "spendable_plan_cents": 200000,
    "spendable_spent_cents": 200000,
    "income_cents": 400000,
    "spent_cents": {"savings": 0},
    "categories": [category("Food", 31000, 40000)],
}


@pytest.fixture
def said(monkeypatch: pytest.MonkeyPatch) -> Said:
    monkeypatch.setattr(nudges, "_newest_bank_date", lambda _db: date(2026, 11, 23))

    def _said(kind: str, **values: object) -> list[str]:
        monkeypatch.setattr(nudges.queries, "month_overview", lambda *_: {**OVERVIEW, **values})
        text = nudges.recap_text(None, date(2026, 11, 23)) if kind == "recap" else nudges.close_text(None, (2026, 11))
        return text.split("\n")

    return _said


def test_the_recap_is_in_whole_euros(said: Said) -> None:
    assert said("recap") == [
        "This week's recap.",
        "Free to spend until payday: €413, about €41 a day for 10 days.",
        "Nothing is over its plan. Most went to Food: €310 of €400.",
    ]
    assert said("recap", days_left_after_today=0)[1] == "Free to spend until payday: €413, today only."
    assert said("recap", free_per_day_cents=None)[1] == "Free to spend until payday: €413."
    assert (
        said("recap", free_to_spend_cents=-12000, days_left_after_today=0)[1]
        == "€120 more went out than was free to spend, with 1 day to go."
    )


@pytest.mark.parametrize(
    ("spent", "planned", "line"),
    [
        (44500, 40000, "Food: €45 more than planned (€445 of €400)."),
        (12000, 10000, "Food: €20 more than planned (€120 of €100)."),
        (11999, 10000, "Nothing is much over its plan. Most went to Food: €120 of €100."),
        (103000, 100000, "Nothing is much over its plan. Most went to Food: €1.030 of €1.000."),
        (1001, 1000, "Nothing is much over its plan. Most went to Food: €10 of €10."),
    ],
)
def test_only_an_overrun_of_20_euros_and_a_tenth_of_the_plan_is_named(
    said: Said, spent: int, planned: int, line: str
) -> None:
    assert said("recap", categories=[category("Food", spent, planned)])[-1] == line


def test_payments_still_to_sort_are_named(said: Said) -> None:
    assert said("recap", of_those_in_this_month=1)[-1] == "1 payment this month is still to sort and not counted."
    assert said("close", of_those_in_this_month=3)[-1] == "3 payments from November are still to sort and not counted."


@pytest.mark.parametrize(
    ("spent", "line"),
    [
        (200000, "Spent €2.000, exactly as planned."),
        (199980, "Spent €2.000, exactly as planned."),
        (190000, "Spent €1.900 of the €2.000 planned: €100 under."),
        (210000, "Spent €2.100: €100 more than the €2.000 planned."),
    ],
)
def test_a_month_that_ended_against_its_plan(said: Said, spent: int, line: str) -> None:
    assert said("close", spendable_spent_cents=spent)[1] == line


@pytest.mark.parametrize(
    ("saved", "line"),
    [
        (0, "Income was €4.000. Nothing went to savings."),
        (50000, "Income was €4.000, and €500 went to savings."),
        (-20000, "Income was €4.000, and €200 was taken from savings."),
    ],
)
def test_a_month_that_ended_says_what_was_saved(said: Said, saved: int, line: str) -> None:
    assert said("close", spent_cents={"savings": saved})[2] == line

"""The pictures under an answer: how dates are written, which way bars lie, and that each kind is drawn."""

import io

import numpy as np
import pytest
from matplotlib.image import imread

from assistant import charts
from assistant.figures import date_ticks

PHONE_PIXELS = 858
LONG_NAMES = ["Recreation & Entertainment", "Medical & Healthcare", "Food - Not Essential"]


def drawn(kind: str, labels: list[str], names: tuple[str, ...] = ("spent",), theme: str = "day") -> np.ndarray:
    chart = {
        "type": kind,
        "title": "Spending",
        "labels": labels,
        "series": [{"name": name, "values": [1000 * (i + 1) for i in range(len(labels))]} for name in names],
        "unit": "cents",
    }
    return imread(io.BytesIO(charts.render(chart, theme)))


def test_months_are_short_with_the_year_under_the_first_and_each_january() -> None:
    assert date_ticks(["2026-11", "2026-12", "2027-01", "2027-02"]) == ["Nov\n2026", "Dec", "Jan\n2027", "Feb"]
    assert date_ticks(["2026-11-05", "2026-11-12"]) == ["5 Nov\n2026", "12 Nov"]
    assert date_ticks(["2025", "2026"]) == ["2025", "2026"]


@pytest.mark.parametrize(("theme", "surface"), [("day", "#ffffff"), ("night", "#202a24")])
def test_a_chart_has_the_apps_own_surface(theme: str, surface: str) -> None:
    picture = drawn("line", ["2026-11", "2026-12"], theme=theme)
    assert "#" + "".join(f"{round(c * 255):02x}" for c in picture[2, 2, :3]) == surface


def test_a_chart_is_drawn_small_enough_to_read_on_a_phone() -> None:
    months = [f"2026-{m:02d}" for m in range(1, 13)]
    assert drawn("bars", months).shape[1] == drawn("line", months, ("a", "b")).shape[1] == PHONE_PIXELS


def test_bars_with_long_names_lie_down_and_take_the_height_they_need() -> None:
    assert charts._too_wide(LONG_NAMES)
    assert not charts._too_wide(["Needs", "Wants", "Savings"])
    tall = drawn("bars", [f"{name} {i}" for i in range(4) for name in LONG_NAMES])
    assert tall.shape[0] > drawn("bars", ["Needs", "Wants", "Savings"]).shape[0]


def test_one_month_and_a_long_run_of_days_are_drawn() -> None:
    assert drawn("bars", ["2026-11"], tuple(LONG_NAMES)).size
    assert drawn("line", [f"2026-11-{d:02d}" for d in range(1, 31)]).size

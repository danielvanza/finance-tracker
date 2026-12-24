"""Charts for the chats. Claude only says which result to draw; the numbers come from that result."""

import io
import math
import re
import textwrap
import threading

from assistant.figures import date_ticks

MAX_SERIES = 6
OTHER = "Other"
_WIDTH_INCHES, _HEIGHT_INCHES = 3.9, 3.0
_LEGEND_ROW_INCHES, _BAR_ROW_INCHES, _MAX_HEIGHT_INCHES = 0.2, 0.36, 12
_TITLE_CHARS, _NAME_CHARS, _LINE_CHARS = 40, 18, 40
_MOST_MONTHS, _MOST_DAYS = 12, 6
_EXACT_BARS, _LABELLED_BARS = 4, 7

_THEMES = {
    "day": {
        "surface": "#ffffff",
        "ink": "#1b2420",
        "quiet": "#5c6862",
        "grid": "#dde2da",
        "other": "#68736d",
        "series": ["#16558c", "#bf7fb9", "#3e7232", "#2b97c9", "#9a5a2c", "#8468d0"],
    },
    "night": {
        "surface": "#202a24",
        "ink": "#eceae4",
        "quiet": "#a3ada6",
        "grid": "#2a352f",
        "other": "#8e9a93",
        "series": ["#5590cc", "#a0599a", "#5e9352", "#2f9fce", "#b3703a", "#8a70cc"],
    },
}
_MARKERS = ["o", "s", "^", "D", "v", "P", "X"]
# matplotlib is not thread-safe: https://matplotlib.org/stable/users/faq.html#work-with-threads
_lock = threading.Lock()


class ChartError(Exception):
    pass


def _column(result: dict, name) -> int:
    try:
        return result["columns"].index(name)
    except ValueError:
        raise ChartError(f"no column {name}") from None


def prepare(spec, results: list[dict]) -> dict | None:
    """What to draw, taken from one query result. None if there is nothing worth drawing.

    Raises ChartError if the chart asked for can't be made from that result.
    """
    if not isinstance(spec, dict):
        raise ChartError("not a chart description")
    result = next((r for r in results if r.get("id") == spec.get("query")), None)
    if result is None or "rows" not in result:
        raise ChartError("no such result")
    if result["cut_off"]:
        raise ChartError("the result was cut off")

    x_at, y_at = _column(result, spec.get("x")), _column(result, spec.get("y"))
    series_at = _column(result, spec["series"]) if spec.get("series") else None
    labels: list[str] = []
    table: dict[str, dict[str, float]] = {}
    for row in result["rows"]:
        value = row[y_at]
        if value is None:
            continue
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ChartError("the values are not numbers")
        label, name = str(row[x_at]), str(row[series_at]) if series_at is not None else str(spec.get("y"))
        if label not in labels:
            labels.append(label)
        if label in table.setdefault(name, {}):
            raise ChartError("two values for one point")
        table[name][label] = value
    if sum(len(points) for points in table.values()) < 2:
        return None
    if all(re.fullmatch(r"\d{4}-\d{2}(-\d{2})?", label) for label in labels):
        labels.sort()

    ranked = sorted(table, key=lambda n: -sum(abs(v) for v in table[n].values()))
    kept, rest = ranked[:MAX_SERIES], ranked[MAX_SERIES:]
    if len(rest) == 1:
        kept, rest = ranked, []
    series = [{"name": n, "values": [table[n].get(label, 0) for label in labels]} for n in kept]
    if rest:
        series.append({"name": OTHER, "values": [sum(table[n].get(label, 0) for n in rest) for label in labels]})
    return {
        "type": "line" if spec.get("type") == "line" else "bars",
        "title": str(spec.get("title") or "")[:90],
        "labels": labels,
        "series": series,
        "unit": unit_of(str(spec.get("y"))),
    }


def unit_of(column: str) -> str:
    """How a column's values are shown, from the unit its name ends in."""
    for suffix, unit in (("_cents", "cents"), ("_eur", "euros"), ("_pct", "percent")):
        if column.endswith(suffix):
            return unit
    return "number"


def _dutch(value: float, decimals: int) -> str:
    return f"{value:,.{decimals}f}".translate(str.maketrans(",.", ".,"))


def exact_label(value: float, unit: str) -> str:
    """A figure as the text writes it, to the cent."""
    sign = "-" if value < 0 else ""
    size = abs(value)
    if unit in ("cents", "euros"):
        return f"{sign}€{_dutch(size / 100 if unit == 'cents' else size, 2)}"
    written = f"{size:.2f}".rstrip("0").rstrip(".").replace(".", ",")
    return f"{sign}{written}{'%' if unit == 'percent' else ''}"


def _tick_label(value: float, unit: str) -> str:
    sign = "-" if value < 0 else ""
    if unit in ("cents", "euros"):
        return f"{sign}€{_dutch(abs(value) / 100 if unit == 'cents' else abs(value), 0)}"
    return exact_label(value, unit)


def _colour(colours: dict, index: int, name: str) -> str:
    return colours["other"] if name == OTHER else colours["series"][index % len(colours["series"])]


def _place_legend(figure, count: int, colours: dict) -> None:
    height = figure.get_figheight()
    for columns in range(min(count, 4), 0, -1):
        legend = figure.legend(
            loc="outside lower center",
            ncols=columns,
            frameon=False,
            fontsize=9,
            labelcolor=colours["quiet"],
            handlelength=1.4,
            columnspacing=1.2,
        )
        figure.set_figheight(height + _LEGEND_ROW_INCHES * (math.ceil(count / columns) - 1))
        figure.canvas.draw()
        box = legend.get_window_extent(figure.canvas.get_renderer())
        if columns == 1 or (box.x0 >= 0 and box.x1 <= figure.bbox.x1):
            return
        legend.remove()


def _draw_lines(axes, chart: dict, colours: dict) -> None:
    series, positions = chart["series"], range(len(chart["labels"]))
    for i, s in enumerate(series):
        axes.plot(
            positions,
            s["values"],
            label=s["name"],
            color=_colour(colours, i, s["name"]),
            linewidth=2,
            marker=_MARKERS[i % len(_MARKERS)],
            markersize=7,
            markeredgecolor=colours["surface"],
            markeredgewidth=1.5,
            zorder=3,
        )
    if len(series) == 1:
        *before, last = series[0]["values"]
        above = not before or last >= before[-1]
        axes.annotate(
            exact_label(last, chart["unit"]),
            (positions[-1], last),
            textcoords="offset points",
            xytext=(0, 9 if above else -9),
            ha="center",
            va="bottom" if above else "top",
            color=colours["ink"],
            fontsize=9,
        )


def _draw_bars(axes, chart: dict, colours: dict, *, sideways: bool) -> None:
    labels, series, unit = chart["labels"], chart["series"], chart["unit"]
    draw, across, start = (axes.barh, "height", "left") if sideways else (axes.bar, "width", "bottom")
    base = [0.0] * len(labels)
    for i, s in enumerate(series):
        bars = draw(
            range(len(labels)),
            s["values"],
            **{across: 0.62, start: base},
            label=s["name"],
            color=_colour(colours, i, s["name"]),
            edgecolor=colours["surface"],
            linewidth=1.5,
            zorder=3,
        )
        if len(series) == 1 and (sideways or len(labels) <= _LABELLED_BARS):
            written = exact_label if sideways or len(labels) <= _EXACT_BARS else _tick_label
            axes.bar_label(
                bars, labels=[written(v, unit) for v in s["values"]], padding=3, color=colours["ink"], fontsize=9
            )
        base = [b + v for b, v in zip(base, s["values"], strict=False)]


def _name_labels(axes, labels: list[str], *, sideways: bool) -> None:
    if sideways:
        axes.set_yticks(range(len(labels)), [textwrap.fill(label, _NAME_CHARS) for label in labels])
        axes.invert_yaxis()
        return
    if all(re.fullmatch(r"[\d-]+", label) for label in labels):
        most = _MOST_DAYS if any(label.count("-") > 1 for label in labels) else _MOST_MONTHS
        shown = range(0, len(labels), math.ceil(len(labels) / most))
        dated = all(re.fullmatch(r"\d{4}(-\d{2}){0,2}", label) for label in labels)
        names = [labels[i] for i in shown]
        axes.set_xticks(
            shown, [f"{name}\n " if "\n" not in name else name for name in date_ticks(names)] if dated else names
        )
        return
    axes.set_xticks(range(len(labels)), labels)
    if _too_wide(labels):
        axes.tick_params(axis="x", labelrotation=45)


def _too_wide(labels: list[str]) -> bool:
    return max(map(len, labels)) * len(labels) > _LINE_CHARS


def render(chart: dict, theme: str = "day") -> bytes:
    """The chart as a PNG, drawn to be read at 352 px wide.

    Drawn fresh from the saved numbers, so it can follow the app's theme. Bars whose names do not fit side by side lie
    down, a name in front of each.
    """
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure
    from matplotlib.ticker import FuncFormatter, MaxNLocator

    colours = _THEMES["night" if theme == "night" else "day"]
    labels, series, unit = chart["labels"], chart["series"], chart["unit"]
    negative = any(v < 0 for s in series for v in s["values"])
    lines = chart["type"] == "line" or (len(series) > 1 and negative)
    sideways = not lines and _too_wide(labels) and not all(re.fullmatch(r"[\d-]+", label) for label in labels)
    height = min(max(_HEIGHT_INCHES, 1 + _BAR_ROW_INCHES * len(labels)), _MAX_HEIGHT_INCHES)
    with _lock:
        figure = Figure(
            figsize=(_WIDTH_INCHES, height if sideways else _HEIGHT_INCHES),
            dpi=220,
            facecolor=colours["surface"],
            layout="constrained",
        )
        figure.get_layout_engine().set(w_pad=0.1, h_pad=0.1)
        FigureCanvasAgg(figure)
        axes = figure.add_subplot(facecolor=colours["surface"])
        if lines:
            _draw_lines(axes, chart, colours)
        else:
            _draw_bars(axes, chart, colours, sideways=sideways)
        _name_labels(axes, labels, sideways=sideways)
        if sideways:
            axes.margins(x=0.28 if len(series) == 1 else 0.05)
        else:
            spare = max(0, 3 - len(labels)) / 2
            axes.set_xlim(-0.5 - spare, len(labels) - 0.5 + spare)
            if negative or (lines and len(series) == 1):
                axes.margins(y=0.14)
        values, base_side = (axes.xaxis, "left") if sideways else (axes.yaxis, "bottom")
        whole = all(float(v).is_integer() for s in series for v in s["values"])
        values.set_major_locator(MaxNLocator(3 if sideways else 6, integer=whole))
        values.set_major_formatter(FuncFormatter(lambda value, _: _tick_label(value, unit)))
        values.grid(visible=True, color=colours["grid"], linewidth=0.8, zorder=0)
        axes.tick_params(colors=colours["quiet"], labelsize=9, length=0)
        axes.set_axisbelow(True)
        for side, spine in axes.spines.items():
            spine.set_visible(side == base_side)
            spine.set_color(colours["grid"])
        if chart["title"]:
            figure.suptitle(
                textwrap.fill(chart["title"], _TITLE_CHARS), x=0.03, ha="left", color=colours["ink"], fontsize=11
            )
        if len(series) > 1:
            _place_legend(figure, len(series), colours)

        output = io.BytesIO()
        figure.savefig(output, format="png", facecolor=colours["surface"])
    return output.getvalue()

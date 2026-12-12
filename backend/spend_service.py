"""Shared aggregation queries for the dashboard/budget/transactions routers.

Single seam for: financial-month bounds, the confirmed-transactions query,
and effective-parts grouping (S4). Every total in the app flows through here;
routers must not hand-roll these loops.
"""

from decimal import Decimal

from sqlalchemy.orm import Session, selectinload

from aggregate import is_spend_part, spend_contribution
from financial_month import MonthStarts, get_financial_month_range
from models import MonthStart, Setting, Transaction

DEFAULT_START_DAY = 24


def get_start_day(db: Session) -> MonthStarts:
    """The start day setting, carrying the start dates chosen for single months."""
    setting = db.query(Setting).filter_by(key="financial_month_start_day").first()
    chosen = {(m.year, m.month): m.start_date for m in db.query(MonthStart).all()}
    return MonthStarts(int(setting.value) if setting else DEFAULT_START_DAY, chosen)


def financial_month_bounds(db, year, mo):
    """(start_date, end_date) for label month year-mo."""
    return get_financial_month_range(year, mo, get_start_day(db))


def confirmed_parts_in_range(db, start_date, end_date):
    txs = (
        db.query(Transaction)
        .options(selectinload(Transaction.splits))
        .filter(
            Transaction.counted_on >= start_date,
            Transaction.counted_on <= end_date,
            Transaction.confirmed == True,  # noqa: E712 — historic form
        )
        .all()
    )
    # A bill paid from a set-aside counts only for the part that had not been set aside yet.
    import set_asides  # it needs this module's start day

    start_day = get_start_day(db)
    return [p for t in txs for p in set_asides.counted_parts(t, start_day)]


def spend_totals_by_category(parts, skip_cat_ids=frozenset()):
    """category_id -> spend contribution (refunds netted) for spend-bearing
    parts outside skip_cat_ids. Mirrors the former dashboard/budget loops:
    is_spend_part(amount, refund) gates, spend_contribution signs.
    """
    totals: dict[int, Decimal] = {}
    for cid, amount, refund in parts:
        if cid is None or cid in skip_cat_ids:
            continue
        if is_spend_part(amount, refund):
            totals[cid] = totals.get(cid, Decimal(0)) + spend_contribution(amount, refund)
    return totals


def income_totals_by_category(parts, skip_cat_ids=frozenset()):
    """category_id -> sum of positive, non-refund parts (true income only)."""
    totals: dict[int, Decimal] = {}
    for cid, amount, refund in parts:
        if cid is None or cid in skip_cat_ids:
            continue
        if amount > 0 and not refund:
            totals[cid] = totals.get(cid, Decimal(0)) + amount
    return totals

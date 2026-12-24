from datetime import date
from decimal import Decimal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session, object_session, selectinload

import guesses
import money
import spend_service
from db import get_db
from financial_month import MonthStarts, get_financial_month_range, label_month_for_date, parse_month
from importers.base import make_hash
from models import CategorisedBy, Category, Transaction, TransactionSource, TransactionSplit
from schemas import CountsIn, SplitIn, SplitOut, TransactionCreate, TransactionOut, TransactionPatch

router = APIRouter(prefix="/transactions", tags=["transactions"])

EXPENSE_TYPES = ("needs", "wants", "savings")


class SplitPartIn(SplitIn):
    """A split part with an optional refund flag; None is stored as NULL and the part inherits its parent's flag."""

    is_refund: bool | None = None


class TransactionPatchV2(TransactionPatch):
    splits: list[SplitPartIn] | None = None
    remember: bool = False


class RestoreRow(BaseModel):
    """A payment as it was: its category or parts, whether it counted, and how it was sorted."""

    id: int
    category_id: int | None
    confirmed: bool
    categorised_by: CategorisedBy | None
    is_refund: bool
    splits: list[SplitPartIn]


class RestoreIn(BaseModel):
    rows: list[RestoreRow]


def _label(d: date, start_day: MonthStarts) -> str:
    year, mo = label_month_for_date(d, start_day)
    return f"{year}-{mo:02d}"


def _to_out(tx: Transaction, start_day: MonthStarts | None = None) -> dict:
    if start_day is None:
        start_day = spend_service.get_start_day(object_session(tx))
    bank_month = _label(tx.date, start_day)
    return TransactionOut(
        id=tx.id,
        date=tx.date,
        amount=tx.amount,
        description=tx.description,
        source=str(tx.source),
        category_id=tx.category_id,
        category_name=tx.category.name if tx.category else None,
        confirmed=tx.confirmed,
        categorised_by=str(tx.categorised_by) if tx.categorised_by else None,
        ai_confidence=tx.ai_confidence,
        is_refund=tx.is_refund,
        set_aside_id=tx.set_aside_id,
        set_aside_name=tx.set_aside.name if tx.set_aside else None,
        splits=[
            SplitOut(
                id=s.id,
                category_id=s.category_id,
                category_name=s.category.name if s.category else None,
                amount=s.amount,
                is_refund=(tx.is_refund if s.is_refund is None else s.is_refund),
            )
            for s in tx.splits
        ],
        bank_month=bank_month,
        counts_in=_label(tx.counts_on, start_day) if tx.counts_on else None,
        hides_shop=guesses.hides_shop(guesses.shop_pattern(tx.description)),
    ).model_dump(by_alias=True)


def _payment(tx_id: int, db: Session, status: int = 404) -> Transaction:
    tx = db.get(Transaction, tx_id)
    if tx is None:
        raise HTTPException(status_code=status, detail="This payment is no longer there.")
    return tx


def _require_category(category_id: int, db: Session) -> Category:
    cat = db.get(Category, category_id)
    if not cat:
        raise HTTPException(status_code=422, detail="That category no longer exists. Pick another one.")
    return cat


def _require_spending(cat: Category):
    if cat.type not in EXPENSE_TYPES:
        raise HTTPException(
            status_code=422,
            detail=f"A refund goes to a needs, wants or savings category; {cat.name} is an {cat.type} category.",
        )


def _validate_refund(amount: Decimal, categories: list[Category]):
    if amount <= 0:
        raise HTTPException(status_code=422, detail="Only money that came in can be a refund.")
    for cat in categories:
        _require_spending(cat)


def _check_refund(tx: Transaction, db: Session):
    if tx.is_refund:
        cat_ids = [s.category_id for s in tx.splits] if tx.splits else [tx.category_id]
        categories = [db.get(Category, cid) for cid in cat_ids if cid is not None]
        _validate_refund(tx.amount, [c for c in categories if c])


def _counts_nowhere(tx: Transaction) -> bool:
    return tx.category_id is None and not tx.splits and tx.set_aside_id is None


def _no_category() -> HTTPException:
    return HTTPException(status_code=422, detail="Pick a category first.")


def _apply_splits(tx: Transaction, splits: list[SplitPartIn], db: Session):
    if len(splits) == 0:
        tx.splits = []
        return
    if len(splits) == 1:
        raise HTTPException(status_code=422, detail="A split needs at least two parts.")
    for s in splits:
        if s.amount == 0:
            raise HTTPException(status_code=422, detail="Give every part an amount.")
        if (tx.amount > 0) != (s.amount > 0):
            raise HTTPException(
                status_code=422, detail="The parts must all be money out, or all be money in, like the payment."
            )
        category = _require_category(s.category_id, db)
        if s.is_refund:
            _require_spending(category)
    total = sum(s.amount for s in splits)
    if total != tx.amount:
        whole, together = (money.eur(abs(money.to_cents(amount))) for amount in (tx.amount, total))
        raise HTTPException(status_code=422, detail=f"The parts must add up to {whole}; together they are {together}.")
    tx.splits = [TransactionSplit(category_id=s.category_id, amount=s.amount, is_refund=s.is_refund) for s in splits]
    tx.category_id = None


@router.get("")
def list_transactions(
    month: str | None = None,
    category_id: int | None = None,
    source: str | None = None,
    confirmed: bool | None = None,
    db: Session = Depends(get_db),
):
    q = db.query(Transaction).options(selectinload(Transaction.splits))
    if month:
        try:
            year, mo = parse_month(month)
        except ValueError:
            raise HTTPException(status_code=422, detail="That is not a month.") from None
        start_date, end_date = spend_service.financial_month_bounds(db, year, mo)
        q = q.filter(Transaction.counted_on >= start_date, Transaction.counted_on <= end_date)
    if category_id is not None:
        q = q.filter(
            or_(
                Transaction.category_id == category_id,
                Transaction.splits.any(TransactionSplit.category_id == category_id),
            )
        )
    if source:
        q = q.filter(Transaction.source == source)
    if confirmed is not None:
        q = q.filter(Transaction.confirmed == confirmed)
    q = q.order_by(Transaction.confirmed.asc(), Transaction.date.desc())
    start_day = spend_service.get_start_day(db)
    return [_to_out(tx, start_day) for tx in q.all()]


@router.get("/review")
def next_review(skip_ids: list[int] = Query(default=[]), db: Session = Depends(get_db)):
    """Give the oldest waiting payment that is not in skip_ids, or null.

    With it come its likely categories (`options`), what the payer typed (`note`), whether a rule could be made
    for its shop (`can_remember`) and every waiting payment of that shop in that direction, itself included
    (`same_shop_ids`; a payment service that hides the shop gives only itself).
    """
    q = db.query(Transaction).filter(Transaction.confirmed.is_(False))
    if skip_ids:
        q = q.filter(~Transaction.id.in_(skip_ids))
    tx = q.order_by(Transaction.date.asc()).first()
    if not tx:
        return None
    pattern = guesses.shop_pattern(tx.description)
    group = guesses.Group(pattern, tx.amount > 0, rows=[tx], only=tx.id)
    return {
        **_to_out(tx),
        "options": guesses.options_for(db, group),
        "note": guesses.typed_note(tx),
        "can_remember": guesses.can_remember(db, tx),
        "same_shop_ids": [tx.id, *(other.id for other in guesses.same_shop(db, tx))],
    }


@router.post("", status_code=201)
def create_transaction(body: TransactionCreate, db: Session = Depends(get_db)):
    """Create a manual transaction (not from a CSV). Auto-confirmed: the user
    just picked the category themselves.
    """
    if body.amount == 0:
        raise HTTPException(status_code=422, detail="Enter an amount above zero.")
    cat = _require_category(body.category_id, db)
    if body.is_refund:
        _validate_refund(body.amount, [cat])
    tx = Transaction(
        date=body.date,
        amount=body.amount,
        description=body.description,
        source=TransactionSource.manual,
        category_id=body.category_id,
        confirmed=True,
        categorised_by="manual",
        is_refund=body.is_refund,
        import_hash=make_hash("manual", body.date, body.amount, body.description, uuid4().hex),
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)
    return _to_out(tx)


@router.patch("/{tx_id}")
def patch_transaction(tx_id: int, body: TransactionPatchV2, db: Session = Depends(get_db)):
    """Change a payment's category, parts, refund mark or whether it counts.

    An answer to a waiting payment also sorts its shop's other waiting ones, and makes a rule when `remember` is set.
    Answers the payment, the other payments it sorted (`settled_ids`), whether the shop was remembered
    (`rule_made`) and whether its shop can be offered as always ask (`can_always_ask`).
    """
    tx = _payment(tx_id, db)
    was_waiting = not tx.confirmed
    was_guess = tx.categorised_by == "ai"
    if body.category_id is not None:
        _require_category(body.category_id, db)
        tx.category_id = body.category_id
        if tx.categorised_by in ("ai", "rule", None):
            tx.categorised_by = "manual"
    if body.is_refund is not None:
        tx.is_refund = body.is_refund
    if body.confirmed is not None:
        if body.confirmed and body.splits is None and _counts_nowhere(tx):
            raise _no_category()
        tx.confirmed = body.confirmed
        if body.confirmed and was_waiting and tx.categorised_by in ("ai", None):
            tx.categorised_by = "manual"
    if body.splits is not None:
        _apply_splits(tx, body.splits, db)
    _check_refund(tx, db)
    settled, rule = [], None
    answered = tx.confirmed and (was_waiting or (was_guess and body.category_id is not None))
    if answered and tx.category_id is not None and not tx.splits and not tx.is_refund:
        db.flush()
        db.refresh(tx)
        settled = guesses.settle_like(db, tx)
        if body.remember:
            rule = guesses.remember(db, tx)
    db.commit()
    db.refresh(tx)
    return {
        **_to_out(tx),
        "settled_ids": [other.id for other in settled],
        "rule_made": rule is not None,
        "can_always_ask": guesses.can_always_ask(db, tx),
    }


@router.put("/restore")
def restore_transactions(body: RestoreIn, db: Session = Depends(get_db)):
    """Put payments back as they were, all of them or none: the undo of an answer, a bulk change or a new rule.

    No other payment is sorted and no rule is made. A 422 when a payment or a category is gone.
    """
    for row in body.rows:
        tx = _payment(row.id, db, status=422)
        if row.category_id is not None:
            _require_category(row.category_id, db)
        tx.category_id = row.category_id
        _apply_splits(tx, row.splits, db)
        tx.confirmed = row.confirmed
        tx.categorised_by = row.categorised_by
        tx.is_refund = row.is_refund
        if tx.confirmed and _counts_nowhere(tx):
            raise _no_category()
        _check_refund(tx, db)
    db.commit()
    return {"restored": len(body.rows)}


def move_to_month(db: Session, tx: Transaction, month: str | None) -> None:
    """Count a payment in another financial month ('YYYY-MM'), keeping its bank date; None or the bank date's
    own month counts it there again. A later month counts it on its first day, an earlier one on its last.

    Raises ValueError for a month that is not 'YYYY-MM'.
    """
    start_day = spend_service.get_start_day(db)
    if month is None or month == _label(tx.date, start_day):
        tx.counts_on = None
        return
    try:
        year, mo = parse_month(month)
    except ValueError:
        msg = f"month must be 'YYYY-MM', not {month!r}"
        raise ValueError(msg) from None
    start, end = get_financial_month_range(year, mo, start_day)
    tx.counts_on = start if start > tx.date else end


@router.put("/{tx_id}/counts-in")
def put_counts_in(tx_id: int, body: CountsIn, db: Session = Depends(get_db)):
    """Move a payment to another financial month for every total; its bank date stays."""
    tx = _payment(tx_id, db)
    try:
        move_to_month(db, tx, body.month)
    except ValueError:
        raise HTTPException(status_code=422, detail="That is not a month.") from None
    db.commit()
    db.refresh(tx)
    return _to_out(tx)


@router.delete("/{tx_id}")
def delete_transaction(tx_id: int, db: Session = Depends(get_db)):
    tx = _payment(tx_id, db)
    if tx.source != TransactionSource.manual:
        raise HTTPException(status_code=422, detail="Only payments you added by hand can be deleted here.")
    db.delete(tx)
    db.commit()
    return {"deleted": tx_id}

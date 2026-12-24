"""Notes on a month's plan: one per category per month, and one for the month as a whole."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from db import get_db
from financial_month import parse_month
from models import Category, PlanNote
from routers.budget import BUDGETED

router = APIRouter(prefix="/plan-notes", tags=["plan-notes"])

MAX_NOTE = 2000


class PlanNoteIn(BaseModel):
    """A note to keep for a month. Empty text removes it; no category_id means the month's own note."""

    month: str
    category_id: int | None = None
    text: Annotated[str, Field(max_length=MAX_NOTE)]


def _label(month_date: date) -> str:
    return f"{month_date.year}-{month_date.month:02d}"


def month_of(month: str) -> date:
    """Read a 'YYYY-MM' label as the month's first day; a 422 when it is not one."""
    try:
        year, mo = parse_month(month)
    except (TypeError, ValueError):
        raise HTTPException(status_code=422, detail="That is not a month.") from None
    return date(year, mo, 1)


def set_note(db: Session, month_date: date, category_id: int | None, text: str) -> None:
    """Keep `text` as the note for a month (and category), or remove the note when the text is empty."""
    text = text.strip()
    if len(text) > MAX_NOTE:
        raise HTTPException(status_code=422, detail=f"A note can be at most {MAX_NOTE} characters")
    if category_id is not None:
        category = db.get(Category, category_id)
        if category is None:
            raise HTTPException(status_code=404, detail="That category no longer exists. Pick another one.")
        if category.type.value not in BUDGETED:
            raise HTTPException(status_code=422, detail=f"{category.name} has no plan, so it has no notes")
    note = db.query(PlanNote).filter_by(category_id=category_id, month=month_date).first()
    if not text:
        if note is not None:
            db.delete(note)
    elif note is None:
        db.add(PlanNote(category_id=category_id, month=month_date, text=text))
    else:
        note.text = text
    db.commit()


@router.get("")
def get_notes(month: Annotated[str, Query()], db: Annotated[Session, Depends(get_db)]) -> list[dict]:
    """Return the notes of a month, of the month before it and of the same month a year before: what Plan shows.

    Each is {category_id (null: the month's own note), month ('YYYY-MM'), text}.
    """
    first = month_of(month)
    wanted = {
        date(first.year + (first.month - 1 + by) // 12, (first.month - 1 + by) % 12 + 1, 1) for by in (0, -1, -12)
    }
    rows = db.query(PlanNote).filter(PlanNote.month.in_(wanted)).order_by(PlanNote.month, PlanNote.id).all()
    return [{"category_id": r.category_id, "month": _label(r.month), "text": r.text} for r in rows]


@router.put("")
def put_note(body: PlanNoteIn, db: Annotated[Session, Depends(get_db)]) -> dict:
    """Keep a note for a month, for a category or for the month itself; empty text removes it."""
    set_note(db, month_of(body.month), body.category_id, body.text)
    return {"month": body.month, "category_id": body.category_id, "text": body.text.strip()}

"""The first-run tour: whether each person has finished or skipped it."""

from typing import Annotated

from fastapi import APIRouter, Depends, Header
from sqlalchemy.orm import Session

import clock
from db import get_db
from models import TourSeen

router = APIRouter(prefix="/tour", tags=["tour"])

PERSON_HEADER = "X-Finances-User"
MAX_PERSON = 100


def person(x_finances_user: Annotated[str, Header(alias=PERSON_HEADER)] = "") -> str:
    """Who is signed in, as the dashboard's sign-in proxy names them in X-Finances-User.

    Empty when nobody is named.
    """
    # safety: X-Finances-User is trusted only because the proxy sets it and never passes on a browser's (docs/adr/0001-safety-rules.md, rule 10)
    return x_finances_user.strip().lower()[:MAX_PERSON]


@router.get("")
def get_tour(who: Annotated[str, Depends(person)], db: Annotated[Session, Depends(get_db)]) -> dict[str, bool]:
    """Whether this person has finished or skipped the first-run tour."""
    return {"seen": db.get(TourSeen, who) is not None}


@router.put("")
def mark_tour_seen(who: Annotated[str, Depends(person)], db: Annotated[Session, Depends(get_db)]) -> dict[str, bool]:
    """Record that this person has finished or skipped the tour, on every device. Others are not affected."""
    if db.get(TourSeen, who) is None:
        db.add(TourSeen(person=who, seen_at=clock.now()))
        db.commit()
    return {"seen": True}

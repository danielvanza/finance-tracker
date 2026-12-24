from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

import guesses
from categorizer.rules import is_sign_compatible
from db import get_db
from models import AskShop, Category, Rule, Transaction
from schemas import RuleCreate, RuleUpdate

router = APIRouter(prefix="/rules", tags=["rules"])

MIN_PATTERN = 2


def _to_out(rule: Rule) -> dict:
    return {
        "id": rule.id,
        "pattern": rule.pattern,
        "category_id": rule.category_id,
        "category_name": rule.category.name,
    }


def _pattern(raw: str) -> str:
    pattern = " ".join(raw.split())
    if len(pattern) < MIN_PATTERN:
        raise HTTPException(
            status_code=422,
            detail=(f"A rule's text needs at least {MIN_PATTERN} characters, or it would match almost every payment"),
        )
    return pattern


def _category(category_id: int, db: Session) -> Category:
    category = db.get(Category, category_id)
    if category is None:
        raise HTTPException(status_code=422, detail="That category no longer exists. Pick another one.")
    return category


def _rule(rule_id: int, db: Session) -> Rule:
    rule = db.get(Rule, rule_id)
    if rule is None:
        raise HTTPException(status_code=404, detail="This rule is no longer there.")
    return rule


def _check_text(pattern: str, db: Session) -> None:
    text = guesses.squeeze(pattern)
    if guesses.hides_shop(text):
        raise HTTPException(
            status_code=422,
            detail=f"“{pattern}” only names a payment service, which hides the shop, so it cannot be a rule.",
        )
    asked = next((shop for shop in guesses.ask_shops(db) if guesses.fits(text, shop) or guesses.fits(shop, text)), None)
    if asked is not None:
        raise HTTPException(status_code=422, detail=f"“{asked}” is always asked about, so it cannot have a rule.")


def _twin(pattern: str, category: Category, db: Session, rule_id: int | None = None) -> Rule | None:
    text = guesses.squeeze(pattern)
    for other in db.query(Rule).order_by(Rule.id):
        fits_too = any(is_sign_compatible(way, category) and is_sign_compatible(way, other.category) for way in (-1, 1))
        if other.id != rule_id and guesses.squeeze(other.pattern) == text and fits_too:
            return other
    return None


def _refuse(twin: Rule) -> HTTPException:
    return HTTPException(
        status_code=422,
        detail=f"“{twin.pattern}” already has a rule: {twin.category.name}. Change that rule instead.",
    )


@router.get("")
def list_rules(db: Session = Depends(get_db)):
    return [_to_out(r) for r in db.query(Rule).order_by(Rule.id).all()]


class AskShopIn(BaseModel):
    transaction_id: int


@router.get("/ask-shops")
def list_ask_shops(db: Session = Depends(get_db)):
    """Shops that are different every time: their payments are always asked about."""
    return [{"pattern": p} for p in guesses.ask_shops(db)]


@router.post("/ask-shops")
def add_ask_shop(body: AskShopIn, db: Session = Depends(get_db)):
    """Always ask about this payment's shop. A rule that sorted the shop is removed."""
    tx = db.get(Transaction, body.transaction_id)
    if tx is None:
        raise HTTPException(422, f"There is no payment with id {body.transaction_id}")
    try:
        pattern, removed = guesses.always_ask(db, tx)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    db.commit()
    return {"pattern": pattern, "removed_rules": removed}


@router.delete("/ask-shops")
def delete_ask_shop(pattern: str = Query(...), db: Session = Depends(get_db)):
    """Let Claude sort this shop's payments by itself again."""
    shop = db.get(AskShop, guesses.squeeze(pattern))
    if shop is None:
        raise HTTPException(404, f"“{pattern}” is not a shop that is always asked about")
    db.delete(shop)
    db.commit()
    return {"deleted": shop.pattern}


@router.post("")
def create_rule(body: RuleCreate, db: Session = Depends(get_db)):
    """Add a rule.

    A 422 when its text only names a payment service, is at a shop that is always asked about, or already has a
    rule for money going the same way.
    """
    pattern, category = _pattern(body.pattern), _category(body.category_id, db)
    _check_text(pattern, db)
    twin = _twin(pattern, category, db)
    if twin is not None:
        raise _refuse(twin)
    rule = Rule(pattern=pattern, category_id=category.id)
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return _to_out(rule)


@router.patch("/{rule_id}")
def update_rule(rule_id: int, body: RuleUpdate, db: Session = Depends(get_db)):
    """Change a rule's text or category, refused like a new rule when that is what makes it one that cannot work."""
    rule = _rule(rule_id, db)
    pattern = rule.pattern if body.pattern is None else _pattern(body.pattern)
    category = rule.category if body.category_id is None else _category(body.category_id, db)
    if guesses.squeeze(pattern) != guesses.squeeze(rule.pattern):
        _check_text(pattern, db)
    twin = _twin(pattern, category, db, rule_id)
    if twin is not None and twin is not _twin(rule.pattern, rule.category, db, rule_id):
        raise _refuse(twin)
    rule.pattern, rule.category_id = pattern, category.id
    db.commit()
    return _to_out(rule)


@router.delete("/{rule_id}")
def delete_rule(rule_id: int, db: Session = Depends(get_db)):
    rule = _rule(rule_id, db)
    db.delete(rule)
    db.commit()
    return {"deleted": rule_id}

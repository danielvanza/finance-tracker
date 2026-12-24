from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from db import get_db
from models import Budget, Category, CategoryType, PlanNote, Rule, Transaction, TransactionSplit
from schemas import CategoryCreate, CategoryReorder

router = APIRouter(prefix="/categories", tags=["categories"])

MAX_NAME = 40
BUDGETED_TYPES = (CategoryType.needs, CategoryType.wants, CategoryType.savings)


def _out(cat: Category) -> dict:
    return {
        "id": cat.id,
        "name": cat.name,
        "type": str(cat.type),
        "sort_order": cat.sort_order,
    }


@router.get("")
def list_categories(db: Session = Depends(get_db)):
    return [_out(c) for c in db.query(Category).order_by(Category.sort_order).all()]


class CategoryPatch(BaseModel):
    type: str | None = None
    name: str | None = None
    force: bool = False


def _usage(db: Session, category_id: int) -> dict[str, int]:
    whole = db.query(Transaction).filter_by(category_id=category_id).count()
    split = db.query(TransactionSplit.transaction_id).filter_by(category_id=category_id).distinct().count()
    counts = {"payment": whole + split, "rule": db.query(Rule).filter_by(category_id=category_id).count()}
    return {word: n for word, n in counts.items() if n}


def _listed(usage: dict[str, int]) -> str:
    return " and ".join(f"{n} {word}{'' if n == 1 else 's'}" for word, n in usage.items())


def _name(raw: str, db: Session, category: Category | None = None) -> str:
    name = raw.strip()
    if category is not None and name == category.name:
        return name
    if not name:
        raise HTTPException(status_code=422, detail="Give the category a name.")
    if len(name) > MAX_NAME:
        raise HTTPException(status_code=422, detail=f"Keep the name to {MAX_NAME} characters.")
    if db.query(Category).filter_by(name=name).first():
        raise HTTPException(status_code=422, detail=f"There is already a category called {name}.")
    return name


@router.post("", status_code=201)
def create_category(body: CategoryCreate, db: Session = Depends(get_db)):
    try:
        cat_type = CategoryType(body.type)
    except ValueError:
        raise HTTPException(status_code=422, detail=f"Invalid type: {body.type}") from None

    name = _name(body.name, db)
    if body.sort_order is not None:
        sort_order = body.sort_order
    else:
        max_order = db.query(func.max(Category.sort_order)).scalar()
        sort_order = (max_order or 0) + 1

    cat = Category(name=name, type=cat_type, sort_order=sort_order)
    db.add(cat)
    db.flush()

    if cat_type in BUDGETED_TYPES:
        db.add(Budget(category_id=cat.id, month=None, planned_amount=Decimal(0)))

    db.commit()
    db.refresh(cat)
    return _out(cat)


@router.patch("/reorder")
def reorder_categories(body: CategoryReorder, db: Session = Depends(get_db)):
    if len(body.category_ids) < 2:
        raise HTTPException(status_code=422, detail="Need at least 2 category ids to reorder")

    cats = db.query(Category).filter(Category.id.in_(body.category_ids)).all()
    cats_by_id = {c.id: c for c in cats}
    missing = [cid for cid in body.category_ids if cid not in cats_by_id]
    if missing:
        raise HTTPException(status_code=422, detail=f"Unknown category id(s): {missing}")

    sort_orders = sorted(c.sort_order for c in cats)
    for cat_id, sort_order in zip(body.category_ids, sort_orders, strict=False):
        cats_by_id[cat_id].sort_order = sort_order

    db.commit()
    return [{"id": cid, "sort_order": cats_by_id[cid].sort_order} for cid in body.category_ids]


@router.patch("/{category_id}")
def patch_category(category_id: int, body: CategoryPatch, db: Session = Depends(get_db)):
    cat = db.get(Category, category_id)
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found")
    new_type = None
    if body.type is not None:
        try:
            new_type = CategoryType(body.type)
        except ValueError:
            raise HTTPException(status_code=422, detail=f"Invalid type: {body.type}") from None
        if new_type != cat.type:
            usage = _usage(db, category_id)
            if usage and not body.force:
                raise HTTPException(
                    status_code=409,
                    detail=f"{cat.name} is used by {_listed(usage)}. Changing its type changes past months too.",
                )
        cat.type = new_type
    if body.name is not None:
        cat.name = _name(body.name, db, cat)
    db.commit()
    db.refresh(cat)
    return _out(cat)


@router.delete("/{category_id}")
def delete_category(category_id: int, db: Session = Depends(get_db)):
    cat = db.get(Category, category_id)
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found")

    usage = _usage(db, category_id)
    if usage:
        them = "that" if sum(usage.values()) == 1 else "those"
        raise HTTPException(
            status_code=409,
            detail=f"{cat.name} is still used by {_listed(usage)}. Move {them} to another category first.",
        )

    db.query(Budget).filter_by(category_id=category_id).delete()
    db.query(PlanNote).filter_by(category_id=category_id).delete()
    db.delete(cat)
    db.commit()
    return {"deleted": category_id}

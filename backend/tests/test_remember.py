"""A shop is remembered for next time only when a person asks for it."""

from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

import guesses
from db import get_db
from main import app
from models import Category, Rule, Transaction
from seed import run_seed


@pytest.fixture
def client(db):
    app.dependency_overrides[get_db] = lambda: db
    run_seed(db)
    yield TestClient(app)
    app.dependency_overrides.clear()


def waiting(db, name: str, cents: int = -1000, day: int = 1) -> Transaction:
    tx = Transaction(
        date=date(2026, 3, day),
        amount=Decimal(cents) / 100,
        description=name,
        source="ing",
        import_hash=f"{name}-{day}-{cents}",
        confirmed=False,
        categorised_by="ai",
        ai_options=[],
    )
    db.add(tx)
    db.commit()
    return tx


def category(db, name: str) -> Category:
    return db.query(Category).filter_by(name=name).one()


def test_an_answer_sorts_the_shops_waiting_payments_and_makes_no_rule(client, db):
    first, second = (
        waiting(db, "Sample Bakery 12 Enschede NLD", day=1),
        waiting(db, "Sample Bakery 12 Enschede NLD", day=2),
    )
    sorted_rows = guesses.answer(db, [first], category(db, "Food - Essential"))
    db.commit()
    assert {t.id for t in sorted_rows} == {first.id, second.id}
    assert first.confirmed and second.confirmed and second.category.name == "Food - Essential"
    assert db.query(Rule).filter(Rule.pattern.like("sample bakery%")).count() == 0

    assert [t.id for t in guesses.to_remember(db, sorted_rows)] == [first.id]
    rule = guesses.remember(db, first)
    db.commit()
    assert (rule.pattern, rule.category.name) == ("sample bakery", "Food - Essential")
    assert guesses.to_remember(db, sorted_rows) == []
    assert guesses.remember(db, second).id == rule.id
    assert db.query(Rule).filter_by(pattern="sample bakery").count() == 1


def test_nothing_is_offered_for_a_refund_or_a_payment_service(client, db):
    refund = waiting(db, "Sample Web Shop Returns", cents=2500)
    guesses.answer(db, [refund], category(db, "Clothing"))
    hidden = waiting(db, "Tikkie")
    guesses.answer(db, [hidden], category(db, "Miscellaneous"))
    db.commit()
    assert refund.is_refund and hidden.confirmed
    assert guesses.to_remember(db, [refund, hidden]) == []


def test_the_review_card_remembers_only_when_ticked(client, db):
    plain, ticked = waiting(db, "Sample Florist 3 Zwolle NLD"), waiting(db, "Sample Garage 4 Zwolle NLD")
    home = category(db, "Home & DIY").id
    assert client.patch(f"/transactions/{plain.id}", json={"category_id": home, "confirmed": True}).status_code == 200
    assert db.query(Rule).filter(Rule.pattern.like("sample florist%")).count() == 0
    assert (
        client.patch(
            f"/transactions/{ticked.id}", json={"category_id": home, "confirmed": True, "remember": True}
        ).status_code
        == 200
    )
    assert [r.category_id for r in db.query(Rule).filter_by(pattern="sample garage")] == [home]


def test_a_bank_name_does_not_tell_the_shop():
    hidden = ("Tikkie via ABN AMRO", "Tikkie via Rabobank", "AAB INZ TIKKIE", "PayPal Europe S.a.r.l. et Cie S.C.A")
    told = ("PayPal *Spotify", "Tikkie J. de Vries via Rabobank", "Rabobank", "Albert Heijn 1172 Enschede")
    assert all(guesses.hides_shop(guesses.shop_pattern(name)) for name in hidden)
    assert not any(guesses.hides_shop(guesses.shop_pattern(name)) for name in told)


def test_the_review_says_what_is_known_about_the_shop(client, db):
    first = waiting(db, "Sample Bakery 12 Enschede NLD", day=1)
    first.note = "Name: X Description: oppas  december" + " x" * 80 + " IBAN: NL00"
    second = waiting(db, "Sample Bakery 14 Enschede NLD", day=2)
    refund = waiting(db, "Sample Bakery 12 Enschede NLD", cents=500, day=3)
    tikkies = [waiting(db, "Tikkie via ABN AMRO", day=day) for day in (4, 5)]
    db.commit()

    shown = client.get("/transactions/review").json()
    assert (shown["id"], shown["can_remember"], shown["hides_shop"]) == (first.id, True, False)
    assert shown["note"].startswith("oppas december x") and len(shown["note"]) <= 80
    assert sorted(shown["same_shop_ids"]) == [first.id, second.id]

    skip = {"skip_ids": [first.id, second.id, refund.id]}
    shown = client.get("/transactions/review", params=skip).json()
    assert (shown["id"], shown["note"], shown["can_remember"], shown["hides_shop"]) == (tikkies[0].id, "", False, True)
    assert shown["same_shop_ids"] == [tikkies[0].id]

    guesses.always_ask(db, first)
    db.commit()
    assert client.get("/transactions/review").json()["can_remember"] is False


def test_an_answer_says_what_it_did(client, db):
    first, second = (waiting(db, "Sample Bakery 12 Enschede NLD", day=day) for day in (1, 2))
    food, home = category(db, "Food - Essential").id, category(db, "Home & DIY").id
    said = client.patch(
        f"/transactions/{first.id}", json={"category_id": food, "confirmed": True, "remember": True}
    ).json()
    assert (said["settled_ids"], said["rule_made"], said["can_always_ask"]) == ([second.id], True, False)

    said = client.patch(f"/transactions/{second.id}", json={"category_id": home}).json()
    assert (said["settled_ids"], said["rule_made"], said["can_always_ask"]) == ([], False, False)

    third = waiting(db, "Sample Bakery 12 Enschede NLD", day=3)
    said = client.patch(f"/transactions/{third.id}", json={"category_id": food, "confirmed": True}).json()
    assert said["can_always_ask"] is True

    client.post("/rules/ask-shops", json={"transaction_id": first.id})
    said = client.patch(f"/transactions/{second.id}", json={"category_id": home}).json()
    assert said["can_always_ask"] is False

    tikkie = waiting(db, "Tikkie via ABN AMRO")
    said = client.patch(
        f"/transactions/{tikkie.id}", json={"category_id": home, "confirmed": True, "remember": True}
    ).json()
    assert (said["rule_made"], said["can_always_ask"]) == (False, False)


RESTORED = ("id", "category_id", "confirmed", "categorised_by", "is_refund")


def as_it_was(payment: dict) -> dict:
    parts = [{k: part[k] for k in ("category_id", "amount_cents", "is_refund")} for part in payment["splits"]]
    return {k: payment[k] for k in RESTORED} | {"splits": parts}


def test_restore_puts_an_answer_and_a_split_back(client, db):
    first, second = (waiting(db, "Sample Bakery 12 Enschede NLD", day=day) for day in (1, 2))
    refund, split = waiting(db, "Sample Web Shop", cents=2500), waiting(db, "Sample Market", day=5)
    food, home = category(db, "Food - Essential").id, category(db, "Home & DIY").id
    second.category_id = home
    db.commit()
    client.patch(f"/transactions/{refund.id}", json={"category_id": home, "is_refund": True, "confirmed": True})
    parts = [{"category_id": food, "amount_cents": -400}, {"category_id": home, "amount_cents": -600}]
    client.patch(f"/transactions/{split.id}", json={"splits": parts, "confirmed": True})
    before = [as_it_was(p) for p in client.get("/transactions").json()]

    client.patch(f"/transactions/{first.id}", json={"category_id": food, "confirmed": True})
    client.patch(f"/transactions/{refund.id}", json={"category_id": food})
    client.patch(f"/transactions/{split.id}", json={"splits": [], "category_id": food})
    assert db.query(Transaction).filter_by(confirmed=False).count() == 0
    rules = db.query(Rule).count()

    assert client.put("/transactions/restore", json={"rows": before}).json() == {"restored": 4}
    after = [as_it_was(p) for p in client.get("/transactions").json()]
    assert sorted(after, key=lambda p: p["id"]) == sorted(before, key=lambda p: p["id"])
    assert db.query(Rule).count() == rules


@pytest.mark.parametrize(
    ("change", "said"),
    [
        ({"id": 999999}, "This payment is no longer there."),
        ({"category_id": 999999}, "That category no longer exists. Pick another one."),
        ({"category_id": None}, "Pick a category first."),
        ({"is_refund": True}, "Only money that came in can be a refund."),
    ],
)
def test_restore_changes_nothing_when_one_row_cannot(client, db, change, said):
    good, bad = waiting(db, "Sample Bakery"), waiting(db, "Sample Market")
    row = {
        "category_id": category(db, "Clothing").id,
        "confirmed": True,
        "categorised_by": "manual",
        "is_refund": False,
        "splits": [],
    }
    refused = client.put("/transactions/restore", json={"rows": [row | {"id": good.id}, row | {"id": bad.id} | change]})
    assert (refused.status_code, refused.json()["detail"]) == (422, said)
    db.rollback()
    assert not good.confirmed and good.category_id is None

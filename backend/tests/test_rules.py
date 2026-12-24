import pytest
from fastapi.testclient import TestClient

from db import get_db
from main import app
from models import AskShop, Category, Rule
from seed import run_seed


@pytest.fixture
def client(db):
    app.dependency_overrides[get_db] = lambda: db
    run_seed(db)
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_create_rule(client, db):
    cat = db.query(Category).first()
    r = client.post("/rules", json={"pattern": "ziggo", "category_id": cat.id})
    assert r.status_code == 200
    assert r.json()["pattern"] == "ziggo"


def test_list_rules(client, db):
    cat = db.query(Category).first()
    client.post("/rules", json={"pattern": "ziggo", "category_id": cat.id})
    r = client.get("/rules")
    assert r.status_code == 200
    assert any(rule["pattern"] == "ziggo" for rule in r.json())


def test_delete_rule(client, db):
    cat = db.query(Category).first()
    r = client.post("/rules", json={"pattern": "ziggo", "category_id": cat.id})
    rule_id = r.json()["id"]
    client.delete(f"/rules/{rule_id}")
    r2 = client.get("/rules")
    assert all(rule["id"] != rule_id for rule in r2.json())


def _named(db, name) -> int:
    return db.query(Category).filter_by(name=name).one().id


def test_a_second_rule_that_could_never_work_is_refused(client, db):
    food, other, income = (_named(db, n) for n in ("Food - Essential", "Miscellaneous", "Other Income"))
    first = client.post("/rules", json={"pattern": "Lidl", "category_id": food}).json()
    for category_id in (other, food):
        refused = client.post("/rules", json={"pattern": " lidl ", "category_id": category_id})
        assert refused.status_code == 422
        assert refused.json()["detail"] == ("“Lidl” already has a rule: Food - Essential. Change that rule instead.")
    refund = client.post("/rules", json={"pattern": "lidl", "category_id": income})
    assert refund.status_code == 200
    assert client.patch(f"/rules/{refund.json()['id']}", json={"category_id": other}).status_code == 422

    jumbo = client.post("/rules", json={"pattern": "jumbo", "category_id": other}).json()
    assert client.patch(f"/rules/{jumbo['id']}", json={"pattern": "LIDL"}).status_code == 422
    assert client.patch(f"/rules/{first['id']}", json={"pattern": "lidl", "category_id": other}).status_code == 200


def test_an_older_double_rule_can_still_be_changed(client, db):
    food, other = _named(db, "Food - Essential"), _named(db, "Miscellaneous")
    first, second = Rule(pattern="Lidl", category_id=food), Rule(pattern="lidl", category_id=other)
    db.add_all([first, second])
    db.commit()
    assert client.patch(f"/rules/{first.id}", json={"pattern": "Lidl", "category_id": other}).status_code == 200


@pytest.mark.parametrize("text", ["Tikkie", "tikkie via ABN AMRO", "PayPal Europe"])
def test_a_payment_service_gets_no_rule(client, db, text):
    refused = client.post("/rules", json={"pattern": text, "category_id": _named(db, "Miscellaneous")})
    assert refused.status_code == 422
    assert "only names a payment service" in refused.json()["detail"]


def test_a_shop_that_is_always_asked_about_gets_no_rule(client, db):
    db.add(AskShop(pattern="bol.com utrecht"))
    db.commit()
    for text in ("Bol.com", "bol.com utrecht nld"):
        refused = client.post("/rules", json={"pattern": text, "category_id": _named(db, "Miscellaneous")})
        assert (refused.status_code, refused.json()["detail"]) == (
            422,
            "“bol.com utrecht” is always asked about, so it cannot have a rule.",
        )


def test_a_rule_that_is_gone_says_so(client):
    for gone in (client.patch("/rules/999", json={"pattern": "abc"}), client.delete("/rules/999")):
        assert (gone.status_code, gone.json()["detail"]) == (404, "This rule is no longer there.")

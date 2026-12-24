from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from db import get_db
from main import app
from models import Budget, Category, Transaction, TransactionSplit
from routers import dashboard as dashboard_router
from routers import recurring as recurring_router
from seed import run_seed


@pytest.fixture
def client(db, monkeypatch):
    app.dependency_overrides[get_db] = lambda: db
    run_seed(db)
    monkeypatch.setattr(dashboard_router, "_today", lambda: date(2026, 4, 8))
    yield TestClient(app)
    app.dependency_overrides.clear()


def _cat(db, name):
    return db.query(Category).filter_by(name=name).one()


def _tx(db, when, euros, category, *, source="ing", confirmed=True, key=None, is_refund=False):
    tx = Transaction(
        date=when,
        amount=Decimal(euros),
        description="x",
        source=source,
        category_id=category.id if category else None,
        confirmed=confirmed,
        import_hash=key or f"{when}-{euros}-{source}-{confirmed}",
        is_refund=is_refund,
    )
    db.add(tx)
    db.commit()
    return tx


def _set_plan(db, label, amounts):
    client_month = date(*label, 1)
    for name, euros in amounts.items():
        row = db.query(Budget).filter_by(category_id=_cat(db, name).id, month=client_month).first()
        if row:
            row.planned_amount = Decimal(euros)
        else:
            db.add(Budget(category_id=_cat(db, name).id, month=client_month, planned_amount=Decimal(euros)))
    db.commit()


def test_no_month_means_the_financial_month_containing_today(db, client, monkeypatch):
    monkeypatch.setattr(dashboard_router, "_today", lambda: date(2026, 4, 25))
    body = client.get("/dashboard/pace").json()
    assert body["month"] == "2026-05"
    assert (body["start_date"], body["end_date"]) == ("2026-04-24", "2026-05-23")
    assert body["day_number"] == 2


def test_empty_when_no_bank_file_was_ever_imported(client):
    body = client.get("/dashboard/pace").json()
    assert body["status"] == "empty"
    assert body["daily"] == []
    assert body["pace_delta_cents"] is None
    assert body["behind_months"] == []
    assert [b["source"] for b in body["last_import_by_bank"]] == ["ing"]


def test_gap_names_the_months_since_the_last_bank_file(db, client):
    _tx(db, date(2026, 2, 10), "-10.00", _cat(db, "Utilities"))
    body = client.get("/dashboard/pace").json()
    assert body["status"] == "gap"
    assert body["data_through"] is None
    assert body["behind_months"] == ["2026-02", "2026-03", "2026-04"]
    bank = {b["source"]: b["last_date"] for b in body["last_import_by_bank"]}
    assert bank == {"ing": "2026-02-10"}


def test_manual_entries_alone_do_not_answer_the_month(db, client):
    _tx(db, date(2026, 4, 1), "-10.00", _cat(db, "Utilities"), source="manual")
    assert client.get("/dashboard/pace").json()["status"] == "empty"


def test_pace_counts_needs_and_wants_through_the_last_bank_day(db, client):
    _set_plan(db, (2026, 4), {"Utilities": "310.00", "Miscellaneous": "0.00"})
    needs = _cat(db, "Utilities")
    wants = _cat(db, "Miscellaneous")
    savings = _cat(db, "DEGIRO")
    _tx(db, date(2026, 3, 24), "-20.00", needs)
    _tx(db, date(2026, 3, 26), "-5.00", wants)
    _tx(db, date(2026, 3, 26), "-100.00", savings)
    _tx(db, date(2026, 3, 26), "-40.00", needs, confirmed=False)

    body = client.get("/dashboard/pace").json()

    assert body["status"] == "ok"
    assert body["data_through"] == "2026-03-26"
    assert [d["cumulative_cents"] for d in body["daily"]] == [2000, 2000, 2500]
    assert body["actual_cents"]["savings"] == 10000
    assert body["spendable_actual_cents"] == 2500
    assert body["to_review"] == 1
    rows = client.get("/budget?month=2026-04").json()
    spendable = [r["planned_amount_cents"] for r in rows if r["category_type"] != "savings"]
    assert body["pace_delta_cents"] == 2500 - sum(plan * 3 // body["days_total"] for plan in spendable)


def test_refunds_and_splits_net_like_every_other_total(db, client):
    needs = _cat(db, "Utilities")
    wants = _cat(db, "Miscellaneous")
    _tx(db, date(2026, 3, 25), "10.00", needs, is_refund=True)
    split = _tx(db, date(2026, 3, 25), "-30.00", None, key="split")
    db.add_all(
        [
            TransactionSplit(transaction_id=split.id, category_id=needs.id, amount=Decimal("-20.00")),
            TransactionSplit(transaction_id=split.id, category_id=wants.id, amount=Decimal("-10.00")),
        ]
    )
    db.commit()

    body = client.get("/dashboard/pace?month=2026-04").json()

    assert body["actual_cents"]["needs"] == 1000
    assert body["actual_cents"]["wants"] == 1000
    assert body["daily"][-1]["cumulative_cents"] == 2000


def test_past_month_has_no_today_position(db, client):
    _tx(db, date(2026, 2, 26), "-10.00", _cat(db, "Utilities"))
    body = client.get("/dashboard/pace?month=2026-03").json()
    assert body["status"] == "ok"
    assert body["day_number"] is None and body["days_left"] is None
    assert body["current_month"] == "2026-04"


def test_bad_month_is_rejected(client):
    assert client.get("/dashboard/pace?month=April").status_code == 422


def _plan_only(db, client, label, amounts):
    client.get("/dashboard/pace", params={"month": f"{label[0]}-{label[1]:02d}"})
    db.query(Budget).filter_by(month=date(*label, 1)).update({"planned_amount": Decimal(0)})
    db.commit()
    _set_plan(db, label, amounts)


def _spread(db, start, daily_euros, category):
    from datetime import timedelta

    for i, euros in enumerate(daily_euros):
        _tx(db, start + timedelta(days=i), euros, category, key=f"spread-{i}-{category.name}")


def test_free_counts_money_in_out_expected_bills_and_savings(db, client, monkeypatch):
    _plan_only(db, client, (2026, 4), {"Utilities": "400.00", "Miscellaneous": "100.00", "DEGIRO": "50.00"})
    salary, needs, wants = _cat(db, "Salary"), _cat(db, "Utilities"), _cat(db, "Miscellaneous")
    _tx(db, date(2026, 3, 24), "1000.00", salary, key="pay")
    _spread(db, date(2026, 3, 24), ["-10.00"] * 15, needs)
    _tx(db, date(2026, 4, 8), "-30.00", wants, key="today")
    for when in (date(2026, 1, 24), date(2026, 2, 24), date(2026, 3, 24)):
        _tx(db, when, "1000.00", salary, key=f"s{when}")
    free = client.get("/dashboard/pace").json()["free"]
    assert free["money_in_cents"] == 200000
    assert free["spent_cents"] == 15000 + 3000
    assert free["to_save_cents"] == 5000 and free["saved_cents"] == 0
    assert free["income_expected_cents"] == 0
    expect = 200000 - 18000 - free["bills_cents"] - free["set_aside_cents"]
    assert free["free_cents"] == expect
    assert free["plan_free_cents"] == 50000 - 18000 - free["bills_cents"] - free["set_aside_cents"]
    assert free["still_to_come_cents"] == free["bills_cents"] + free["set_aside_cents"] + 5000


def test_saved_money_has_left_the_pot_and_replaces_the_planned_savings(db, client):
    _plan_only(db, client, (2026, 4), {"Utilities": "400.00", "DEGIRO": "50.00"})
    _tx(db, date(2026, 3, 24), "500.00", _cat(db, "Salary"), key="pay")
    _tx(db, date(2026, 3, 25), "-80.00", _cat(db, "DEGIRO"), key="sv")
    free = client.get("/dashboard/pace").json()["free"]
    assert (free["saved_cents"], free["to_save_cents"]) == (8000, 0)
    assert free["free_cents"] == 50000 - 8000 - free["bills_cents"] - free["set_aside_cents"]


def test_average_day_uses_finished_days_and_skips_big_payment_days(db, client):
    _plan_only(db, client, (2026, 4), {"Utilities": "400.00", "Miscellaneous": "100.00"})
    needs = _cat(db, "Utilities")
    _spread(
        db,
        date(2026, 3, 24),
        [
            "-10.00",
            "-20.00",
            "-300.00",
            "-10.00",
            "-20.00",
            "-10.00",
            "-20.00",
            "-10.00",
            "-10.00",
            "-20.00",
            "-10.00",
            "-20.00",
            "-10.00",
            "-20.00",
            "-10.00",
        ],
        needs,
    )
    _tx(db, date(2026, 4, 8), "-45.00", needs, key="today")
    body = client.get("/dashboard/pace").json()
    assert body["data_through"] == "2026-04-08"
    day = body["ordinary_day"]
    assert (day["days"], day["spent_cents"], day["avg_cents"]) == (14, 20000, 1429)
    free = body["free"]
    assert (free["avg_day_cents"], free["avg_day_days"], free["avg_day_spent_cents"]) == (1429, 14, 20000)
    assert free["days_ahead"] == 15
    assert free["month_end_cents"] == free["free_cents"] - 1429 * 15


def test_days_the_files_do_not_reach_count_as_still_ahead(db, client, monkeypatch):
    _plan_only(db, client, (2026, 4), {"Utilities": "400.00"})
    _spread(db, date(2026, 3, 24), ["-10.00"] * 10, _cat(db, "Utilities"))
    free = client.get("/dashboard/pace").json()["free"]
    assert free["avg_day_cents"] == 1000
    assert free["days_ahead"] == 21


def test_early_month_says_nothing_about_the_average_day(db, client, monkeypatch):
    monkeypatch.setattr(dashboard_router, "_today", lambda: date(2026, 3, 28))
    _plan_only(db, client, (2026, 4), {"Utilities": "400.00"})
    _spread(db, date(2026, 3, 24), ["-10.00"] * 4, _cat(db, "Utilities"))
    body = client.get("/dashboard/pace").json()
    assert body["ordinary_day"] is None
    assert body["free"]["avg_day_cents"] is None and body["free"]["month_end_cents"] is None
    assert body["free"]["free_cents"] is not None


def test_a_past_month_has_its_average_day_and_money_in(db, client, monkeypatch):
    monkeypatch.setattr(dashboard_router, "_today", lambda: date(2026, 5, 10))
    _plan_only(db, client, (2026, 4), {"Utilities": "400.00"})
    _tx(db, date(2026, 3, 24), "900.00", _cat(db, "Salary"), key="pay")
    _spread(db, date(2026, 3, 25), ["-10.00"] * 30, _cat(db, "Utilities"))
    _tx(db, date(2026, 5, 9), "-1.00", _cat(db, "Utilities"), key="later")
    body = client.get("/dashboard/pace", params={"month": "2026-04"}).json()
    assert body["free"] is None
    assert body["money_in_cents"] == 90000
    assert (body["ordinary_day"]["avg_cents"], body["ordinary_day"]["days"]) == (968, 31)


def test_gap_and_empty_have_no_average_day(db, client):
    assert client.get("/dashboard/pace").json()["ordinary_day"] is None
    assert client.get("/dashboard/pace").json()["money_in_cents"] == 0


def test_money_taken_from_savings_lowers_saved_and_adds_to_free(db, client):
    _plan_only(db, client, (2026, 4), {"Utilities": "400.00", "DEGIRO": "50.00"})
    _tx(db, date(2026, 3, 24), "500.00", _cat(db, "Salary"), key="pay")
    _tx(db, date(2026, 3, 25), "-300.00", _cat(db, "Savings Transfer"), key="in")
    _tx(db, date(2026, 3, 26), "460.00", _cat(db, "Savings Transfer"), key="out")
    body = client.get("/dashboard/pace").json()
    free = body["free"]
    assert free["money_in_cents"] == 50000
    assert free["saved_cents"] == 30000 - 46000
    assert free["taken_from_savings_cents"] == 46000
    assert body["actual_cents"]["savings"] == -16000
    assert free["free_cents"] == 50000 + 16000 - free["bills_cents"] - free["set_aside_cents"]


def test_a_payment_moved_to_the_next_month_counts_there_only(db, client):
    salary = _cat(db, "Salary")
    _tx(db, date(2026, 3, 20), "-5.00", _cat(db, "Utilities"), key="march")
    gift = _tx(db, date(2026, 3, 23), "500.00", salary, key="gift")
    _tx(db, date(2026, 3, 24), "1000.00", salary, key="pay")
    assert client.get("/dashboard/pace").json()["free"]["money_in_cents"] == 100000

    moved = client.put(f"/transactions/{gift.id}/counts-in", json={"month": "2026-04"}).json()
    assert (moved["date"], moved["bank_month"], moved["counts_in"]) == ("2026-03-23", "2026-03", "2026-04")
    assert client.get("/dashboard/pace").json()["free"]["money_in_cents"] == 150000
    assert client.get("/dashboard/pace?month=2026-03").json()["money_in_cents"] == 0
    assert gift.id in [t["id"] for t in client.get("/transactions?month=2026-04").json()]
    assert gift.id not in [t["id"] for t in client.get("/transactions?month=2026-03").json()]

    back = client.put(f"/transactions/{gift.id}/counts-in", json={"month": "2026-03"}).json()
    assert back["counts_in"] is None
    assert client.get("/dashboard/pace").json()["free"]["money_in_cents"] == 100000


def test_moving_to_an_earlier_month_counts_on_its_last_day(db, client):
    tx = _tx(db, date(2026, 3, 25), "-40.00", _cat(db, "Utilities"), key="late")
    client.put(f"/transactions/{tx.id}/counts-in", json={"month": "2026-03"})
    db.refresh(tx)
    assert tx.counts_on == date(2026, 3, 23) and tx.date == date(2026, 3, 25)


def test_counts_in_refuses_a_month_that_is_not_a_month(db, client):
    tx = _tx(db, date(2026, 3, 25), "-40.00", _cat(db, "Utilities"), key="bad")
    assert client.put(f"/transactions/{tx.id}/counts-in", json={"month": "April"}).status_code == 422
    assert client.put("/transactions/999999/counts-in", json={"month": "2026-04"}).status_code == 404


def _bill(db, name, category, euros, days):
    for when in days:
        db.add(
            Transaction(
                date=when,
                amount=Decimal(euros),
                description=name,
                source="ing",
                category_id=_cat(db, category).id,
                confirmed=True,
                import_hash=f"{name}-{when}",
            )
        )
    db.commit()


@pytest.fixture
def on(monkeypatch):
    def set_today(today):
        monkeypatch.setattr(dashboard_router, "_today", lambda: today)
        monkeypatch.setattr(recurring_router, "_today", lambda: today)

    set_today(date(2026, 4, 8))
    return set_today


def test_the_plan_steps_on_the_day_a_fixed_bill_was_paid_and_is_due(db, client, on):
    _plan_only(db, client, (2026, 4), {"Taxes & Mortgage": "1310.00", "Utilities": "80.00", "Fun Account": "31.00"})
    _bill(db, "Mortgage Bank", "Taxes & Mortgage", "-1000.00", [date(2026, m, 26) for m in (1, 2, 3)])
    _bill(db, "Water Board", "Utilities", "-60.00", [date(2026, 1, 15), date(2026, 2, 15), date(2026, 3, 15)])
    _tx(db, date(2026, 4, 7), "-1.00", _cat(db, "Clothing"))

    body = client.get("/dashboard/pace").json()
    line = body["plan_daily"]
    assert len(line) == body["days_total"] == 31
    assert line[:3] == [1000 + 64, 2000 + 129, 100000 + 3000 + 193]
    due = (date(2026, 4, 15) - date(2026, 3, 24)).days
    assert line[due] - line[due - 1] == 6000 + 1000 + 64
    assert line[-1] == body["spendable_plan_cents"] == 139000
    assert body["pace_delta_cents"] == body["spendable_actual_cents"] - line[14]

    by_now = body["plan_by_now_by_category"]
    assert by_now[str(_cat(db, "Taxes & Mortgage").id)] == 100000 + 15000
    assert by_now[str(_cat(db, "Fun Account").id)] == 1500
    assert [bill["state"] for bill in body["free"]["bills"]] == ["due"]
    on(date(2026, 4, 16))
    assert [bill["state"] for bill in client.get("/dashboard/pace").json()["free"]["bills"]] == ["expected"]


def test_bills_above_their_plan_are_scaled_down_to_it(db, client, on):
    on(date(2026, 5, 10))
    _plan_only(db, client, (2026, 4), {"Utilities": "100.01"})
    _bill(db, "Energy Company", "Utilities", "-90.00", [date(2026, m, 25) for m in (1, 2, 3)])
    _bill(db, "Water Board", "Utilities", "-60.00", [date(2026, 2, 10), date(2026, 3, 10), date(2026, 4, 10)])
    line = client.get("/dashboard/pace?month=2026-04").json()["plan_daily"]
    assert line[:2] == [0, 6000]
    assert (line[16], line[17], line[-1]) == (6000, 10001, 10001)


def test_a_payment_that_is_not_a_fixed_bill_makes_no_step(db, client, on):
    _plan_only(db, client, (2026, 4), {"Taxes & Mortgage": "310.00"})
    _bill(db, "Mortgage Bank", "Taxes & Mortgage", "-200.00", [date(2026, m, 26) for m in (1, 2, 3)])
    client.post("/recurring/ignored", json={"key": "mortgage bank"})
    assert client.get("/dashboard/pace").json()["plan_daily"] == [1000 * day for day in range(1, 32)]


def test_a_bill_moved_to_this_month_steps_on_the_day_it_counts(db, client, on):
    _plan_only(db, client, (2026, 4), {"Taxes & Mortgage": "1000.00"})
    _bill(db, "Mortgage Bank", "Taxes & Mortgage", "-1000.00", [date(2026, m, 23) for m in (1, 2, 3)])
    db.query(Transaction).filter_by(date=date(2026, 3, 23)).one().counts_on = date(2026, 3, 24)
    db.commit()
    line = client.get("/dashboard/pace").json()["plan_daily"]
    assert (line[0], line[-1]) == (50000, 100000)


def test_without_bank_data_the_line_is_there_and_the_plan_by_now_is_not(client):
    body = client.get("/dashboard/pace").json()
    assert body["plan_daily"][-1] == body["spendable_plan_cents"]
    assert body["plan_by_now_by_category"] == {}


def test_a_month_the_files_cover_to_its_last_day_is_not_behind(db, client, on):
    on(date(2026, 3, 24))
    _tx(db, date(2026, 3, 22), "-10.00", _cat(db, "Utilities"))
    assert client.get("/dashboard/pace").json()["behind_months"] == ["2026-03", "2026-04"]
    _tx(db, date(2026, 3, 23), "-10.00", _cat(db, "Utilities"))
    assert client.get("/dashboard/pace").json()["behind_months"] == ["2026-04"]

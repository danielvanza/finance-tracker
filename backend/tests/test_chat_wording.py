"""What the chat's cards, choices, buttons and starters say."""

from collections.abc import Iterator
from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest
from botkit import Preview
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

import db as database
from assistant import actions, bot, questions
from db import Base
from models import Category, Transaction

DASH = f"-{actions.WORD_JOINER}"


def payment(tx_id: int, description: str, **values: object) -> Transaction:
    return Transaction(
        **{
            "id": tx_id,
            "date": date(2026, 11, 12),
            "amount": Decimal("-4.50"),
            "description": description,
            "source": "ing",
            "import_hash": f"h-{tx_id}",
            "category_id": 1,
            "confirmed": True,
            **values,
        }
    )


@pytest.fixture
def ledger(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Session]:
    engine = create_engine(f"sqlite:///{tmp_path / 'finance.db'}", connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    maker = sessionmaker(bind=engine)
    monkeypatch.setattr(database, "engine", engine)
    monkeypatch.setattr(bot, "SessionLocal", maker)
    monkeypatch.setattr(questions, "SessionLocal", maker)
    with maker() as session:
        session.add_all(
            [
                Category(id=1, name="Groceries", type="needs"),
                Category(id=2, name="Eating out", type="wants"),
                Category(id=3, name="Savings Transfer", type="savings"),
            ]
        )
        session.commit()
        yield session
    engine.dispose()


def lines(op: str, args: dict) -> list[str]:
    return actions.plain(actions.preview(op, args))["lines"]


@pytest.mark.usefixtures("ledger")
def test_a_new_goal_says_what_each_value_is() -> None:
    goal = {"category_id": 3, "name": "Holiday", "target_cents": 200000}
    assert lines("goal.set", {**goal, "by": "2027-08"}) == [
        "New savings goal “Holiday”: €2.000,00 by August 2027, saved into Savings Transfer"
    ]
    assert lines("goal.set", {**goal, "start_cents": 5000}) == [
        "New savings goal “Holiday”: €2.000,00, saved into Savings Transfer, €50,00 already in the pot"
    ]


def test_an_effect_that_leaves_the_spending_alone_has_no_arrow() -> None:
    line = {"category": "Food", "when": "this month", "before_cents": 27351, "after_cents": 27351}
    assert actions.plain_effect([{**line, "planned_cents": 40000}]) == ["Food this month: €273,51 of €400,00"]
    moved = {**line, "after_cents": 30000, "planned_cents": None}
    assert actions.plain_effect([moved]) == ["Food this month: €273,51 → €300,00"]


def applied(op: str, args: dict) -> list[str]:
    kind = next(k for k in bot.CHANGES if k.name == op)
    shown = bot.card_preview(actions.preview(op, args))
    ctx = type("Ctx", (), {"card_id": None, "message_id": None})()
    return kind.apply(args, Preview.from_json(shown.as_json()), ctx).lines


def test_an_applied_card_says_what_was_done(ledger: Session) -> None:
    add = {"date": "2026-11-12", "amount_cents": -450, "description": "Market stall", "category_id": 1}
    assert lines("transaction.add", add) == [f"Add: Market stall · 12 Nov · {DASH}€4,50, in Groceries"]
    assert applied("transaction.add", add) == [f"Added: Market stall · 12 Nov · {DASH}€4,50, in Groceries"]
    added = ledger.query(Transaction).one().id
    assert applied("transaction.delete", {"id": added}) == [f"Removed: Market stall · 12 Nov · {DASH}€4,50"]


def test_a_summed_up_card_names_shops_as_the_bank_does_and_ends_in_one_sentence(ledger: Session) -> None:
    names = ["Tikkie via ABN AMRO", "TIKKIE VIA ABN AMRO", "Tikkie via Rabobank", "Cafe De Zon"]
    ledger.add_all(payment(10 + i, name) for i, name in enumerate(names))
    ledger.commit()
    batch = {
        "changes": [{"op": "transaction.update", "args": {"id": 10 + i, "category_id": 2}} for i in range(len(names))]
    }
    assert lines("batch", batch) == [
        "4 payments:",
        "• Move to Eating out: 4 payments, €18,00 (Tikkie via ABN AMRO ×2, Cafe De Zon, Tikkie via Rabobank)",
    ]
    assert applied("batch", batch) == ["4 payments are now in Eating out, €18,00 in all."]


def test_the_remember_button_is_cut_at_a_word() -> None:
    def label(name: str) -> str:
        return questions.remember_label([payment(1, name)])

    assert label("Albert Heijn 1172 ENSCHEDE") == "Remember Albert Heijn for next time"
    assert label("Stichting Buurthuis De Lange Naam") == "Remember Stichting Buurthuis De Lange… for next time"
    assert label("A" * 40) == f"Remember {'A' * 29}… for next time"


def test_a_choice_reads_without_a_number_and_claude_still_gets_it(ledger: Session) -> None:
    ledger.add(payment(291, "Tikkie via ABN AMRO"))
    ledger.commit()
    text = bot.choice_text(291)
    assert text == f"That one: Tikkie via ABN AMRO, 12 Nov, {DASH}€4,50"
    message = {"role": "user", "kind": "text", "text": text, "payload": {"choice_id": 291}}
    assert bot.history_entry(message) == {"from": "person", "text": text, "chosen_id": 291}


def test_the_starter_speaks_of_payments_to_sort(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(questions, "waiting_count", lambda: 16)
    first = bot.starters(type("Ctx", (), {"page": "/transactions"})())[0]
    assert first == {"label": "Go through the 16 to sort", "text": "Go through the 16 payments to sort"}


def test_asking_what_a_payment_is_takes_its_button_away() -> None:
    updates, said = [], []
    payload = {"status": "open", "name": "Tikkie", "options": []}

    class Ctx:
        def __init__(self) -> None:
            self.message = {"id": 3, "kind": "question", "payload": payload}

        def update(self, **values: object) -> None:
            updates.append(values)

        def say(self, *values: object) -> None:
            said.append(values)

    assert [b["label"] for b in questions.question_buttons(payload)] == ["Say what it is"]
    questions.something_else(Ctx())
    assert updates == [{"payload": {"asked_what": True}, "buttons": []}]
    assert said[0][1] == "Tell me in a few words what Tikkie is, and I will sort it."


def test_changing_the_type_of_a_category_in_use_points_to_the_plan_page(ledger: Session) -> None:
    ledger.add(payment(1, "Albert Heijn"))
    ledger.commit()

    with pytest.raises(actions.ActionError, match="Change it in Plan, under Categories"):
        actions.preview("category.update", {"id": 1, "type": "wants"})

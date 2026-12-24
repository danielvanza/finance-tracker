"""Payments Claude sorted by guessing: which count at once, which wait for an answer, and what an
answer teaches.

A guess Claude is sure of counts straight away (confirmed, still marked `ai`: "sorted automatically").
A doubtful one waits, unconfirmed, and counts nowhere. When a person says where a shop belongs, the
shop's other waiting payments follow, and remembering it makes a rule for every later one. A shop marked
"always ask" (one that sells a bit of everything) is the exception: Claude's guess for it never counts by
itself, an answer settles only that payment, and no rule is made for it.
"""

import logging
from dataclasses import dataclass, field
from decimal import Decimal

from sqlalchemy.orm import Session, selectinload

import money
from categorizer import claude_cli
from categorizer.ai import batch_categorise_with_ai
from categorizer.rules import fits, is_sign_compatible, matching_rule, squeeze
from importers.ing import written
from models import AskShop, Category, CategoryType, Rule, Setting, Transaction

logger = logging.getLogger(__name__)

PERSONAL_CATEGORY = "To personal accounts"
MIN_PATTERN = 3
MIN_ONE_WORD = 4
PATTERN_WORDS = 3
NAME_WORDS = 6
CODE_LENGTH, CODE_DIGITS = 10, 4
NOTE_CHARS = 80
_PAYMENT_SERVICES = {
    "sumup",
    "paypal",
    "mollie",
    "pay.nl",
    "zettle",
    "izettle",
    "adyen",
    "stripe",
    "buckaroo",
    "tikkie",
    "klarna",
    "hipay",
    "afterpay",
    "riverty",
}
_SERVICE_FILLER = {
    "aab",
    "ing",
    "bank",
    "inz",
    "inzake",
    "europe",
    "s.a.r.l",
    "sarl",
    "et",
    "cie",
    "s.c.a",
    "sca",
    "stichting",
    "stg",
    "derdengelden",
    "payments",
    "payment",
    "bv",
    "b.v",
    "nv",
    "n.v",
    "ab",
    "via",
    "pay",
    "sas",
    "ltd",
    "limited",
    "inc",
    "gmbh",
    "the",
    "technology",
    "international",
    "services",
    "netherlands",
    "nederland",
    "ireland",
    "abn",
    "amro",
    "asn",
    "bunq",
    "knab",
    "rabo",
    "rabobank",
    "regiobank",
    "revolut",
    "sns",
    "triodos",
}
OWN_NAMES = "own_names"
MAX_OPTIONS = 3
_SPENDING = (CategoryType.needs, CategoryType.wants, CategoryType.savings)


def _is_number(word: str) -> bool:
    return any(ch.isdigit() for ch in word) and not any(ch.isalpha() for ch in word)


def _is_code(word: str) -> bool:
    return len(word) >= CODE_LENGTH and sum(ch.isdigit() for ch in word) >= CODE_DIGITS


def shop_pattern(description: str) -> str:
    """The words of a description that name the shop or person, as text every payment of theirs contains.

    "ALBERT HEIJN 1172 ENSCHEDE NLD" gives "albert heijn": the name up to its branch number. A payment
    service's prefix ("BCK*") and a reference in front are left out. A number in front is part of the
    name: "1448 Enschede Enschede NLD" gives "1448 enschede enschede", never the town alone. A description
    without a number is a name in full, such as a person's, and is kept whole: "Mw A de Vries" must not
    shrink to "mw a de". A name too short to be safe as a rule ("XQZ 8841 Holding") is kept with what
    follows it.
    """
    whole = squeeze(description)
    text = whole
    head, star, rest = text.partition("*")
    if star:
        head, rest = head.strip(), rest.lstrip("* ")
        if rest and (len(head) <= 3 or head.strip(" _-.") in _PAYMENT_SERVICES):
            text = rest
        elif len(head) >= MIN_PATTERN:
            return head
    words: list[str] = []
    numbered = False
    for word in text.split():
        if _is_number(word) or _is_code(word):
            numbered = True
            if any(not _is_number(w) for w in words):
                break
            if _is_code(word):
                continue
        words.append(word)
    pattern = " ".join(words[: PATTERN_WORDS if numbered else NAME_WORDS])
    safe = (
        len(pattern) >= MIN_PATTERN
        and (" " in pattern or len(pattern) >= MIN_ONE_WORD)
        and any(ch.isalpha() for ch in pattern)
    )
    return pattern if safe else whole


def hides_shop(pattern: str) -> bool:
    """Whether a pattern names only a payment service, such as "aab inz tikkie", "tikkie via rabobank" or
    "paypal europe s.a.r.l. et cie s.c.a": what was bought is different every time, so one answer says nothing
    about the next.
    """
    words = [w.strip(".,*_-") for w in pattern.split()]
    service = [w for w in words if any(name in w for name in _PAYMENT_SERVICES)]
    telling = [w for w in words if w not in service and w not in _SERVICE_FILLER and len(w) >= 3]
    return bool(service) and not telling


def names_shop(pattern: str) -> bool:
    """Whether a pattern stands for one shop or person, so that it can have a rule or be always asked about."""
    return len(pattern) >= MIN_PATTERN and not hides_shop(pattern)


def typed_note(tx: Transaction) -> str:
    """What the payer typed with a payment, on one line and cut short; empty when nothing."""
    return " ".join(written(tx.note).split())[:NOTE_CHARS]


def ask_shops(db: Session) -> list[str]:
    """The shops a person said to always ask about, as patterns."""
    return [squeeze(s.pattern) for s in db.query(AskShop).order_by(AskShop.pattern).all()]


def asks(description: str, asked: list[str]) -> bool:
    """Whether a payment is at one of the shops in `asked`."""
    text = squeeze(description)
    return any(fits(pattern, text) for pattern in asked)


def can_remember(db: Session, tx: Transaction) -> bool:
    """Whether a rule could be made for this payment's shop."""
    return names_shop(shop_pattern(tx.description)) and not asks(tx.description, ask_shops(db))


def can_always_ask(db: Session, tx: Transaction) -> bool:
    """Whether to offer always asking about this payment's shop: it can be, it is not yet, and its other
    counted payments in this direction are in two or more categories.
    """
    if not can_remember(db, tx):
        return False
    pattern = shop_pattern(tx.description)
    counted = db.query(Transaction.category_id, Transaction.description).filter(
        Transaction.confirmed.is_(True),
        Transaction.category_id.is_not(None),
        Transaction.id != tx.id,
        (Transaction.amount > 0) == (tx.amount > 0),
    )
    return len({cid for cid, description in counted if fits(pattern, squeeze(description))}) > 1


def always_ask(db: Session, tx: Transaction) -> tuple[str, list[str]]:
    """Mark this payment's shop as different every time. Returns the shop's pattern and the rules that
    sorted it, which are removed: from now on its payments are asked about.
    """
    pattern = shop_pattern(tx.description)
    if not names_shop(pattern):
        raise ValueError("This payment's description does not name a shop, so there is no shop to always ask about")
    if db.get(AskShop, pattern) is None:
        db.add(AskShop(pattern=pattern))
    text = squeeze(tx.description)
    removed = []
    for rule in db.query(Rule).all():
        if fits(squeeze(rule.pattern), text):
            removed.append(rule.pattern)
            db.delete(rule)
    db.flush()
    return pattern, removed


def waiting(db: Session) -> list[Transaction]:
    """Every payment that waits for a person: not counted, not split, not a refund already."""
    rows = (
        db.query(Transaction)
        .options(selectinload(Transaction.splits))
        .filter(Transaction.confirmed == False)  # noqa: E712
        .order_by(Transaction.date.desc(), Transaction.id.desc())
        .all()
    )
    return [t for t in rows if not t.splits]


def rule_text(tx: Transaction) -> str | None:
    """The text a rule for this payment's shop would have, or None when no rule can stand for it."""
    if tx.category is None or tx.is_refund or tx.splits or not is_sign_compatible(tx.amount, tx.category):
        return None
    pattern = shop_pattern(tx.description)
    return pattern if names_shop(pattern) else None


def _rule_of(rules: list[Rule], pattern: str, tx: Transaction) -> Rule | None:
    return next((r for r in rules if squeeze(r.pattern) == pattern and is_sign_compatible(tx.amount, r.category)), None)


def shop_name(tx: Transaction) -> str:
    """The shop as the bank writes it."""
    text = " ".join(tx.description.split())
    pattern = shop_pattern(tx.description)
    at = text.lower().find(pattern)
    return text if at < 0 else text[at : at + len(pattern)]


def to_remember(db: Session, rows: list[Transaction]) -> list[Transaction]:
    """One payment per shop among these that remembering would make or change a rule for. Nothing is
    remembered by itself: this is what a person is offered after an answer.
    """
    rules = db.query(Rule).all()
    asked = ask_shops(db)
    seen: set[tuple[str, bool]] = set()
    offered = []
    for tx in rows:
        pattern = rule_text(tx)
        if pattern is None or (pattern, tx.amount > 0) in seen or asks(tx.description, asked):
            continue
        seen.add((pattern, tx.amount > 0))
        same = _rule_of(rules, pattern, tx)
        if same is None or same.category_id != tx.category_id:
            offered.append(tx)
    return offered


def remember(db: Session, tx: Transaction) -> Rule | None:
    """A person asked to remember this payment's shop: its category becomes the rule for the shop."""
    pattern = rule_text(tx)
    if pattern is None or asks(tx.description, ask_shops(db)):
        return None
    same = _rule_of(db.query(Rule).all(), pattern, tx)
    if same is not None:
        same.category_id = tx.category_id
        db.flush()
        return same
    rule = Rule(pattern=pattern, category_id=tx.category_id)
    db.add(rule)
    db.flush()
    return rule


def same_shop(db: Session, tx: Transaction) -> list[Transaction]:
    """The other waiting payments of this payment's shop in the same direction; none when its shop is hidden."""
    pattern = shop_pattern(tx.description)
    if hides_shop(pattern):
        return []
    return [
        other
        for other in waiting(db)
        if other.id != tx.id and (other.amount > 0) == (tx.amount > 0) and fits(pattern, squeeze(other.description))
    ]


def settle_like(db: Session, tx: Transaction) -> list[Transaction]:
    """The same shop's other waiting payments follow the answer just given for this one."""
    if tx.category is None or tx.is_refund or tx.splits or asks(tx.description, ask_shops(db)):
        return []
    settled = []
    for other in same_shop(db, tx):
        if not other.is_refund and is_sign_compatible(other.amount, tx.category):
            other.category_id = tx.category_id
            other.confirmed = True
            other.categorised_by = "rule"
            settled.append(other)
    return settled


def own_names(db: Session) -> list[str]:
    """The names the household entered in Setup as its own, as the bank shows them."""
    setting = db.get(Setting, OWN_NAMES)
    names = [squeeze(name) for name in (setting.value if setting else "").split(";")]
    return [name for name in names if len(name) >= MIN_PATTERN]


def sort_personal(db: Session, rows: list[Transaction]) -> int:
    """Money going out to one of the household's own names goes to the personal-accounts category: a name
    entered in Setup, wherever it appears in the description.
    """
    personal = db.query(Category).filter_by(name=PERSONAL_CATEGORY).first()
    if personal is None or personal.type not in _SPENDING:
        return 0
    entered = own_names(db)
    moved = 0
    for tx in rows:
        text = squeeze(tx.description)
        own = any(name in text for name in entered)
        if tx.amount < 0 and tx.categorised_by != "rule" and not tx.splits and own:
            tx.category = personal
            tx.category_id = personal.id
            tx.confirmed = True
            tx.categorised_by = "rule"
            tx.ai_options = []
            moved += 1
    return moved


def take_guess(tx: Transaction, guess, asked: list[str] = ()) -> None:
    """Put Claude's sorting on a payment: counted if it was sure, waiting with its options if not. At a
    shop in `asked` (always ask) it waits however sure Claude was.
    """
    sure = guess.sure and not asks(tx.description, asked)
    tx.category = guess.category
    tx.category_id = guess.category.id
    tx.ai_confidence = guess.confidence
    tx.categorised_by = "ai"
    tx.confirmed = sure
    tx.ai_options = [] if sure else [c.id for c in guess.options or [guess.category]]


def judge_backlog(db: Session, limit: int = 100) -> dict:
    """Payments nobody has judged sure-or-doubtful yet get judged like new ones, up to `limit` at a time
    so that what is done is saved as it goes: those that waited from before this was told apart, and
    those an import ran out of time for.

    Rules first, then Claude. A payment Claude could not be reached for stays as it was, for next time.
    """
    unjudged = [t for t in waiting(db) if t.ai_options is None and not t.is_refund]
    pending = unjudged[:limit]
    counts = {"by_rule": 0, "sure": 0, "doubtful": 0, "left": 0, "more": len(unjudged) - len(pending), "no_answer": []}
    if not pending:
        return counts
    for_claude = []
    for tx in pending:
        rule = matching_rule(tx.description, tx.amount, db)
        if rule is not None:
            tx.category_id, tx.confirmed, tx.categorised_by, tx.ai_options = rule.category_id, True, "rule", []
            counts["by_rule"] += 1
        else:
            for_claude.append(tx)
    db.commit()
    try:
        guessed = batch_categorise_with_ai(for_claude, db)
    except claude_cli.ClaudeCliError as e:
        logger.warning("[guesses] Claude could not judge the waiting payments: %s", e)
        guessed = {}
    still_open = []
    asked = ask_shops(db)
    for i, tx in enumerate(for_claude):
        guess = guessed.get(i)
        if guess is None:
            counts["left"] += 1
            counts["no_answer"].append(tx.id)
            continue
        db.refresh(tx)
        if tx.confirmed or tx.ai_options is not None or tx.splits:
            continue
        take_guess(tx, guess, asked)
        still_open.append(tx)
        counts["sure" if tx.confirmed else "doubtful"] += 1
    counts["by_rule"] += sort_personal(db, still_open)
    db.commit()
    return counts


@dataclass
class Group:
    """One shop's (or person's) waiting payments in one direction: what a single question is about."""

    pattern: str
    incoming: bool
    rows: list[Transaction] = field(default_factory=list)
    only: int | None = None

    @property
    def key(self) -> str:
        return f"{'in' if self.incoming else 'out'}:{self.pattern}" + (f":{self.only}" if self.only is not None else "")

    @property
    def total_cents(self) -> int:
        return money.to_cents(sum((t.amount for t in self.rows), Decimal(0)))

    @property
    def name(self) -> str:
        """The shop as the bank writes it, taken from the newest payment."""
        return shop_name(self.rows[0])


def groups(db: Session, judged_only: bool = False, tried: frozenset[int] | set[int] = frozenset()) -> list[Group]:
    """Waiting payments by shop, the largest amounts first. A payment through a service that hides the
    shop, or at a shop marked always ask, is a group of its own. With judged_only, payments Claude has not looked at yet are left out,
    except those it was asked about and gave no answer for (`tried`).
    """
    found: dict[str, Group] = {}
    asked = ask_shops(db)
    for tx in waiting(db):
        if judged_only and tx.ai_options is None and not tx.is_refund and tx.id not in tried:
            continue
        pattern = shop_pattern(tx.description)
        alone = hides_shop(pattern) or asks(tx.description, asked)
        group = Group(pattern, tx.amount > 0, only=tx.id if alone else None)
        found.setdefault(group.key, group).rows.append(tx)
    return sorted(found.values(), key=lambda g: (-abs(g.total_cents), g.key))


def option_out(category: Category, incoming: bool) -> dict:
    refund = incoming and category.type in _SPENDING
    return {
        "category_id": category.id,
        "label": f"Refund: {category.name}" if refund else category.name,
        "refund": refund,
    }


def options_for(db: Session, group: Group) -> list[dict]:
    """The likely categories for a group, most likely first: Claude's guess, what else it considered,
    and for money coming back from a shop, what was bought there.
    """
    categories = {c.id: c for c in db.query(Category).all()}
    order: list[int] = []
    votes: dict[int, int] = {}
    for tx in group.rows:
        if tx.category_id is not None:
            votes[tx.category_id] = votes.get(tx.category_id, 0) + 1
    order += sorted(votes, key=lambda cid: -votes[cid])
    for tx in group.rows:
        order += [cid for cid in (tx.ai_options or []) if isinstance(cid, int)]
    if asks(group.rows[0].description, ask_shops(db)):
        earlier = (
            db.query(Transaction)
            .filter(
                Transaction.confirmed.is_(True),
                Transaction.category_id != None,  # noqa: E711
                (Transaction.amount > 0) == group.incoming,
            )
            .all()
        )
        before: dict[int, int] = {}
        for t in earlier:
            if fits(group.pattern, squeeze(t.description)):
                before[t.category_id] = before.get(t.category_id, 0) + 1
        order += sorted(before, key=lambda cid: -before[cid])
    if group.incoming:
        bought = (
            db.query(Transaction)
            .filter(
                Transaction.amount < 0,
                Transaction.confirmed.is_(True),
                Transaction.category_id != None,  # noqa: E711
            )
            .order_by(Transaction.date.desc())
            .all()
        )
        order += [t.category_id for t in bought if fits(group.pattern, squeeze(t.description))]
    options = []
    for cid in dict.fromkeys(order):
        category = categories.get(cid)
        if category is None:
            continue
        if is_sign_compatible(group.rows[0].amount, category) or (group.incoming and category.type in _SPENDING):
            options.append(option_out(category, group.incoming))
        if len(options) == MAX_OPTIONS:
            break
    return options


def answer(db: Session, rows: list[Transaction], category: Category) -> list[Transaction]:
    """A person's answer for a group: its waiting payments get the category.

    Money coming in that is put in a spending category is a refund of it. Returns every payment sorted,
    the shop's other waiting ones included. The shop is only remembered for later when asked (`remember`).
    """
    sorted_rows = []
    for tx in rows:
        if tx.confirmed or tx.splits:
            continue
        refund = tx.amount > 0 and category.type in _SPENDING
        if not refund and not is_sign_compatible(tx.amount, category):
            continue
        tx.category = category
        tx.category_id = category.id
        tx.is_refund = refund
        tx.confirmed = True
        tx.categorised_by = "manual"
        sorted_rows.append(tx)
    db.flush()
    if sorted_rows and not sorted_rows[0].is_refund:
        sorted_rows += settle_like(db, sorted_rows[0])
        db.flush()
    return sorted_rows

# Brainstorm: Plan notes

## Starting point and direction

Daniel opens Plan at the start of each financial month and tweaks amounts. Last month had a dog surgery; he wanted to leave a note so next month he remembers what made it special, lower what was one-off, and write what could be different in the new month. Direction: Plan gets a memory. A note per category per month, one note for the whole month, last month's result and note beside every row, and the chat can read and write the notes. For the two of them, in the weekly sit-down.

## Decisions

- Notes live per category per month and per month (Q1: both).
- One free-text note, editable any time, covering both what happened and what is expected (Q2). It does not carry forward.
- The sit-down's pain points: finding out what was off last month, and having no prompt or place for what could go wrong this month (Q3).
- The place is the month note titled "What's different this month?", with last month's note and last year's same-month note above it. No generated heads-up list, no bot prompt (Q4).
- Last month shows inline on every row as spent against plan plus the note (Q5).
- The chat can read and write notes; the Month page does not show them yet (Q6).
- Layout: V-2 A with V-1 A, plus an Edit link on last month's month note (Q7). See `mockups/ui-spec.md`.

## Alternatives considered

- Month note only, or category note only: Daniel wanted both.
- Two fields (expected / what happened): more to fill in, likely skipped.
- Tagging a payment as a one-off so plans skip it: automatic but no free text; not chosen.
- A "stood out last month" list at the top: needs a rule for "far from plan"; rows with inline figures do the job.
- Heads-up list from set-asides and new fixed bills, and a Telegram prompt at month start: left for later.
- V-1 B (note icon beside the amount) and V-2 B (earlier notes folded): see ui-spec.

## Grounding

- `frontend/src/components/BudgetPlanner.tsx`: rows show "was €X · averages €Y"; groups start folded; Save plan writes changed amounts via `api.patchBudget`; "Plan for" toggles this month or next and locks while anything is changed.
- `backend/models.py` `Budget`: only `planned_amount`, and a month with no row inherits the newest earlier amount (`routers/budget.planned_for`), so notes need their own storage keyed by category and month, not a column on a budget row.
- Chat changes are `Op`s in `backend/assistant/actions.py`; chat reads come from the tables in `assistant/queries.py` (AGENTS.md, "Adding Something the Chat Can Change").
- Not checked: how spending for "last month" is best read per category (the Month page's own code is the source of truth); the exact meaning of the financial-month label for the same-month-last-year lookup.

## Wishes and open items (not agreed scope)

- Easier amount typing (carry forward except noted rows, step through changed categories) and a sticky running balance while editing.
- Notes shown on the Month page.
- A heads-up list: set-asides coming due, fixed bills new this month.
- A Telegram prompt at month start saving the reply as the month note.
- A "stood out last month" list.

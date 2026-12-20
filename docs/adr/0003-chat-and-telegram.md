# 0003. Chat and Telegram rules

Status: accepted.

Context: the household talks to the app through a chat bubble in the web app and a bot in a Telegram group, both on the shared bot kit (vendored in `vendor/`; its SPEC.md is the authority). Message kinds and payloads are recorded in the docstring of `backend/assistant/bot.py`.

## Rules

1. **A change is a card.** Everything the chat can change is an entry in `actions.OPS` that calls the app's own router code; the card's preview comes from running it in a transaction and rolling back, and Apply commits only if the outcome still matches what the person saw. A change aimed at a payment that looks just like another is refused until the person says which (`bot._check_target`). An `ActionError` names the row and field that is wrong.
2. **Undo for a week.** Applying a card keeps every row it changed (`actions._TABLES`, `AppliedChange` by card id), so `card.undo` puts it back and shows what goes back; a new table in `_TABLES` is covered without more work. Undo reverts only rows still as the action left them. `transaction.delete` of an imported bank row records its hash in `removed_bank_rows`.
3. **Lookups never change data.** `run_query` sees a private in-memory copy built per reply; `month_overview` rolls back what opening a month writes; a voice note's words never settle a card; a photo is a picture beside the prompt with no tool added.
4. **Unasked messages keep quiet hours.** What nobody asked for carries `unasked` and waits out 21:00 to 9:00 (`clock.quiet_hours`; the `quiet_hours` setting changes the hours). One unasked message nobody was shown yet is replaced by the next. A reminder the household asked for is its own message, sent once at the first allowed moment after its time, and is never stopped by `NUDGES=off`.
5. **Questions are asked a few at a time,** in the Telegram group, only once Claude has judged the payment or gave no answer; "Something else" makes the app ask what it is, as a line of the conversation. Remembering a shop is offered, never done unasked.
6. **Claude's words go through `rich`.** In the bubble through the kit's `Rich`, in Telegram through `botkit.telegram.rich`; `**bold**` and list lines never show as typed.
7. **Telegram speaks HTML.** Only bold, italics, quotes and fixed-width blocks; text from the bank, a person or Claude is escaped with `esc`; a layout Telegram refuses is sent again as plain text. Bold is for the one thing to recognise (never a whole sentence or an amount). A quote sets apart the budget effect and nothing else. A card, a question and an applied card each stay one message, edited in place. A line of "Show all" is at most `MONO_WIDTH` characters; a list over `FOLD_OVER` items folds into a quote. A file comes after the words as a document; if it cannot be sent one plain line says so and the words are never sent again.
8. **The bubble leads with the change.** A card's change lines are `--ink` at weight 500, Claude's sentence stays `--text`, the note and budget effect are `--quiet`; a stale card is a sunk well, never a coloured edge; a choice is one row (name left, date and amount right). The thread follows new steps only for a reader within 80 px of its end.
9. **Say what a tool does in its description; keep behaviour and judgement in `assistant/prompts.py`.** To let Claude read something new, add a table to `_DDL`, `_TABLES`, `SCHEMA` and `_fill`/`_fill_setup`. Keep the context bounded: history is fetched on demand.

## Consequences

The Telegram bot is its own process and reaches the app only through the chat's HTTP API. Upgrading the kit means replacing the two release files in `vendor/` and their paths in `backend/pyproject.toml` and `frontend/package.json`, reinstalling and running the tests.

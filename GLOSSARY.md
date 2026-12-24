# Glossary

The words this app uses, and the data rules behind them. British spelling for domain terms (`categorise`, `categorised_by`).

## Money and months

- **Cents.** Money is integer cents on the wire (`*_cents`); the database holds euros as `Numeric(12, 2)`, converted by `money.to_cents` and `to_decimal`.
- **Financial month.** Starts on `financial_month_start_day` (default 24), so "this month" is not the calendar month. A `MonthStart` row sets the start date of a single month (`spend_service.get_start_day` returns a `MonthStarts`, an int carrying those dates; pass it on as the start day). The current month is the pace endpoint's `current_month`; "this month" in a list is its `start_date` to `end_date`.
- **Counted on.** `Transaction.counted_on`: the bank date, or `counts_on` when a person moved the payment to another financial month. Every month total places a row by it; the fixed-bill scan, the duplicate check and bank coverage keep the bank date.
- **Confirmed.** Only confirmed rows count in any total. `CategorisedBy`: `rule`, `ai` (on a confirmed row: sorted automatically), `manual` (a person confirmed it).
- **Effective parts.** A split payment counts as its split rows; a refund part counts as negative spend on its category, not as income. Money coming in on a savings category is **taken from savings**: a refund part there, so it lowers what was saved (`aggregate.taken_from_savings`).
- **Free to spend.** The Month headline (`free.free_cents`): money in and still expected, less spent, saved, fixed bills still to come and set-asides. The average day and month end come from the backend (`pace.ordinary_day`, `free.avg_day_cents`), never the browser.
- **Plan.** A budget row per category per month; a month takes the newest earlier month's amount (`budget.planned_for`). Changing a row also changes later rows that still hold the old amount, up to the first month that holds another. The household's target split (default 50/30/20, adding up to 100) is separate.
- **Plan line.** The needs and wants plan up to each day of the month (`pace.plan_daily`): fixed bills on the day they were paid, else due, never for more than their category's plan; the rest spread evenly. Over or under pace compares with it.
- **Set-aside.** A bill that does not come monthly, spread over the months before it is due (every 3 or 6 months, yearly, or once). The payment that settles it has `set_aside_id` and counts only for the part not yet set aside (`set_asides.counted_parts`).
- **Fixed bill.** Found on every call from payments repeating on a regular day (`recurring.CADENCES`: at least 3 payments, a regular day, amounts within 25% of each other (1% for weekly and fortnightly bills, which cost the same each time); a payment is "stopped" only after 1.6 cadences); nothing is stored. A person can add one (`AddedBill`, key `added-N`), change a found one's amount or day (`BillChange`), or say "not a fixed bill" (`IgnoredBill`). A payment the bank files cannot confirm is "expected", never "late".

## Sorting

- **Rule.** A text that, when in a description, gives it a category. The longest matching text wins; a text under six characters only fits as a word of its own (`rules.fits`); a rule only fits money in the right direction.
- **Sure / doubtful guess.** Claude's sorting of a payment. Sure: confirmed at once, `categorised_by = ai`. Doubtful: unconfirmed with `ai_options`, counted nowhere, asked about (`guesses.py`). When Claude cannot be reached the row stays waiting with `ai_options` NULL and is judged after the next import or start (`guesses.judge_backlog`).
- **Answer.** A person's answer sorts the shop's other waiting payments (`guesses.settle_like`) and makes no rule by itself; remembering the shop is offered afterwards and made by `guesses.remember`.
- **Shop pattern.** `guesses.shop_pattern`: the name up to its branch number, keeping a number the name starts with. A payment service that hides the shop (Tikkie, PayPal) gets no rule (`guesses.hides_shop`).
- **Always ask.** A shop (`AskShop`) that sells a bit of everything: never counted on Claude's say-so, each payment asked about, an answer settles only that payment, no rule.
- **To personal accounts.** Money going out to a name in the `own_names` setting (`guesses.sort_personal`); it counts as spending.
- **Merchant key.** `merchantFor(description).key` in the browser: lowercase, cut at the first `*`, the first token with three or more digits, a trailing country and city, `.nl`; it stays a substring of the lowercase description because it is used as a rule pattern, and under 4 characters it never gets a rule.

## Importing

- **ING export.** The one importer (`importers/ing.py`), English or Dutch columns, semicolons or commas. A row is already in when its hash (`source|date|amount|description|notes|balance`) is, or a stored ING row has the same date, amount and name (`import_service.already_here`). A bank row removed in the chat (`removed_bank_rows`) counts as already in. The bank's note is kept whole in `Transaction.note`; `ing.written` is the part the payer typed, which is what the sorter and the chat see.
- **Catch-up.** The Import page's path after a gap: bank data at least `CATCHUP_DAYS` (7) behind `pace.today`, or status `gap` or `empty`.

## Chat

- **Card.** A change the chat proposes, in the app's own words; nothing changes without Apply. Every `actions.OPS` entry is a card kind; applied cards can be undone for a week (ADR 0003).
- **Question.** The app asking about a doubtful payment, a shop at a time, with buttons.
- **Nudge.** What the bot says unasked (recap, old data, month end); held back 21:00 to 9:00. A **reminder** is one the household asked for.
- **Bot kit.** The shared chat library vendored in `vendor/` (`botkit`; its SPEC.md is the authority).

## Principles

- Answer "what is free to spend?" before anything else; a gap in the data is a state to guide through, never an error or a guilt trip.
- Machines sort, people decide the doubtful: what Claude is sure of counts by itself; the rest is one short question, asked once.
- Written for two people with one shared sign-in: no per-person accounts or figures, and wording that does not assume who is looking.
- The routine: export the shared ING account as CSV, send it to the bot or drop it on Import, answer the few questions, look at Month. Real figures live only in the production database and are never used for design work or tests.

# Household Finance

[![CI](https://github.com/danielvanza/finance-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/danielvanza/finance-tracker/actions/workflows/ci.yml)

A private budget for a two-person household. It reads ING exports, sorts the payments with rules and Claude, and answers one question: what is free to spend until payday? Both people use it, in the web app and through a Telegram bot in a group they share.

## What it does

- **Import.** An ING export (CSV, English or Dutch column names) from the Import page or dropped into Telegram. Rows already in are skipped, whichever language the earlier file was in.
- **Sorting.** Rules first: a description containing a rule's text gets its category, and when several fit the longest text wins. A text shorter than six characters only fits as a word of its own, so "esso" does not sort "Espresso Bar". Then Claude. A guess Claude is sure of counts at once and is marked "auto". A doubtful one waits, counts nowhere, and is put to the household as a question with buttons in Telegram; it is also in the review list on Transactions. Any payment's category can be changed by clicking it on Transactions. A shop that sells a bit of everything can be marked "always ask": its payments are then never sorted by themselves, each one is asked about, and the list is on the Rules page.
- **Remembering.** When a person says where a shop belongs, that becomes a rule. The shop's other waiting payments follow at once and later ones are sorted without a question. A payment through a service that hides the shop (Tikkie, PayPal) is asked about each time and never becomes a rule.
- **Month.** The headline is "free to spend until payday": what is left in the plan, less the fixed bills still to come this month, less what this month sets aside. Underneath: the pace line, needs, wants and savings against the plan and against the household's own target split, and every category.
- **Set-asides.** A bill that does not come monthly is entered once (name, amount, due month, and how often it comes: every 3 or 6 months, every year, or once). An equal share is set aside each month until it is due. The payment that settles it is marked and comes out of what was set aside; only the part not set aside yet counts as spending.
- **Plan.** A planned amount changed in a month stays for the months after it. Earlier months keep theirs.
- **Chat.** The same assistant in a panel in the app and in Telegram, on the shared bot kit (vendored in `vendor/`; finance's side in `docs/bot.md`). It answers from the app's own figures and proposes changes as cards; nothing changes without Apply. A picker chooses what answers each conversation (Claude Code, the Claude API, Codex or the OpenAI API), and one that cannot answer says why instead of handing over to another.
- **Telegram.** Text, voice notes (English), photos of a receipt or a banking screen, and ING files. It also writes first: when the bank data is over a week old, a recap on Sunday evening, and how the month ended on the first day of the next. Never between 21:00 and 9:00, and whatever is owed at one moment arrives as one message.

Money moved from the shared account to one of the household's own names is sorted into "To personal accounts" and counts as spending. The names are entered once in Setup, as the bank shows them.

## Architecture

```
frontend/              React 19 + TypeScript + Vite
  src/pages/           Month, Transactions, Trends, Setup, Import
  src/components/      shared parts: review card, set-asides, target split, recurring payments, reports
  src/chat/            the chat panel around bot-kit's bubble, and finance's own message kinds
  e2e/                 Playwright specs: the real app, bot and browser

backend/               FastAPI + SQLAlchemy + SQLite
  routers/             imports, transactions, budget, set_asides, rules, dashboard, categories, recurring, goals, settings (the chat is bot-kit's router)
  importers/ing.py     the ING parser (English and Dutch)
  categorizer/         rules, Claude (sure or doubtful), and the sandboxed Claude login
  guesses.py           which guesses count, the questions about the rest, and what an answer teaches
  set_asides.py        the sums behind set-asides
  nudges.py            what the bot says unasked
  voice.py             voice notes to text, on this machine
  assistant/           the chat on bot-kit: its tools, what it can change, its questions and message kinds
  telegram_bot.py      the Telegram bot, a process of its own
```

**Database:** SQLite at `backend/data/finance.db` (override with `DATABASE_URL`). Alembic migrations in `backend/alembic/` run on startup. A database from before Alembic must be registered once with `cd backend && .venv/bin/alembic stamp afe0635828ba`; the next start brings it up to date.

## Quick start

```bash
./dev.sh          # installs what is missing, then runs backend (8000) and frontend (5173)
./dev.sh setup    # only install
```

Open http://localhost:5173. Or by hand:

```bash
cd backend && python3 -m venv .venv && source .venv/bin/activate && pip install -e ".[dev]" && uvicorn main:app --reload
cd frontend && npm install && npm run dev
```

Needs Python 3.11+ and Node 20+.

## Claude

Sorting uses Claude in one of two ways (the chat's runners are in its picker; see the environment below):

- **The machine's Claude login** (`CLAUDE_CLI_HOME` set): `claude -p` in bot-kit's bubblewrap sandbox with no tools at all, no settings and an empty `/home` (`categorizer/claude_cli.py`). The chat's default runner is the same login, with only the app's tools. The chat's web lookup (`assistant/web.py`) is a separate short run on the same login with only WebSearch and WebFetch, in its own private folder `<CLAUDE_CLI_HOME>-web`, made on first use. Needs `bwrap` and the `claude` CLI, and a `CLAUDE_CLI_HOME` outside any folder that holds a repository or agent instructions.
- **An API key** (`ANTHROPIC_API_KEY`): for sorting imports, and the chat's Claude API runner when picked.

With neither, rules still sort and everything else waits in the review list.

## Environment

| Variable | Default | What it is |
|---|---|---|
| `DATABASE_URL` | `sqlite:///./data/finance.db` | Where the database is. |
| `ANTHROPIC_API_KEY` | none | Claude for sorting imports, when the login below is not used. |
| `CLAUDE_CLI_HOME` | none | Private folder for the sandboxed Claude login: the chat's Claude Code runner, and sorting. The chat's web lookup uses `<CLAUDE_CLI_HOME>-web` beside it. |
| `CODEX_CLI_HOME` | none | Private folder for the sandboxed Codex login: the chat's Codex runner. |
| `OPENAI_API_KEY` | none | The chat's OpenAI API runner. |
| `BOT_DB_PATH` | `bot.db` beside the database | The chat's own store (bot-kit). |
| `CHAT_MODEL` | `sonnet` | The Claude Code model a new conversation starts on; the picker changes it. |
| `SORT_MODEL` | `sonnet` | The model that sorts imported rows, on the Claude login. |
| `CHAT_TIME_LIMIT_SECONDS` | `540` | How long one reply may take. |
| `AI_TIME_BUDGET_SECONDS` | `60` | How long sorting one import may take; the rest waits for next time. |
| `VOICE_MODEL` | `small.en` | The speech model for voice notes. Fetched once, on the first voice note. |
| `FINANCE_TIMEZONE` | `Europe/Amsterdam` | The household's time, for dates and for when the bot may write. |
| `NUDGES` | `on` | `off` stops the bot writing what nobody asked for (the recap, old bank data, month end, questions at the morning catch-up). Reminders the household asked for are still sent. |
| `TELEGRAM_BOT_TOKEN` | none | From BotFather. |
| `TELEGRAM_ALLOWED_USER_IDS` | none | The two numeric Telegram accounts, comma-separated. |
| `TELEGRAM_GROUP_ID` | none | The numeric id of the household's group. |
| `FINANCE_API_URL` | `http://127.0.0.1:18600/api` | Where the bot finds the app. |

## Deployment

The app has no sign-in of its own, so it runs on loopback behind something that signs people in. Here that is the life dashboard, which serves it at `/finances`. Which person is signed in comes from the `X-Finances-User` header that proxy sets (it never passes on one a browser sent); the first-run tour is remembered per person by it, and without it everyone counts as one person.

- `deploy/deploy.sh` builds this checkout's HEAD into `~/apps/household-finance/releases/<sha>` and switches the `household-finance` systemd user unit to it, rolling back if `/api/health` does not answer.
- `deploy/household-finance.service` runs `backend/serve.py` (API under `/api`, built UI at `/`) on `127.0.0.1:18600`. The database lives outside the releases, at `~/.local/share/household-finance/finance.db`.
- `deploy/household-finance-telegram.service` runs the bot. It reads `~/.config/household-finance/telegram.env` (mode 600).

### Setting up the Telegram group

1. In BotFather, turn the bot's group privacy **off** (`/setprivacy`, Disable). Otherwise Telegram hands a bot in a group only commands.
2. Make a group with the two of you and add the bot.
3. Put both numeric account ids in `TELEGRAM_ALLOWED_USER_IDS`, comma-separated, and restart the bot. With no `TELEGRAM_GROUP_ID` it answers nobody.
4. Write anything in the group. The bot's log (`journalctl --user -u household-finance-telegram`) then names the group's id. Put it in `TELEGRAM_GROUP_ID` and restart.

From then on the bot works in that group only. Any other account or group gets silence, and a private message from one of you gets one line pointing to the group.

## Testing

```bash
cd backend && pytest                                   # unit tests, in-memory SQLite
cd frontend && npx vitest run                          # component tests
cd frontend && npm run build && npx playwright test e2e/bubble-real.spec.ts e2e/chat-layout.spec.ts   # end to end: real app and browser
```

The end-to-end specs start their own app on throwaway databases (under `~/.cache/hf-bot-kit-e2e`). `bubble-real` uses the machine's Claude login on synthetic data, with bot-kit's scripted model where a fixed sequence is the point; `chat-layout` uses only the scripted model. The specs that drive Telegram run the real Telegram front against a fake Telegram.

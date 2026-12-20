# 0001. Safety rules

Status: accepted.

Context: the app holds a household's bank data, has no sign-in of its own, and talks to Telegram and to Claude. These rules are the ones a `safety:` comment in the code names; each comment points here by number, and each rule below is named by at least one comment.

## Rules

1. **No sign-in here.** The service listens on loopback only and is reached through the life dashboard's sign-in at `/finances`. Never bind it to another interface. (`backend/serve.py`, `deploy/household-finance.service`)
2. **The bot answers the household only.** It answers the accounts in `TELEGRAM_ALLOWED_USER_IDS`, in the group `TELEGRAM_GROUP_ID` alone; without a group id it answers nobody. Any other account or group gets silence. (`backend/telegram_bot.py`, `deploy/household-finance-telegram.service`)
3. **The bot token never reaches a log.** httpx's request log carries it, so it is silenced at start. (`backend/telegram_bot.py`)
4. **Escape before Telegram HTML.** Text from the bank, a person or Claude goes through `esc`; Claude's own words go through `rich`. (`backend/telegram_bot.py`)
5. **A spreadsheet must show text, not run it.** Text that starts with `=`, `+`, `-` or `@` (in the browser's CSV also a tab or carriage return) gets a leading apostrophe in every CSV the app writes. (`backend/exports.py`, `frontend/src/components/reports/csv.ts`)
6. **The chat reads no data or secrets.** `search_code` and `read_code` see app code files only, never data, settings or links out of the repository. (`backend/assistant/source.py`)
7. **The web lookup is only the web.** It is a separate sandboxed Claude run whose only tools are WebSearch and WebFetch, in its own private home `<CLAUDE_CLI_HOME>-web`; its first event must show exactly that and any other tool kills the run. It is sent a public question only. (`backend/assistant/web.py`)
8. **Claude runs sandboxed.** Sorting and the chat's default runner use botkit's bubblewrap sandbox with no settings and an empty `/home`; `CLAUDE_CLI_HOME` stays outside any folder holding `.git`, `CLAUDE.md`, `AGENTS.md`, `.claude` or `.codex`, and the login token is linked, never copied. (`backend/categorizer/claude_cli.py`)
9. **No scripted model in production.** `FINANCE_SCRIPT_RUNNER` (botkit's "Test script" runner) exists for the E2E suite and is never set in production. (`backend/categorizer/claude_cli.py`)
10. **A person is only who the proxy says.** `X-Finances-User` names the signed-in person (the first-run tour is remembered per person by it) and is trusted because the life dashboard's proxy sets it and never passes on one a browser sent; without it everyone counts as one person. It must never decide what someone may see or change. (`backend/routers/tour.py`)

## Consequences

- A change that adds a way in (a port, a route that answers without the dashboard, a group the bot answers in) or a way out (a log line, a tool for Claude) needs a new rule here and a `safety:` comment at the code.
- Real bank data lives only in the production database. Tests, fixtures and design work use synthetic figures.

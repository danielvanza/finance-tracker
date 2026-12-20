# Household Finance

[![CI](https://github.com/danielvanza/finance-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/danielvanza/finance-tracker/actions/workflows/ci.yml)

A private budget for two people. It reads ING exports, sorts the payments with rules and Claude, and answers one question: what is free to spend until payday? It runs as a web app (served at `/finances` behind the life dashboard's sign-in) and as a Telegram bot in the household's group.

## Run it

```bash
./dev.sh          # installs dependencies on first run; backend :8000, frontend :5173
make check        # lint, format, types, backend and frontend tests: must pass before a merge
```

Settings are in `.env.example`; copy it to `.env`. The Telegram bot is a separate process (`cd backend && python telegram_bot.py`); its group setup is in `deploy/household-finance-telegram.service`.

## Where things are

- `backend/` FastAPI + SQLAlchemy + SQLite; `assistant/` is the chat on the shared bot kit, `telegram_bot.py` the bot.
- `frontend/` React 19 + TypeScript + Vite; `e2e/` Playwright specs.
- `deploy/` systemd units and `deploy.sh`; `contracts/` the API contract fixtures the tests read.
- [AGENTS.md](AGENTS.md) how to work here, [GLOSSARY.md](GLOSSARY.md) the domain words, `docs/adr/` the rules that matter.

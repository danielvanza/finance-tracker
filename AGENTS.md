# AGENTS.md

How to run, change and ship Household Finance (FastAPI + SQLAlchemy + SQLite, React 19 + Vite, a Telegram bot). Run it: [README](README.md). Domain words and data rules: [GLOSSARY](GLOSSARY.md). Safety, interface and chat rules: `docs/adr/`. Settings: `.env.example`.

## Work
- Work in a worktree of `~/code/household-finance` (origin `danielvanza/finance-tracker`): `git worktree add ../hf-<name> -b <name> origin/main`; remove it when merged. `make check` before shipping (documentation-only changes need no run).
- The live service (127.0.0.1:18600, `~/.local/share/household-finance/finance.db`, the two systemd units) holds the household's real bank data: never start, stop, restart or query it, and never use real credentials. Develop on `./dev.sh` (ports 8000 and 5173, own database under `backend/data/`).
- Behaviour changes only when asked; a bug found while cleaning is reported, not fixed.
- Migrations: new files in `backend/alembic/versions/`, never edit an applied one; startup runs `alembic upgrade head`.
- Chat E2E: `cd frontend && npm run build && npx playwright test e2e/bubble-real.spec.ts e2e/chat-layout.spec.ts`.

## Hook and lint
- Once per clone: `git config core.hooksPath .githooks`. The pre-commit hook lints the staged files (ruff; oxfmt, oxlint, eslint; tsgo for the TypeScript project that owns a staged file) and refuses a new work-marker comment. `make check` runs the full `tsc -b` and is the authority. Never `--no-verify`.
- Make lint pass by changing the code. Never `noqa`, `type: ignore`, `eslint-disable`, `oxlint-disable`, `@ts-ignore`; never turn a rule off.
- `backend/ruff-baseline.toml` and `frontend/oxlint-baseline.json` excuse files that predate strict lint. Never add to them; delete an entry when you fix its last hit. Renaming a baselined file moves its entry with it.

## Comments
Only these: (1) a doc comment on a public name: what it does for a caller (inputs, result, errors), never why, history or what it replaced; (2) a usage header at the top of a script; (3) in a config file, each key's meaning, values and default; (4) one `safety:` line naming the rule number in `docs/adr/0001-safety-rules.md`; (5) one line for a fact outside this code, ending with its source. Never narrate the code or a change, defend a choice, leave TODO or FIXME, or keep commented-out code.

## Reuse these
- Calls to the backend: `frontend/src/api.ts` only; the chat uses bot-kit's client. Query keys are `[resource, ...params]`.
- Dates: `clock.today()` and `clock.now()`, never `date.today()`; the current month is the pace endpoint's `current_month`.
- Totals: read rows through `aggregate` and `spend_service` (`counted_on`, `set_asides.counted_parts`); only confirmed rows count.
- Something the chat can change: an `Op` in `actions.OPS` calling the router function; a new table it touches goes in `actions._TABLES`.
- Colour, radius and shadow: tokens in `styles/base.css`. Design context is ADR 0002 and GLOSSARY "Principles"; never create DESIGN.md or PRODUCT.md. New API endpoint: schema, router, `main.py`, `api.ts`, `types.ts`.
- Money is integer cents on the wire (`money.to_cents`). Domain words in British spelling.
- Upgrading the bot kit: replace the two files in `vendor/` and their paths in `backend/pyproject.toml` and `frontend/package.json`.

## Ship
"ship" from Daniel authorizes merging the agreed work, pushing, and deploying with no further question: after the merge, run `deploy/deploy.sh` from a checkout whose HEAD is origin/main (it releases that checkout's HEAD, switches the service and rolls back if unhealthy); `~/code/household-finance` often sits on another branch with work in it, so use the worktree you merged from. Then remove the worktree. A conflict, failed check or failed deploy stops delivery: fix it if small, otherwise report what shipped.

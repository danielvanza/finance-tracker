# Progress: Plan notes

Branch: `feature/plan-notes` (not pushed). Checks: `make check` passes (423 backend tests, lint, build, 262 vitest).

E2E (throwaway app, real backend + built frontend + Chromium, clock held at 2026-11-15; `E2E_PORT_BASE=19800` because 18800 was taken on this machine):
`cd frontend && npm run build && E2E_PORT_BASE=19800 E2E_ARTIFACTS=<dir> npx playwright test e2e/plan-notes` — 37 passed.
Screenshots: `evidence/` (phone, desktop 1280, wide panel 900, night). Files: `e2e/plan-notes/kit.ts` and `e2e/plan-notes-{notes,month,rows,save,chat,real}.spec.ts`.

| ID | State | Evidence |
|---|---|---|
| R-001 | verified | notes spec: save/trim/reload, amount change leaves note, month with no amount, no copy into December, clear, 404/422 refusals; DB rows read back |
| R-002 | verified | month spec: no well when empty, order dates/note/balance, well + heading + box, Edit only on last month, reload, last-month edit leaves this month, side by side on desktop |
| R-003 | verified | rows spec: spent, red vs amber, "was", savings say "Saved", three columns on desktop, no figure when planning ahead or last month not imported (note still shows) |
| R-004 | verified | rows spec: no field for a row with no notes, 44px link, focused field on tap |
| R-005 | verified | rows spec: groups open by overrun or note, quiet one folded, hand open/close, stays open while editing |
| R-006 | verified | save spec: note-only enables Save, "1 note" / "1 change, 2 notes", month toggle locked, Undo, failed save keeps typed notes, notes optional |
| R-007 | verified | chat spec (scripted model): card, preview, Apply, Undo card, month note, clear, refusal, lookup returns notes / none; real spec (real Claude): answers from notes, says none, makes the card |

## Notes
- Interpretation: last month's category notes are read-only text on Plan (as in the mockup); this month's are editable. Last month's month note has the Edit link. Chat can write any month.
- Savings rows say "Saved €X last month" and never show an overrun (the Needs-you rule counts needs and wants only).
- Rows and the earlier-notes well switch to the desktop layout at 720px viewport width. Beside Categories (1100px to about 1500px) the Budget panel is only about 470px, so the columns are tight there; the 880px panel of the mockup occurs below 1100px and on very wide screens (screenshots `plan-notes-rows-wide-panel.png`).
- Existing `just-works-controlled` spec fails at R-012 on a checkbox label ("Remember this shop for next time") that does not exist anywhere in `src`; that is not touched by this feature.
- Touched existing tests only to keep them passing: `test_migrations.py` table list, `test_contract_seams.py` prefix list, `BudgetPlanner.test.tsx` mock, `contracts/api-contracts.json`.

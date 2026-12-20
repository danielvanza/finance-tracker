# 0002. Interface rules

Status: accepted.

Context: a household uses the app on a phone first, in day and night themes, and two people read it. Tokens and tests cannot enforce the rules below, so a change that ignores one looks right and is wrong.

## Rules

1. **Status colours mean status.** Green (`--ok-ink` for text) is under plan or done, amber is watch or over pace, red is over plan or an error. Never use them for decoration or to tell categories apart. The pace line is green under pace and amber over it, the colour of its pill.
2. **Small text and labels are `--quiet`.** `--muted` is for graphic marks, the plan line and disabled controls only. A summary that opens something reads in `--text` or `--accent`.
3. **Series colours belong to Trends.** `--series-*` are not status colours; Month's meters stay `--fill`.
4. **Use the Forest names.** `styles/base.css` keeps the clay names (`--shu`, `--raise`, `--press`, `--gold`, `--moss`) as aliases with Forest's values; new code uses the Forest names.
5. **One family.** Geist, tabular figures, sentence case; no uppercase or tracked labels, cream, italic serif, neon, glass, KPI tile rows or donuts.
6. **Cards are never nested.** Inside a fold the groups are sections split by a hairline. A fold that print needs stays in the DOM and is hidden by `.is-open`, never `<details>` or conditional rendering; folding hides and never unmounts, so drafts survive.
7. **Position-based grids change together.** Phone tables and the Setup grid place cells by number (`transactions.css`, `setup.css`, `import.css`, `SETUP_SECTIONS` in `pages/setup/sections.ts`): adding, removing or moving a cell changes the grid in the same edit. A 44 px target on a phone row comes from a negative block margin, so never grow the row with padding. A new card table zeroes the shared `.table td` hairline itself.
8. **Can't tell yet.** Every figure that projects or compares says "Can't tell yet" instead of a guess: with bank status `gap` or `empty`, with fewer than two finished months for a pace, with nothing to compare. A payment the bank files cannot confirm is "expected", never "late"; "Stopped?" keeps its question mark. Comparisons use finished months only.
9. **Counts and dates.** Queue counts come from the queue's own query, never the filtered list. A date the person enters is the device's own day, never UTC.
10. **Press feels pressed.** Anything pressable sinks at `--press-in` and springs back (`press.ts` holds at least 120 ms); reduced motion turns it off. Targets are at least `--tap` (44 px; `1rem` is 15 px here) and inputs are 16 px on a coarse pointer so iOS does not zoom.
11. **Sheets are modal.** `#root` is inert, `html` overflow hidden, Tab wraps, and all of it is restored before focus returns to the opener. A page's transient line is a persistent `role=status` region above the chat button; a panel that appears below the fold scrolls to 1 rem from the top and its heading takes focus.
12. **Fixed bars clear the chat button.** Anything fixed or sticky at the bottom ends at `--chat-fab-bottom` and one chat button short of the right edge; from 721 to 1023 px it also sits above the tab bar.
13. **Order is frozen while a row is open.** Never re-sort categories under an open editor; a month change dims the last month (`aria-busy`) under a stable month bar and never swaps the page for a skeleton.
14. **Print is one A4 page.** `@page report` is named so other pages keep the browser's print setup; tokens switch to `Canvas` and `CanvasText` on `html:root[data-theme]:has(.report)`; shadows and shell chrome go off. Report tables use `@container` rules, never viewport queries; figures are whole euros except the whole-month block.
15. **Words.** British spelling, neutral about which of the two people is reading, "more than planned" for spent over plan. Name what a person does, not the tool ("They count once a category is picked"). Error text is the server's sentence alone, never "Server error 422:". Overruns are red only at €20 and a tenth of the plan (`figures.isMarked`), three rows at most; smaller ones share one amber line.
16. **Both themes, two widths.** Check every visual change in day and night at 390 px and on a desktop. Phones cannot zoom (Daniel's choice).
17. **The first-run tour's words are approved.** `components/tour/steps.ts` holds them: changing a word needs Daniel. A step points at the elements marked `data-tour="<at>"` that are on screen (several elements of one key make one box; a step with none on screen is passed over); adding a step means a mark on the real element and a line in `steps.ts`. The tour is modal like a sheet (rule 11, Escape skips) and Plan's last section replays it.

## Consequences

A change to a shared stylesheet (`base.css`, `controls.css`, `tables.css`, `index.css`) or `ErrorBanner.tsx` ripples to every page and is checked on all of them. Where a rule is checkable, a test or the linter holds it; the rest is review.

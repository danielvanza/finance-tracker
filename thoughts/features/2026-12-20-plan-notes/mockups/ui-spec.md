# UI spec: Plan notes

View: open `plan-notes.html` in a browser, or see `v1.png` (rows), `v2.png` (month note), `desk.png` (desktop), `night.png` (night). Built from the real Forest tokens in `frontend/src/styles/base.css`; figures and text are synthetic.

## Decisions

- **V-1: stacked row (A).** Approved.
- **V-2: earlier notes above, the question below (A).** Approved, with an Edit link on last month's month note.

## Locked (exact)

- The month note sits between the plan's dates line and the balance block.
- Month note order: a sunk well holding last month's note (with an Edit link) and, when it exists, the same month last year's; then the heading "What's different this month?"; then a multi-line box. On desktop the two earlier notes sit side by side in the well. With no earlier notes the well is absent and nothing says "no notes".
- Row, phone: name and a small line "Spent €X last month" (plus "€Y more than planned" in amber or red, by the existing Needs-you rule) on the left; the amount field on the right; under them last month's note as a line with a note icon and the month's name; under that this month's note field at full width, placeholder "Note for <month>".
- A row with neither note shows only an "Add a note" link (plus icon, accent colour, 44px tap) in place of the field.
- Row, desktop: three columns: name and spent line, notes (last month's note over this month's field), amount.
- Colour only says status or tappable: red or amber for the overrun text, accent for links and icons. Note text uses `--ink`/`--text`, small labels `--quiet`.
- Both themes use the same layout.

## Adapts to the real app

- Sample figures, category names and note text.
- The "was €40" fragment keeps working as it does today next to the spent figure.
- Group fold lines, the sticky save bar and its count follow the existing components; the bar's count must include notes (shown as "2 changes, 1 note" in `desk.png`).
- Date wording ("24 Oct to 23 Nov") comes from the pace endpoint.

## Rejected

- **V-1 B (note icon beside the amount):** narrows the name column to about 145px and hides existing notes behind a tap.
- **V-2 B (question first, earlier notes folded):** shorter, but the memory is easy to never open.

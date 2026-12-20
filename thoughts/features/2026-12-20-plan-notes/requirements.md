# Requirements: Plan notes

Layout requirements follow `mockups/ui-spec.md` and the mockups in `mockups/`. Layout, order and states are exact; sample text and figures are not.

### R-001 — Category note per month
Each category can have a free-text note for each financial month. It can be edited for any month shown on Plan, including last month. It never copies itself into a later month.

**Acceptance:** A note written for Pets in November is there after a reload. Clearing it removes it. Changing a plan amount never changes a note. A note works for a month with no amount of its own. December's Pets shows no November note as its own.

### R-002 — Month note
Above the balance there is a note titled "What's different this month?". Last month's month note and the same month last year's show above it when they exist. Last month's can be edited; last year's is read-only.

**Acceptance:** Saved text survives a reload. Earlier notes show only when they exist; with none, there is no well and no "nothing here" line. Editing last month's note does not change this month's. Layout per `mockups/v2.png` (A) and `mockups/desk.png`: the note sits between the plan's dates and the balance; earlier notes in a sunk well, then the heading, then the box; on desktop the two earlier notes sit side by side.

### R-003 — Last month on every row
Each category row shows what was spent last month and, when over plan, how much more than planned. Last month's note shows under the row.

**Acceptance:** Spending counts only confirmed rows, as on the Month page. When last month is not fully imported, or you plan ahead while last month is still running, no spent figure shows and last month's note still does. An overrun is red when it is at least €20 and a tenth of the plan, otherwise amber (the existing Needs-you rule). Layout per `mockups/v1.png` (A) and `mockups/desk.png`: name and spent line left, amount right, last month's note and then this month's note field below; on desktop the notes share a column between the name and the amount.

### R-004 — Note field or "Add a note"
A row with any note, last month's or this month's, shows this month's note field. A row with neither shows only an "Add a note" link that reveals the field.

**Acceptance:** Rows with no notes add no field height. Tapping "Add a note" shows a focused field. The tap area is at least 44px.

### R-005 — Rows that need a look open themselves
A group opens on its own when any category in it was over plan last month or has a note (last month's or this month's). Groups with nothing noteworthy stay folded.

**Acceptance:** Opening and closing a group by hand still works. A group opened by hand stays open while editing.

### R-006 — Notes are saved with the plan
Editing a note counts as a change. Save plan stores it and Undo discards it. Notes are optional and nothing blocks saving without them.

**Acceptance:** Changing only a note enables Save plan. If saving fails, the error shows and the typed notes stay in their fields. The month toggle stays locked while anything is unsaved, as it is for amounts today. The sticky bar's count includes notes (for example "2 changes, 1 note").

### R-007 — Chat reads and writes notes
The chat can set or clear a category note or the month note for a month, through a card with preview, Apply once and Undo like other chat changes. It can also answer questions such as "what was special about September?" from the notes.

**Acceptance:** Asking the chat to note "dog surgery" on Pets for November produces a card. Applying it makes the note appear on Plan, and Undo removes it. Asking about a month with notes returns them; asking about a month without notes says there are none.

## Deferred (not in this feature)

- Easier amount typing and a sticky running balance while editing.
- Notes on the Month page.
- A generated heads-up list; a Telegram prompt at month start.
- A "stood out last month" list; tagging a payment as a one-off; separate "expected" and "what happened" fields.

## Retired

None.

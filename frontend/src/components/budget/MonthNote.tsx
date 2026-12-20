import { Pencil } from 'lucide-react'
import { MAX_NOTE } from './plan'

interface Props {
  lastLabel: string
  lastText: string
  editingLast: boolean
  lastValue: string
  onEditLast: () => void
  onChangeLast: (text: string) => void
  yearLabel: string
  yearText: string
  value: string
  onChange: (text: string) => void
}

/**
 * The month's own note under the plan's dates: last month's and last year's same-month note in a well above
 * (only when they exist), then "What's different this month?" and its box. Last month's can be edited.
 */
export default function MonthNote(p: Props) {
  return (
    <div className="bud-month-note">
      {(p.lastText || p.yearText) && (
        <div className="bud-well">
          {p.lastText && (
            <Earlier
              label={p.lastLabel}
              text={p.lastText}
              action={
                <button type="button" className="bud-edit" onClick={p.onEditLast}>
                  <Pencil size={14} aria-hidden="true" />
                  Edit
                  <span className="sr-only"> {p.lastLabel} note</span>
                </button>
              }
              editor={
                p.editingLast && (
                  <textarea
                    className="field bud-note-field"
                    rows={1}
                    maxLength={MAX_NOTE}
                    aria-label={`${p.lastLabel} note`}
                    value={p.lastValue}
                    onChange={(e) => p.onChangeLast(e.target.value)}
                  />
                )
              }
            />
          )}
          {p.yearText && <Earlier label={p.yearLabel} text={p.yearText} />}
        </div>
      )}
      <h3 className="bud-ask" id="month-note-label">
        What&rsquo;s different this month?
      </h3>
      <textarea
        className="field bud-note-field bud-note-box"
        rows={3}
        maxLength={MAX_NOTE}
        aria-labelledby="month-note-label"
        placeholder="Dentist in week 3, gifts for Sinterklaas…"
        value={p.value}
        onChange={(e) => p.onChange(e.target.value)}
      />
    </div>
  )
}

interface EarlierProps {
  label: string
  text: string
  action?: React.ReactNode
  editor?: React.ReactNode
}

/** One earlier note in the well: its month, its text (a box while it is edited) and an Edit link when it has one. */
function Earlier({ label, text, action, editor }: EarlierProps) {
  return (
    <section>
      <div className="bud-well-head">
        <span>{label}</span>
        {!editor && action}
      </div>
      {editor || <p>{text}</p>}
    </section>
  )
}

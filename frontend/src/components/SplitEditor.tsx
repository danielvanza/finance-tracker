import { useId } from 'react'
import { Check, Plus, X } from 'lucide-react'
import type { Category } from '../types'
import { AMOUNT_HELP, centsToInputString, formatCents, parseToCents } from '../money'
import CategorySelect from './CategorySelect'
import { splitRowsTotalCents, type SplitRow } from './splitRows'

interface Props {
  /** signed parent amount in cents */
  totalAmount: number
  categories: Category[]
  rows: SplitRow[]
  onChange: (rows: SplitRow[]) => void
  /** Display-only flags parallel to rows; marks parts that net against their category */
  seededRefunds?: boolean[]
}

const unreadable = (row: SplitRow) => row.amount.trim() !== '' && parseToCents(row.amount) === null

export default function SplitEditor({ totalAmount, categories, rows, onChange, seededRefunds }: Props) {
  const remaining = Math.abs(totalAmount) - splitRowsTotalCents(rows)
  const balanced = remaining === 0
  const id = useId()

  const update = (idx: number, patch: Partial<SplitRow>) =>
    onChange(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)))

  const assignRemaining = () => {
    if (remaining <= 0 || rows.length === 0) return
    const idx = rows.length - 1
    const next = (parseToCents(rows[idx].amount) ?? 0) + remaining
    update(idx, { amount: centsToInputString(next) })
  }

  return (
    <div>
      {rows.map((row, idx) => (
        <div key={idx} className="split-row">
          <span id={`${id}${idx}`} className="sr-only">
            Split part {idx + 1} category
          </span>
          <CategorySelect
            labelledBy={`${id}${idx}`}
            categories={categories}
            value={row.category_id}
            onChange={(category_id) => update(idx, { category_id })}
            compact
          />
          <div className="split-amount">
            <span aria-hidden="true">€</span>
            <input
              inputMode="decimal"
              className="field field-num"
              value={row.amount}
              onChange={(e) => update(idx, { amount: e.target.value })}
              placeholder="0,00"
              aria-label={`Split part ${idx + 1} amount`}
              aria-invalid={unreadable(row) || undefined}
              aria-describedby={unreadable(row) ? `${id}help` : undefined}
            />
          </div>
          <button
            type="button"
            className="btn btn-sm btn-danger split-remove"
            onClick={() => onChange(rows.filter((_, i) => i !== idx))}
            disabled={rows.length <= 2}
            aria-label={`Remove split part ${idx + 1}`}
          >
            <X size={15} aria-hidden="true" />
          </button>
          {seededRefunds?.[idx] && (
            <span className="tx-tag split-refund" title="This part nets against its category (refund)">
              refund
            </span>
          )}
        </div>
      ))}
      {rows.some((row) => unreadable(row)) && (
        <p id={`${id}help`} className="split-help">
          {AMOUNT_HELP}
        </p>
      )}

      <div className="split-foot">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onChange([...rows, { category_id: null, amount: '' }])}
        >
          <Plus size={14} aria-hidden="true" />
          Add part
        </button>
        <button
          type="button"
          className={`btn btn-sm num split-balance${balanced ? ' is-balanced' : remaining < 0 ? ' is-over' : ''}`}
          onClick={assignRemaining}
          disabled={balanced}
          title={balanced ? undefined : 'Assign the remaining amount to the last part'}
        >
          {balanced && <Check size={14} aria-hidden="true" />}
          {balanced ? 'Balanced' : `Remaining: ${formatCents(remaining)}`}
        </button>
      </div>
    </div>
  )
}

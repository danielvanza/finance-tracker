import { useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { AnsweredTransaction, Category, Transaction } from '../types'
import { api } from '../api'
import { formatCents, parseToCents, centsToInputString } from '../money'
import CategorySelect from './CategorySelect'
import Sheet from './Sheet'
import { describeApiError } from './apiError'
import SplitEditor from './SplitEditor'
import { splitRowsValid, type SplitRow } from './splitRows'

interface Props {
  transaction: Transaction
  categories: Category[]
  onClose: () => void
  /** Hears the payment as it was saved. */
  onSaved: (answered: AnsweredTransaction) => void
}

export default function SplitModal({ transaction: tx, categories, onClose, onSaved }: Props) {
  const isPositive = tx.amount_cents > 0
  const filteredCategories = isPositive
    ? tx.is_refund
      ? categories.filter((c) => ['needs', 'wants', 'savings'].includes(c.type))
      : categories.filter((c) => c.type === 'income' || c.type === 'exclude')
    : categories.filter((c) => c.type !== 'income')

  const [rows, setRows] = useState<SplitRow[]>(() =>
    tx.splits.length > 0
      ? tx.splits.map((s) => ({ category_id: s.category_id, amount: centsToInputString(Math.abs(s.amount_cents)) }))
      : [
          { category_id: null, amount: '' },
          { category_id: null, amount: '' },
        ],
  )
  const [opened] = useState(rows)
  const [unsplitCategory, setUnsplitCategory] = useState<number | null>(tx.category_id)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const firstPart = useRef<HTMLElement>(null)

  const changed = rows !== opened || unsplitCategory !== tx.category_id

  const sign = isPositive ? 1 : -1
  const valid = splitRowsValid(rows, tx.amount_cents)

  const send = async (body: Parameters<typeof api.patchTransaction>[1]) => {
    setError('')
    setSaving(true)
    try {
      onSaved(await api.patchTransaction(tx.id, { ...body, confirmed: true }))
      onClose()
    } catch (e) {
      setError(describeApiError(e))
      setSaving(false)
    }
  }

  const save = () =>
    send({
      splits: rows.map((r) => ({ category_id: r.category_id!, amount_cents: parseToCents(r.amount)! * sign })),
    })

  const undoSplit = () => {
    if (unsplitCategory == null) setError('Pick one category for the whole payment')
    else send({ splits: [], category_id: unsplitCategory })
  }

  return (
    <Sheet labelledBy="split-title" onClose={onClose} changed={changed} initialFocus={firstPart}>
      <div className="tx-sheet-head">
        <h2 id="split-title">{tx.splits.length > 0 ? 'Edit split' : 'Split payment'}</h2>
        <button type="button" className="tx-close" onClick={onClose} aria-label="Close">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <p className="tx-sheet-sub">
        <span className="tx-sheet-desc">{tx.description}</span>
        <span className={`num strong-amount${isPositive ? ' is-in' : ''}`}>
          {tx.amount_cents < 0 ? '-' : '+'}
          {formatCents(Math.abs(tx.amount_cents))}
        </span>
        {tx.is_refund && <span className="tx-tag">refund</span>}
      </p>

      <div
        ref={(el) => {
          firstPart.current = el?.querySelector('button') ?? null
        }}
      >
        <SplitEditor
          totalAmount={tx.amount_cents}
          categories={filteredCategories}
          rows={rows}
          onChange={setRows}
          seededRefunds={tx.splits.map((s) => s.is_refund)}
        />
      </div>

      {error && (
        <p role="alert" className="tx-error">
          {error}
        </p>
      )}

      <div className="sheet-actions">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary tx-sheet-main" onClick={save} disabled={!valid || saving}>
          Save split
        </button>
      </div>

      {tx.splits.length > 0 && (
        <div className="split-unsplit">
          <span className="lab" id="split-undo">
            Or undo the split
          </span>
          <div className="split-unsplit-row">
            <CategorySelect
              categories={filteredCategories}
              value={unsplitCategory}
              onChange={setUnsplitCategory}
              labelledBy="split-undo"
              compact
            />
            <button type="button" className="btn" onClick={undoSplit} disabled={saving}>
              Undo split
            </button>
          </div>
        </div>
      )}
    </Sheet>
  )
}

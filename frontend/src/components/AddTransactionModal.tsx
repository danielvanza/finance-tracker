import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Category, Transaction } from '../types'
import { api } from '../api'
import CategorySelect from './CategorySelect'
import Sheet from './Sheet'
import { describeApiError } from './apiError'
import { AMOUNT_HELP, formatCents, parseToCents } from '../money'

type Kind = 'expense' | 'income' | 'refund' | 'transfer'

const KIND_LABELS: Record<Kind, string> = {
  expense: 'Expense',
  income: 'Income',
  refund: 'Refund',
  transfer: 'Transfer',
}

interface Form {
  date: string
  description: string
  amount: string
  kind: Kind
  transferOut: boolean
  categoryId: number | null
}

type Field = 'description' | 'amount' | 'category'

interface Props {
  categories: Category[]
  onClose: () => void
  /** Called with each payment that was added. */
  onSaved: (added: Transaction) => void
}

function deviceToday() {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const emptyForm = (): Form => ({
  date: deviceToday(),
  description: '',
  amount: '',
  kind: 'expense',
  transferOut: true,
  categoryId: null,
})

function allowed(categories: Category[], kind: Kind) {
  if (kind === 'income') return categories.filter((c) => c.type === 'income')
  if (kind === 'transfer') return categories.filter((c) => c.type === 'exclude')
  return categories.filter((c) => ['needs', 'wants', 'savings'].includes(c.type))
}

function missing(form: Form): { field: Field; text: string } | null {
  if (!form.description.trim()) return { field: 'description', text: 'Say what it was for.' }
  const cents = parseToCents(form.amount)
  if (cents === null) return { field: 'amount', text: AMOUNT_HELP }
  if (cents <= 0) return { field: 'amount', text: 'Enter an amount above zero.' }
  if (form.categoryId === null) return { field: 'category', text: 'Pick a category.' }
  return null
}

function signedCents({ amount, kind, transferOut }: Form) {
  const out = kind === 'expense' || (kind === 'transfer' && transferOut)
  return (parseToCents(amount) ?? 0) * (out ? -1 : 1)
}

const ERROR_ID = 'add-tx-error'
const ErrorLine = ({ children }: { children: ReactNode }) => (
  <p role="alert" id={ERROR_ID} className="tx-error add-error">
    {children}
  </p>
)

/** The sheet that adds one payment by hand, or several after each other. */
export default function AddTransactionModal({ categories, onClose, onSaved }: Props) {
  const [form, setForm] = useState(emptyForm)
  const [kept, setKept] = useState(form)
  const [error, setError] = useState<{ field?: Field; text: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const descriptionField = useRef<HTMLInputElement>(null)
  const amountField = useRef<HTMLInputElement>(null)
  const categoryRow = useRef<HTMLDivElement>(null)

  const change = (patch: Partial<Form>) => setForm({ ...form, ...patch })

  const changeKind = (kind: Kind) => {
    const fits = allowed(categories, kind)
    const only = fits.length === 1 ? fits[0].id : null
    change({ kind, categoryId: fits.some((c) => c.id === form.categoryId) ? form.categoryId : only })
  }

  const focusOn = (field: Field) => {
    if (field === 'description') descriptionField.current?.focus()
    if (field === 'amount') amountField.current?.focus()
    if (field === 'category') categoryRow.current?.querySelector('button')?.focus()
  }

  const handleSave = async (another = false) => {
    const problem = missing(form)
    setError(problem)
    if (problem) return focusOn(problem.field)
    if (form.categoryId === null) return
    setSaving(true)
    try {
      const added = await api.createTransaction({
        date: form.date,
        description: form.description.trim(),
        amount_cents: signedCents(form),
        category_id: form.categoryId,
        is_refund: form.kind === 'refund',
      })
      onSaved(added)
      if (!another) return onClose()
      const next = { ...form, amount: '', description: '' }
      setForm(next)
      setKept(next)
      descriptionField.current?.focus()
    } catch (e) {
      setError({ text: describeApiError(e) })
    }
    setSaving(false)
  }

  const cents = parseToCents(form.amount)
  const about = (field: Field) =>
    error?.field === field ? { 'aria-invalid': true, 'aria-describedby': ERROR_ID } : undefined
  const errorAt = (field: Field) => error?.field === field && <ErrorLine>{error.text}</ErrorLine>

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey || e.altKey || saving || (e.target as HTMLElement).closest('.cs-panel')) return
    const inField = (e.target as HTMLElement).tagName === 'INPUT'
    if (!inField && !(e.ctrlKey || e.metaKey)) return
    e.preventDefault()
    handleSave()
  }

  return (
    <Sheet labelledBy="add-tx-title" onClose={onClose} changed={form !== kept} initialFocus={descriptionField}>
      <div className="tx-sheet-head">
        <h2 id="add-tx-title">Add payment</h2>
        <button type="button" className="tx-close" onClick={onClose} aria-label="Close">
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="tx-form" onKeyDown={onKeyDown}>
        <div className="tx-form-two">
          <div className="form-row">
            <label className="lab" htmlFor="add-tx-date">
              Date
            </label>
            <input
              id="add-tx-date"
              className="field"
              type="date"
              value={form.date}
              onChange={(e) => change({ date: e.target.value })}
            />
          </div>
          <div className="form-row">
            <label className="lab" htmlFor="add-tx-amount">
              Amount (€)
            </label>
            <input
              ref={amountField}
              id="add-tx-amount"
              className="field field-num"
              inputMode="decimal"
              placeholder="0,00"
              value={form.amount}
              onChange={(e) => change({ amount: e.target.value })}
              {...about('amount')}
            />
          </div>
          {errorAt('amount')}
        </div>

        <div className="form-row">
          <label className="lab" htmlFor="add-tx-description">
            Description
          </label>
          <input
            ref={descriptionField}
            id="add-tx-description"
            className="field"
            value={form.description}
            onChange={(e) => change({ description: e.target.value })}
            placeholder="e.g. Cash groceries"
            {...about('description')}
          />
          {errorAt('description')}
        </div>

        <fieldset className="form-row" aria-labelledby="add-tx-type">
          <span className="lab" id="add-tx-type">
            Type
          </span>
          <div className="seg seg-fill">
            {(Object.keys(KIND_LABELS) as Kind[]).map((k) => (
              <button key={k} type="button" aria-pressed={form.kind === k} onClick={() => changeKind(k)}>
                {KIND_LABELS[k]}
              </button>
            ))}
          </div>
        </fieldset>
        {form.kind === 'transfer' && (
          <fieldset className="form-row" aria-labelledby="add-tx-direction">
            <span className="lab" id="add-tx-direction">
              Direction
            </span>
            <div className="seg seg-fill">
              {[true, false].map((out) => (
                <button
                  key={String(out)}
                  type="button"
                  aria-pressed={form.transferOut === out}
                  onClick={() => change({ transferOut: out })}
                >
                  {out ? 'Money out (−)' : 'Money in (+)'}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <div className="form-row" ref={categoryRow}>
          <span className="lab" id="add-tx-category">
            Category
          </span>
          <CategorySelect
            categories={allowed(categories, form.kind)}
            value={form.categoryId}
            onChange={(categoryId) => change({ categoryId })}
            labelledBy="add-tx-category"
          />
          {errorAt('category')}
        </div>
      </div>

      {error && !error.field && <ErrorLine>{error.text}</ErrorLine>}

      <p className="tx-hint tx-keys">
        Press <kbd className="kbd">Enter</kbd> to add
      </p>

      <div className="sheet-actions">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn" onClick={() => handleSave(true)} disabled={saving}>
          Save and add another
        </button>
        <button type="button" className="btn btn-primary tx-sheet-main" onClick={() => handleSave()} disabled={saving}>
          {saving ? 'Saving…' : cents && cents > 0 ? `Add ${formatCents(cents)}` : 'Add payment'}
        </button>
      </div>
    </Sheet>
  )
}

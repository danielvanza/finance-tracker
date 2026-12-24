import { useRef, useState } from 'react'
import { X } from 'lucide-react'
import { describeApiError } from '../apiError'
import Sheet from '../Sheet'
import { AMOUNT_HELP, centsToInputString, formatEuros, parseToCents } from '../../money'
import { describeGoal } from './describe'
import type { Goal, GoalInput, SavingsCategory } from './types'

const MAX_NAME = 24
const MAX_CENTS = 99_999_999

interface Props {
  /** The goal being edited; leave out to add one. */
  goal?: Goal
  /** Savings categories that no other goal has taken. */
  categories: SavingsCategory[]
  /** YYYY-MM: a new or changed month cannot be before it. */
  currentMonth: string
  /** Resolves to a sentence when the goal could not be saved after all, else to "". */
  onSave: (input: GoalInput) => Promise<string>
  onRemove?: () => Promise<string>
  onClose: () => void
}

export default function GoalSheet({ goal, categories, currentMonth, onSave, onRemove, onClose }: Props) {
  const was = {
    name: goal?.name ?? '',
    categoryId: goal?.category_id ?? categories[0]?.id ?? 0,
    target: goal ? centsToInputString(goal.target_cents) : '',
    by: goal?.by ?? '',
    start: goal ? centsToInputString(goal.start_cents) : '',
  }
  const [name, setName] = useState(was.name)
  const [categoryId, setCategoryId] = useState(was.categoryId)
  const [target, setTarget] = useState(was.target)
  const [by, setBy] = useState(was.by)
  const [start, setStart] = useState(was.start)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const first = useRef<HTMLInputElement>(null)

  const run = async (action: () => Promise<string>) => {
    setBusy(true)
    setError('')
    try {
      const refused = await action()
      if (!refused) return
      setError(refused)
    } catch (e) {
      setError(describeApiError(e))
    }
    setBusy(false)
  }

  const save = () => {
    const targetCents = parseToCents(target)
    const startCents = start.trim() === '' ? 0 : parseToCents(start)
    if (!name.trim()) return setError('Give the goal a name.')
    if (!categoryId) return setError('Pick the savings category it is saved into.')
    if (targetCents === null || startCents === null) return setError(AMOUNT_HELP)
    if (targetCents <= 0) return setError('Enter a target above zero.')
    if (startCents < 0) return setError('Enter what is already saved, or leave it empty.')
    if (Math.max(targetCents, startCents) > MAX_CENTS) return setError(`${formatEuros(MAX_CENTS)} is the most.`)
    if (by && !/^\d{4}-(0[1-9]|1[0-2])$/.test(by)) return setError('Enter the month as 2027-07, or leave it empty.')
    if (by && by !== was.by && by < currentMonth) return setError('Pick this month or a later one.')
    run(() =>
      onSave({
        name: name.trim(),
        category_id: categoryId,
        target_cents: targetCents,
        start_cents: startCents,
        by: by || null,
        ...(goal && goal.category_id === categoryId ? { started: goal.started } : {}),
      }),
    )
  }

  const summary = goal && describeGoal(goal)
  const title = goal ? goal.name : 'New goal'
  const changed =
    name !== was.name || categoryId !== was.categoryId || target !== was.target || by !== was.by || start !== was.start

  return (
    <Sheet
      label={goal ? 'Edit goal' : 'New goal'}
      onClose={onClose}
      changed={changed}
      initialFocus={goal ? undefined : first}
    >
      <div className="tx-sheet-head">
        <h2>{title}</h2>
        <button type="button" className="tx-close" onClick={onClose} aria-label="Close">
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {summary && (
        <p className="goal-summary">
          <span>{summary.says}</span>
          <span>{summary.facts}</span>
        </p>
      )}

      <form
        className="tx-form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
        noValidate
      >
        <div className="form-row">
          <label className="lab" htmlFor="goal-name">
            Name
          </label>
          <input
            ref={first}
            id="goal-name"
            className="field"
            value={name}
            maxLength={MAX_NAME}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="form-row">
          <div className="goal-labline">
            <label className="lab" htmlFor="goal-category">
              Saved into
            </label>
            <span className="goal-hint" id="goal-category-hint">
              one goal each
            </span>
          </div>
          <select
            id="goal-category"
            aria-describedby="goal-category-hint"
            className="field"
            value={categoryId}
            onChange={(e) => setCategoryId(Number(e.target.value))}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="tx-form-two">
          <div className="form-row">
            <label className="lab" htmlFor="goal-target">
              Target (€)
            </label>
            <input
              id="goal-target"
              className="field field-num"
              inputMode="decimal"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          </div>
          <div className="form-row">
            <label className="lab" htmlFor="goal-by">
              By (optional)
            </label>
            <input
              id="goal-by"
              className="field"
              type="month"
              min={currentMonth}
              placeholder="2027-07"
              value={by}
              onChange={(e) => setBy(e.target.value)}
            />
          </div>
        </div>
        <div className="form-row">
          <div className="goal-labline">
            <label className="lab" htmlFor="goal-start">
              Already saved (€)
            </label>
            <span className="goal-hint" id="goal-start-hint">
              at the start
            </span>
          </div>
          <input
            id="goal-start"
            aria-describedby="goal-start-hint"
            className="field field-num"
            inputMode="decimal"
            value={start}
            placeholder="0"
            onChange={(e) => setStart(e.target.value)}
          />
        </div>
      </form>

      {error && (
        <p role="alert" className="tx-error">
          {error}
        </p>
      )}

      <div className="sheet-actions">
        {onRemove && (
          <button type="button" className="btn btn-danger goal-remove" disabled={busy} onClick={() => run(onRemove)}>
            Remove
          </button>
        )}
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </Sheet>
  )
}

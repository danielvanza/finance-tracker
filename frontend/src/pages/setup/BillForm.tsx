import { useState } from 'react'
import { api } from '../../api'
import { AMOUNT_HELP, centsToInputString, parseToCents } from '../../money'
import type { SetAside } from '../../types'
import { useRun } from './useRun'

const EVERY = [
  { months: '3', label: 'Every 3 months' },
  { months: '6', label: 'Every 6 months' },
  { months: '12', label: 'Every year' },
  { months: '', label: 'Once' },
]

interface Typed {
  name: string
  amount: string
  due: string
  every: string
}

const typedOf = (bill?: SetAside): Typed =>
  bill
    ? {
        name: bill.name,
        amount: centsToInputString(bill.amount_cents),
        due: bill.due_month,
        every: String(bill.every_months ?? ''),
      }
    : { name: '', amount: '', due: '', every: '12' }

function wrongWith({ name, amount, due }: Typed) {
  if (!name.trim()) return 'Give the bill a name.'
  if (!amount.trim()) return 'Enter the amount of the bill.'
  if ((parseToCents(amount) ?? 0) <= 0) return AMOUNT_HELP
  if (!/^\d{4}-\d{2}$/u.test(due)) return 'Pick the month the bill is due.'
  return ''
}

function save(typed: Typed, bill?: SetAside) {
  const body = {
    name: typed.name.trim(),
    amount_cents: parseToCents(typed.amount) ?? 0,
    due_month: typed.due,
    every_months: typed.every ? Number(typed.every) : null,
  }
  if (!bill) return api.createSetAside(body)
  const { due_month: due, ...rest } = body
  return api.patchSetAside(bill.id, due === bill.due_month ? rest : body)
}

interface FieldsProps {
  id: string
  typed: Typed
  onType: (change: Partial<Typed>) => void
}

function WhatFields({ id, typed, onType }: FieldsProps) {
  return (
    <>
      <div className="form-row">
        <label className="lab" htmlFor={`${id}-name`}>
          Name
        </label>
        <input
          id={`${id}-name`}
          className="field"
          maxLength={60}
          value={typed.name}
          onChange={(e) => onType({ name: e.target.value })}
          placeholder="e.g. Car insurance"
        />
      </div>
      <div className="form-row">
        <label className="lab" htmlFor={`${id}-amount`}>
          Amount of the bill (€)
        </label>
        <input
          id={`${id}-amount`}
          className="field field-num"
          inputMode="decimal"
          value={typed.amount}
          onChange={(e) => onType({ amount: e.target.value })}
          onFocus={(e) => e.target.select()}
          placeholder={centsToInputString(60000)}
        />
      </div>
    </>
  )
}

function WhenFields({ id, typed, onType }: FieldsProps) {
  const known = EVERY.some((o) => o.months === typed.every)
  const options = known ? EVERY : [...EVERY, { months: typed.every, label: `Every ${typed.every} months` }]
  return (
    <>
      <div className="form-row">
        <label className="lab" htmlFor={`${id}-due`}>
          Month it is next due
        </label>
        <input
          id={`${id}-due`}
          className="field"
          type="month"
          value={typed.due}
          onChange={(e) => onType({ due: e.target.value })}
        />
      </div>
      <div className="form-row">
        <label className="lab" htmlFor={`${id}-every`}>
          How often it comes
        </label>
        <select
          id={`${id}-every`}
          className="field"
          value={typed.every}
          onChange={(e) => onType({ every: e.target.value })}
        >
          {options.map((o) => (
            <option key={o.label} value={o.months}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    </>
  )
}

interface Props {
  /** The set-aside to change; without it the form adds one. */
  bill?: SetAside
  /** Reads the set-asides again; the form stays until that is done. */
  onSaved: () => Promise<void>
  onClose: () => void
}

/** The form for a set-aside. */
export default function BillForm({ bill, onSaved, onClose }: Props) {
  const [typed, setTyped] = useState(() => typedOf(bill))
  const { busy, error, setError, run } = useRun()
  const id = bill ? `set-aside-${bill.id}` : 'set-aside'
  const onType = (change: Partial<Typed>) => {
    setTyped((t) => ({ ...t, ...change }))
    setError('')
  }
  const label = bill ? 'Save' : 'Add set-aside'

  const submit = async () => {
    const wrong = wrongWith(typed)
    if (wrong) setError(wrong)
    else if (
      await run(async () => {
        await save(typed, bill)
        await onSaved()
      })
    )
      onClose()
  }

  return (
    <div className={`well setup-form${bill ? ' setup-pay' : ''}`}>
      <WhatFields id={id} typed={typed} onType={onType} />
      <WhenFields id={id} typed={typed} onType={onType} />
      {error && (
        <p role="alert" className="setup-error setup-form-error">
          {error}
        </p>
      )}
      <div className="setup-form-actions">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void submit()}>
          {busy ? (bill ? 'Saving…' : 'Adding…') : label}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  )
}

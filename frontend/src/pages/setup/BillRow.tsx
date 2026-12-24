import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { api } from '../../api'
import { dayLabel } from '../../dates'
import { formatCents } from '../../money'
import type { SetAside } from '../../types'
import BillForm from './BillForm'
import PayBill from './PayBill'
import { aboutBill } from './billWords'
import { useRun } from './useRun'

function About({ bill }: { bill: SetAside }) {
  const paid = bill.payment
  return (
    <span className="setup-adj-text">
      <strong>{bill.name}</strong>
      <small className="num">
        {aboutBill(bill)}
        {paid && (
          <span>
            Paid {dayLabel(paid.date)} with {paid.description}, {formatCents(Math.abs(paid.amount_cents))}
            {paid.counted_cents > 0 &&
              ` · ${formatCents(paid.counted_cents)} of it was not set aside yet and counts as spending`}
          </span>
        )}
      </small>
    </span>
  )
}

type Form = 'pay' | 'edit' | null

interface ActionProps {
  bill: SetAside
  open: Form
  busy: boolean
  onOpen: (form: Form) => void
  onChange: (work: () => Promise<unknown>) => void
}

function Actions({ bill, open, busy, onOpen, onChange }: ActionProps) {
  const { payment } = bill
  const toggle = (form: Form) => onOpen(open === form ? null : form)
  const pay = () => (payment ? onChange(() => api.unpaySetAside(bill.id, payment.transaction_id)) : toggle('pay'))
  const remove = () => {
    if (window.confirm(`Delete the set-aside "${bill.name}"?`)) onChange(() => api.deleteSetAside(bill.id))
  }
  return (
    <>
      <button
        type="button"
        className="btn btn-sm"
        disabled={busy}
        aria-expanded={payment ? undefined : open === 'pay'}
        onClick={pay}
      >
        {payment ? 'Not this payment' : 'Mark as paid'}
      </button>
      <button
        type="button"
        className="btn btn-sm setup-edit"
        aria-expanded={open === 'edit'}
        aria-label={`Edit ${bill.name}`}
        onClick={() => toggle('edit')}
      >
        Edit
      </button>
      <button
        type="button"
        className="btn btn-sm btn-danger setup-icon"
        disabled={busy}
        aria-label={`Delete ${bill.name}`}
        onClick={remove}
      >
        <Trash2 size={15} aria-hidden="true" />
      </button>
    </>
  )
}

/** One set-aside with what can be done to it; what goes wrong is said under its own row. */
export default function BillRow({ bill, onChanged }: { bill: SetAside; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState<Form>(null)
  const { busy, error, run } = useRun()
  const close = () => setOpen(null)
  const change = async (work: () => Promise<unknown>) => {
    const worked = await run(async () => {
      await work()
      await onChanged()
    })
    if (worked) close()
  }

  return (
    <div className="setup-adj" data-set-aside={bill.name}>
      <About bill={bill} />
      <Actions bill={bill} open={open} busy={busy} onOpen={setOpen} onChange={(work) => void change(work)} />
      {error && (
        <p role="alert" className="setup-error setup-pay">
          {error}
        </p>
      )}
      {open === 'pay' && (
        <PayBill
          bill={bill}
          busy={busy}
          onPay={(id) => void change(() => api.paySetAside(bill.id, id))}
          onClose={close}
        />
      )}
      {open === 'edit' && <BillForm bill={bill} onSaved={onChanged} onClose={close} />}
    </div>
  )
}

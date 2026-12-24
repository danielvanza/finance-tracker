import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../api'
import { dayLabel } from '../../dates'
import { formatCents } from '../../money'
import type { SetAside, Transaction } from '../../types'
import { payChoices } from './billWords'

function Choices({ label, payments }: { label: string; payments: Transaction[] }) {
  if (payments.length === 0) return null
  return (
    <optgroup label={label}>
      {payments.map((t) => (
        <option key={t.id} value={t.id}>
          {dayLabel(t.date)} · {t.description} · {formatCents(Math.abs(t.amount_cents))}
        </option>
      ))}
    </optgroup>
  )
}

interface Props {
  bill: SetAside
  busy: boolean
  onPay: (transactionId: number) => void
  onClose: () => void
}

/** Says which payment settled a bill, the ones of about its amount first. */
export default function PayBill({ bill, busy, onPay, onClose }: Props) {
  const [payment, setPayment] = useState('')
  const all = useQuery({ queryKey: ['transactions', 'all'], queryFn: () => api.getTransactions() })
  const { near, others } = payChoices(all.data ?? [], bill.amount_cents)
  return (
    <div className="well setup-form setup-pay">
      <div className="form-row">
        <label className="lab" htmlFor={`pay-${bill.id}`}>
          Which payment was this bill?
        </label>
        <select id={`pay-${bill.id}`} className="field" value={payment} onChange={(e) => setPayment(e.target.value)}>
          <option value="">{all.isLoading ? 'Loading payments…' : 'Choose a payment'}</option>
          <Choices label="About the same amount" payments={near} />
          <Choices label="Other payments" payments={others} />
        </select>
      </div>
      <div className="setup-form-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!payment || busy}
          onClick={() => onPay(Number(payment))}
        >
          Paid from this set-aside
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  )
}

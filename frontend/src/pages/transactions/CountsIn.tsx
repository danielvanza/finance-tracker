import { dayLabel } from '../../dates'
import type { Transaction } from '../../types'
import ChipMenu from './ChipMenu'

const monthName = (label: string, month: 'long' | 'short' = 'long') => {
  const [y, m] = label.split('-').map(Number)
  return new Date(y, m - 1, 15).toLocaleDateString('en-GB', { month })
}

const shiftMonth = (label: string, by: number) => {
  const [y, m] = label.split('-').map(Number)
  const d = new Date(y, m - 1 + by, 15)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** The bank date, which opens a choice of the month the payment counts in: its own, the one before or after. */
export default function CountsIn({
  tx,
  onCountsIn,
}: {
  tx: Transaction
  onCountsIn: (tx: Transaction, month: string | null) => void
}) {
  const own = tx.bank_month
  const date = <time dateTime={tx.date}>{dayLabel(tx.date)}</time>
  if (!own) return date
  const counted = tx.counts_in ?? own
  const options = [-1, 0, 1].map((by) => {
    const label = shiftMonth(own, by)
    return { value: label, label: `Counts in ${monthName(label)}${by === 0 ? ' (its date)' : ''}` }
  })
  if (!options.some((o) => o.value === counted))
    options.push({ value: counted, label: `Counts in ${monthName(counted)}` })
  return (
    <ChipMenu
      className="tx-month"
      label={`Month ${tx.description} counts in`}
      title="Choose the month this payment counts in"
      options={options}
      value={counted}
      neutral={own}
      onChange={(month) => month !== counted && onCountsIn(tx, month === own ? null : month)}
      trigger={
        <>
          {date}
          {tx.counts_in && <span className="tx-tag">counts in {monthName(tx.counts_in, 'short')}</span>}
        </>
      }
    />
  )
}

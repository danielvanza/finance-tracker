import { dayLabel } from '../../dates'
import type { ReviewTransaction } from '../../types'
import { Amount } from '../overview/Amount'

/** The payment a question is about: its name, its amount, what the payer typed, its date and where it came from. */
export default function ReviewPayment({ tx }: { tx: ReviewTransaction }) {
  const comesIn = tx.amount_cents > 0
  return (
    <div className="rev-pay">
      <p className="rev-desc">{tx.description}</p>
      <p className={`rev-amount${comesIn ? ' is-in' : ''}`}>
        <span aria-hidden="true">{comesIn ? '+' : '−'}</span>
        <Amount cents={tx.amount_cents} />
      </p>
      {tx.note && <p className="rev-note">“{tx.note}”</p>}
      <p className="rev-meta">
        <span className="num">{dayLabel(tx.date)}</span>
        <span>{tx.source === 'manual' ? 'Added by hand' : 'ING'}</span>
      </p>
    </div>
  )
}

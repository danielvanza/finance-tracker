import { dayLabel } from '../../dates'
import { formatCents } from '../../money'
import type { Transaction } from '../../types'

/** A payment as a row in Find: its name, what is under it, and its amount. */
export const paymentHit = (t: Transaction) => ({
  id: `tx-${t.id}`,
  label: t.description,
  sub: [
    dayLabel(t.date),
    t.source.toUpperCase(),
    t.splits.length > 0 ? 'Split' : (t.category_name ?? 'Uncategorised'),
  ].join(' · '),
  amount: formatCents(t.amount_cents),
})

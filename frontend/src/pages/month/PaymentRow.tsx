import CategorySelect from '../../components/CategorySelect'
import { dayLabel } from '../../dates'
import { formatCents } from '../../money'
import type { Category, Transaction } from '../../types'

/** A payment inside an opened category, with a picker to move it; a split payment has no single category to change. */
export default function PaymentRow({
  tx,
  categories,
  onMove,
}: {
  tx: Transaction
  categories: Category[]
  onMove: (categoryId: number) => Promise<void>
}) {
  return (
    <div className="cat-tx">
      <time dateTime={tx.date}>{dayLabel(tx.date)}</time>
      <span>{tx.description}</span>
      <span className="num">
        {tx.amount_cents < 0 ? '-' : '+'}
        {formatCents(Math.abs(tx.amount_cents))}
      </span>
      {tx.splits.length > 0 ? (
        <small>Split payment</small>
      ) : (
        <CategorySelect
          categories={categories.filter((c) => c.type !== 'income')}
          value={tx.category_id}
          onChange={(id) => void onMove(id)}
          compact
        />
      )}
    </div>
  )
}

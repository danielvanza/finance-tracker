import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api'
import type { BudgetRow, Category } from '../../types'
import { paymentsLink } from '../overview/figures'
import PartFailed from '../overview/PartFailed'
import PaymentRow from './PaymentRow'
import PlanField from './PlanField'
import { useMove } from './useMove'

interface DetailProps {
  row: BudgetRow
  month: string
  isCurrent: boolean
  categories: Category[]
}

function Payments({ row, month, isCurrent, categories, onMoved }: DetailProps & { onMoved: () => Promise<unknown> }) {
  const list = useRef<HTMLElement>(null)
  const move = useMove(categories, onMoved)
  const payments = useQuery({
    queryKey: ['transactions', { category_id: row.category_id, month }],
    queryFn: () => api.getTransactions({ category_id: String(row.category_id), month, confirmed: 'true' }),
  })
  const txs = payments.data

  return (
    <section ref={list} tabIndex={-1} aria-label={`Payments, ${row.category_name}`}>
      {payments.isPending && <span className="skeleton cat-skel" />}
      {payments.isError && !txs && (
        <PartFailed
          text="These payments didn't load."
          busy={payments.isFetching}
          onRetry={() => void payments.refetch()}
        />
      )}
      {txs?.length === 0 && <p className="muted">No sorted payments in this month.</p>}
      {txs?.map((tx) => (
        <PaymentRow
          key={tx.id}
          tx={tx}
          categories={categories}
          onMove={async (id) => {
            if (await move(tx, id)) list.current?.focus({ preventScroll: true })
          }}
        />
      ))}
      {!!txs?.length && (
        <Link className="cat-all" to={paymentsLink(row.category_id, month, isCurrent)}>
          All payments
        </Link>
      )}
    </section>
  )
}

/** An opened category: its plan to change, and the payments in it, each of which can move to another category. */
export default function CategoryDetail(props: DetailProps) {
  const { row, month } = props
  const qc = useQueryClient()
  const refresh = () =>
    Promise.all([['budget', month], ['pace'], ['transactions']].map((queryKey) => qc.invalidateQueries({ queryKey })))
  return (
    <div className="well cat-detail">
      <PlanField row={row} onSaved={refresh} />
      <Payments {...props} onMoved={refresh} />
    </div>
  )
}

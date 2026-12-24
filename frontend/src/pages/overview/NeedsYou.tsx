import { Link } from 'react-router-dom'
import { AlertCircle, Check, ChevronRight, CircleHelp, Upload } from 'lucide-react'
import { dayLabel } from '../../dates'
import { formatEuros } from '../../money'
import type { BudgetRow, Pace } from '../../types'
import { daysBetween, isMarked, overCategories, paymentsLink, staleSince } from './figures'
import PartFailed from './PartFailed'
import { plural } from '../../plural'

/** What needs one of the two of you: payments to sort, categories over plan, bank data gone stale. */
export default function NeedsYou({
  pace,
  rows,
  failed,
}: {
  pace: Pace
  /** Undefined until the plan is there; what is over plan is not known then. */
  rows: BudgetRow[] | undefined
  /** The plan did not load. */
  failed?: { busy: boolean; onRetry: () => void }
}) {
  const isCurrent = pace.month === pace.current_month
  const overAll = pace.status === 'ok' ? overCategories(rows ?? []) : []
  const over = overAll.filter((o) => isMarked(o)).slice(0, 3)
  const little = overAll.filter((o) => !isMarked(o))
  const stale = staleSince(pace)

  const items = []
  if (pace.to_review > 0) {
    items.push(
      <li key="review">
        <Link to="/transactions?review=1" className="ov-row">
          <span className="ov-icon is-watch">
            <CircleHelp size={18} aria-hidden="true" />
          </span>
          <span className="ov-row-text">
            {plural(pace.to_review, 'payment')} to sort
            <small>{pace.to_review === 1 ? 'It counts' : 'They count'} once a category is picked.</small>
          </span>
          <ChevronRight className="ov-chev" size={18} aria-hidden="true" />
        </Link>
      </li>,
    )
  }
  for (const { row, over: by } of over) {
    items.push(
      <li key={`over-${row.category_id}`}>
        <Link to={paymentsLink(row.category_id, pace.month, isCurrent)} className="ov-row">
          <span className="ov-icon is-over">
            <AlertCircle size={18} aria-hidden="true" />
          </span>
          <span className="ov-row-text">
            {row.category_name} is {formatEuros(by)} over
            <small>
              {formatEuros(row.actual_amount_cents ?? 0)} of {formatEuros(row.planned_amount_cents)}
            </small>
          </span>
          <ChevronRight className="ov-chev" size={18} aria-hidden="true" />
        </Link>
      </li>,
    )
  }
  if (little.length > 0) {
    const one = little.length === 1 ? little[0] : null
    const inside = (
      <>
        <span className="ov-icon is-watch">
          <AlertCircle size={18} aria-hidden="true" />
        </span>
        <span className="ov-row-text">
          {one
            ? `${one.row.category_name} is ${formatEuros(one.over)} over`
            : `${little.length} categories a little over`}
          <small>
            {one
              ? `${formatEuros(one.row.actual_amount_cents ?? 0)} of ${formatEuros(one.row.planned_amount_cents)}`
              : little.map((o) => `${o.row.category_name} ${formatEuros(o.over)}`).join(' · ')}
          </small>
        </span>
      </>
    )
    items.push(
      <li key="little">
        {one ? (
          <Link to={paymentsLink(one.row.category_id, pace.month, isCurrent)} className="ov-row">
            {inside}
            <ChevronRight className="ov-chev" size={18} aria-hidden="true" />
          </Link>
        ) : (
          <div className="ov-row">{inside}</div>
        )}
      </li>,
    )
  }
  if (stale) {
    items.push(
      <li key="stale">
        <Link to="/import" className="ov-row">
          <span className="ov-icon is-watch">
            <Upload size={18} aria-hidden="true" />
          </span>
          <span className="ov-row-text">
            Bank data stops on {dayLabel(stale)}
            <small>{daysBetween(stale, pace.today)} days ago. Import a new file to keep this right.</small>
          </span>
          <ChevronRight className="ov-chev" size={18} aria-hidden="true" />
        </Link>
      </li>,
    )
  }

  return (
    <section className="ov-card" aria-labelledby="needs-you" data-tour="needs">
      <h2 id="needs-you">Needs you</h2>
      {items.length > 0 && <ul className="ov-list">{items}</ul>}
      {failed && <PartFailed text="Can't tell yet what is over plan." {...failed} />}
      {!failed && !rows && <span className="skeleton ov-skel" />}
      {items.length === 0 && rows && (
        <p className="ov-sorted">
          <span className="ov-icon is-ok">
            <Check size={18} aria-hidden="true" />
          </span>
          All sorted
        </p>
      )}
    </section>
  )
}

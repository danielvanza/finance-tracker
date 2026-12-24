import { Link } from 'react-router-dom'

/** Why the list is empty: no payments at all yet, none in this month yet, none to sort, or the filters. */
export type WhyEmpty = 'all' | 'month' | 'sorted' | 'filters'

/** What an empty list says, with the way on. */
export default function EmptyList({ why, onClear }: { why: WhyEmpty; onClear: () => void }) {
  if (why === 'filters' || why === 'sorted')
    return (
      <>
        {why === 'sorted' ? 'Nothing left to sort.' : 'No payments match these filters.'}
        <span className="tx-empty-action">
          <button type="button" className="btn" onClick={onClear}>
            {why === 'sorted' ? 'Show all payments' : 'Clear filters'}
          </button>
        </span>
      </>
    )
  return (
    <>
      {why === 'month'
        ? 'No payments in this month yet. Bring in a bank file to see them.'
        : 'No payments yet. Bring in a bank file or add one by hand.'}
      <span className="tx-empty-action">
        <Link to="/import" className="btn btn-primary">
          Import bank file
        </Link>
        {why === 'month' && (
          <button type="button" className="btn btn-quiet" onClick={onClear}>
            Clear filters
          </button>
        )}
      </span>
    </>
  )
}

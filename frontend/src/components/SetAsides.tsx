import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import BillForm from '../pages/setup/BillForm'
import BillRow from '../pages/setup/BillRow'
import ErrorBanner from './ErrorBanner'
import { describeApiError } from './apiError'

/** Plan > Set-asides: bills that do not come monthly, spread over the months before they are due. */
export default function SetAsides() {
  const qc = useQueryClient()
  const query = useQuery({ queryKey: ['set-asides'], queryFn: () => api.getSetAsides() })
  const [adding, setAdding] = useState(false)
  const refresh = () => {
    for (const key of ['pace', 'budget', 'dashboard', 'transactions']) void qc.invalidateQueries({ queryKey: [key] })
    return qc.invalidateQueries({ queryKey: ['set-asides'] })
  }
  const items = query.data?.items ?? []

  return (
    <section className="section" aria-labelledby="set-asides-title">
      <h2 id="set-asides-title">Set-asides</h2>
      {query.isLoading && <span className="skeleton setup-skeleton" aria-busy="true" aria-label="Loading set-asides" />}
      {query.isError && <ErrorBanner message={describeApiError(query.error)} onRetry={() => void query.refetch()} />}
      {query.data && (
        <div className="panel setup-panel">
          <p className="setup-note">
            For a bill that does not come every month: car tax each quarter, car insurance, a holiday, the municipal
            taxes. Its amount is spread over the months until it is due, and each month&apos;s share lowers what is free
            to spend. When the bill is paid, mark the payment here and it comes out of what was set aside; only what was
            not set aside yet counts as spending.
          </p>
          {items.map((bill) => (
            <BillRow key={bill.id} bill={bill} onChanged={refresh} />
          ))}
          {items.length === 0 && <p className="empty">No set-asides yet.</p>}
          {adding ? (
            <BillForm onSaved={refresh} onClose={() => setAdding(false)} />
          ) : (
            <button type="button" className="btn" onClick={() => setAdding(true)}>
              Add a set-aside
            </button>
          )}
        </div>
      )}
    </section>
  )
}

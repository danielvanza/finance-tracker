import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import PartFailed from '../../pages/overview/PartFailed'
import { useRecurring } from './api'
import RecurringSheet from './RecurringSheet'
import type { Recurring } from './types'
import '../../styles/recurring.css'

function summary({ items, status }: Recurring) {
  if (status === 'gap') return 'Expected, not confirmed'
  const count = (state: string) => items.filter((i) => i.state === state).length
  const [due, expected, paid] = [count('due'), count('expected'), count('paid')]
  if (due + expected + paid === 0) return 'None due this month'
  if (due + expected === 0) return paid === 1 ? 'Paid this month' : `All ${paid} paid this month`
  return [due && `${due} to come`, expected && `${expected} expected`, paid && `${paid} paid this month`]
    .filter(Boolean)
    .join(', ')
}

/**
 * The row on Overview that opens the Fixed bills sheet, as the address `/?open=recurring` also does. The row is hidden
 * when there is nothing to say: still loading, or nothing repeating yet. With bank files behind, it says the bills are
 * expected.
 */
export default function RecurringLink({ month }: { month: string }) {
  const { data, isError, isFetching, refetch } = useRecurring(month)
  const [open, setOpen] = useState(false)
  const [params, setParams] = useSearchParams()
  const asked = params.get('open') === 'recurring' && !!data
  if (asked && !open) setOpen(true)

  useEffect(() => {
    if (!asked) return
    setParams(
      (now) => {
        now.delete('open')
        return now
      },
      { replace: true },
    )
  }, [asked, setParams])

  if (!data) {
    return isError ? (
      <div className="link-row rc-entry">
        <PartFailed text="Fixed bills didn't load." busy={isFetching} onRetry={() => void refetch()} />
      </div>
    ) : null
  }

  return (
    <>
      {(data.status === 'ok' || (data.status === 'gap' && data.items.length > 0)) && (
        <button type="button" className="link-row rc-entry" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          <span className="rc-entry-t">
            Fixed bills
            <small>{summary(data)}</small>
          </span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      )}
      {open && <RecurringSheet data={data} onClose={() => setOpen(false)} />}
    </>
  )
}

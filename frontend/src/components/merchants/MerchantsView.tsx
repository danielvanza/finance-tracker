import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { api } from '../../api'
import { dayLabel } from '../../dates'
import { formatEuros } from '../../money'
import ErrorBanner from '../ErrorBanner'
import { describeApiError } from '../apiError'
import { inScope, monthName, notInHere, rankMerchants, scopeMonths } from './merchantData'
import type { MerchantScope, MerchantView } from './types'
import { useMerchantSheet } from './useMerchantSheet'
import ViewSwitch from './ViewSwitch'
import '../../styles/merchants.css'
import { plural } from '../../plural'

const FIRST = 8
const STEP = 20
const SCOPES: Array<{ id: MerchantScope; label: string }> = [
  { id: 'month', label: 'This month' },
  { id: 'six', label: '6 months' },
  { id: 'all', label: 'All time' },
]

/**
 * Where the money went: shops ranked by spend in needs and wants, for this financial month,
 * the last six, or all time. Replaces the payments list while "By shop" is on; it draws
 * its own view switch so both sit in one row. Rows open the shop sheet (needs a
 * MerchantSheetProvider above).
 */
export default function MerchantsView({ onView }: { onView: (view: MerchantView) => void }) {
  const { open } = useMerchantSheet()
  const viewsRef = useRef<HTMLDivElement>(null)
  const [scope, setScope] = useState<MerchantScope>('month')
  const [shown, setShown] = useState(FIRST)
  const transactions = useQuery({ queryKey: ['transactions', 'all'], queryFn: () => api.getTransactions() })
  const categories = useQuery({ queryKey: ['categories'], queryFn: api.getCategories })
  const pace = useQuery({ queryKey: ['pace', 'current'], queryFn: () => api.getPace() })

  const queries = [transactions, categories, pace]
  const failing = queries.filter((q) => q.error)
  const ready = transactions.data && categories.data && pace.data
  const loaded = Boolean(ready)

  useEffect(() => {
    if (!loaded || !window.matchMedia?.('(max-width: 719px)').matches) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    viewsRef.current?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
  }, [loaded])

  const months = ready ? scopeMonths(scope, pace.data!.current_month) : null
  const inThese = ready ? inScope(transactions.data!, months) : []
  const ranked = ready ? rankMerchants(inThese, categories.data!) : []
  const waiting = inThese.filter((tx) => !tx.confirmed).length
  const biggest = ranked[0]?.cents ?? 1
  const status = pace.data?.status

  const days = () => {
    if (scope === 'month') return `${dayLabel(pace.data!.start_date)} – ${dayLabel(pace.data!.end_date)}`
    return months ? `${monthName(months.from)} – ${monthName(months.to)}` : 'Every month'
  }

  const emptyText = () => {
    if (status === 'empty') return 'No bank files yet. Bring in a file to see where the money goes.'
    if (status === 'gap' && scope === 'month') return "Can't tell yet."
    if (scope === 'month') return `Nothing spent in ${monthName(pace.data!.current_month)} yet.`
    return 'Nothing spent in this period.'
  }

  return (
    <>
      <div className="mer-views" ref={viewsRef}>
        <ViewSwitch value="merchants" onChange={onView} />
        <div className="seg" role="group" aria-label="Period">
          {SCOPES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={scope === s.id}
              onClick={() => {
                setScope(s.id)
                setShown(FIRST)
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {failing.length > 0 && (
        <ErrorBanner
          title={ready ? 'These figures are from before' : "Shops didn't load"}
          message={describeApiError(failing[0].error)}
          onRetry={() => failing.forEach((q) => void q.refetch())}
        />
      )}
      {ready ? (
        <>
          <p className="lab mer-scope">
            {days()} · {plural(ranked.length, 'shop')}
          </p>
          {status === 'gap' && scope !== 'all' && (
            <p className="tx-hint mer-scope">
              This month&apos;s bank files haven&apos;t been imported yet, so this shows what is recorded.
            </p>
          )}
          <section className="panel cat-group" aria-label="Shops, most spent first">
            {ranked.length === 0 ? (
              <p className="empty">
                {emptyText()}
                {status === 'empty' && (
                  <>
                    {' '}
                    <Link to="/import">Import a bank file</Link>
                  </>
                )}
              </p>
            ) : (
              <ul>
                {ranked.slice(0, shown).map((m) => (
                  <li className="cat" key={m.key}>
                    <button type="button" className="cat-row mer-row" onClick={() => open(m.sample)}>
                      <span className="cat-name">{m.name}</span>
                      <span className="cat-amount num">
                        {formatEuros(m.cents)}
                        <small> · {plural(m.purchases, 'payment')}</small>
                        <ChevronRight className="mer-go" size={14} aria-hidden="true" />
                      </span>
                      <span className="meter" aria-hidden="true">
                        <i style={{ width: `${Math.max(3, Math.round((m.cents / biggest) * 100))}%` }} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {ranked.length > shown && (
              <button type="button" className="btn btn-wide tx-more" onClick={() => setShown((n) => n + STEP)}>
                Show {Math.min(STEP, ranked.length - shown)} more
                {ranked.length - shown > STEP && ` of ${ranked.length - shown}`}
              </button>
            )}
          </section>
          {waiting > 0 && <p className="tx-hint mer-waiting">{notInHere(waiting)}</p>}
        </>
      ) : (
        failing.length === 0 && (
          <div className="panel" aria-busy="true" aria-label="Loading shops">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="skeleton mer-skel-row" />
            ))}
          </div>
        )
      )}
    </>
  )
}

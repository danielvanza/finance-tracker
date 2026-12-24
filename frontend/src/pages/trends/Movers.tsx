import { useQueries } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { api } from '../../api'
import { formatEuros } from '../../money'
import type { DashboardSummary } from '../../types'
import { monthName, nameList, paymentsOf } from './months'
import { earlierMonths, findMovers, moversHeadline, type Mover } from './movers'

interface Props {
  month: string
  /** the picked month, already loaded by the page */
  summary: DashboardSummary
  rows: Array<{ month: string; hasData: boolean; finished: boolean }>
}

function Row({ mover: m, month }: { mover: Mover; month: string }) {
  return (
    <li>
      <Link to={paymentsOf(m.id, month)} className="mv-link">
        <div className="mv-line">
          <span className="mv-name">
            {m.name}
            <ChevronRight size={14} aria-hidden="true" />
          </span>
          <strong className="mv-d num">
            {m.delta < 0 ? '\u2212' : '+'}
            {formatEuros(Math.abs(m.delta))}
          </strong>
        </div>
        <div className="mv-line mv-quiet">
          <span className="mv-sub">
            {formatEuros(m.now)} against {formatEuros(m.avg)} on average
          </span>
          <span className="mv-p">
            {m.pct === null ? `new in ${monthName(month, 'long')}` : `${m.pct}% ${m.delta < 0 ? 'below' : 'above'}`}
          </span>
        </div>
      </Link>
    </li>
  )
}

/** The biggest movers against the usual month. Says nothing until the picked month is finished and has an earlier one. */
export default function Movers({ month, summary, rows }: Props) {
  const months = earlierMonths(rows, month)
  const queries = useQueries({
    queries: months.map((m) => ({ queryKey: ['dashboard', m], queryFn: () => api.getDashboard(m) })),
  })
  if (months.length === 0 || queries.some((q) => !q.data)) return null
  const movers = findMovers(
    summary,
    queries.map((q) => q.data as DashboardSummary),
  )
  if (movers.length === 0) return null

  return (
    <section className="section">
      <h2>What moved in {monthName(month, 'long')}</h2>
      <div className="panel">
        <p className="trend-finding">{moversHeadline(movers)}</p>
        <p className="trend-note">
          Against {months.length === 1 ? nameList(months) : `the average of ${nameList(months)}`}.
        </p>
        <ul className="trend-movers">
          {movers.map((m) => (
            <Row key={m.id} mover={m} month={month} />
          ))}
        </ul>
      </div>
    </section>
  )
}

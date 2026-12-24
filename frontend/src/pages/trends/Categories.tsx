import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { tooLittle } from '../../components/reports/bankData'
import { formatCents, formatEuros } from '../../money'
import { plural } from '../../plural'
import type { DashboardSummary, Pace } from '../../types'
import Legend from './Legend'
import { paymentsOf } from './months'
import { SERIES, type Kind } from './series'

const SHOWN = 5
const OTHER_BELOW = 0.02

interface Item {
  /** null: the small ones together */
  id: number | null
  name: string
  cents: number
  kind: Kind
  /** percent of what the shown categories add up to, one decimal */
  share: number
}

type Row = DashboardSummary['category_breakdown'][number]

const sum = (rows: Row[]) => rows.reduce((total, c) => total + c.actual_cents, 0)

function itemsOf(rows: Row[]): Item[] {
  const spent = rows.filter((c) => c.actual_cents > 0).toSorted((a, b) => b.actual_cents - a.actual_cents)
  const total = sum(spent)
  const share = (cents: number) => Math.round((cents / total) * 1000) / 10
  const isSmall = (c: Row) => c.actual_cents / total < OTHER_BELOW
  const items = spent
    .filter((c) => !isSmall(c))
    .map((c): Item => ({
      id: c.category_id,
      name: c.category_name,
      cents: c.actual_cents,
      kind: SERIES.find((s) => s.kind === c.type)?.kind ?? 'other',
      share: share(c.actual_cents),
    }))
  const rest = sum(spent.filter((c) => isSmall(c)))
  if (rest > 0) items.push({ id: null, name: 'Other', cents: rest, kind: 'other', share: share(rest) })
  return items
}

const cameBack = (c: Row) =>
  `${formatEuros(-c.actual_cents)} came ${c.type === 'savings' ? 'out of' : 'back in'} ${c.category_name}`

/** What more came back than went out, as one sentence; empty when nothing did. */
function leftOut(rows: Row[]) {
  const below = rows.filter((c) => c.actual_cents < 0)
  if (below.length === 0) return ''
  const names = below.map((c) => cameBack(c)).join(', ')
  return `${names} and ${below.length === 1 ? 'is' : 'are'} not in these shares.`
}

function Name({ item, month }: { item: Item; month: string }) {
  if (item.id === null) return <span className="trend-cat-name">{item.name}</span>
  return (
    <Link to={paymentsOf(item.id, month)} className="trend-cat-name">
      {item.name}
      <ChevronRight size={14} aria-hidden="true" />
    </Link>
  )
}

function List({ items, largest, month }: { items: Item[]; largest: number; month: string }) {
  return (
    <ul className="trend-cats">
      {items.map((item) => (
        <li key={item.id ?? 'other'}>
          <Name item={item} month={month} />
          <span className="num">{formatCents(item.cents)}</span>
          <span className="num muted trend-cat-pct">{item.share}%</span>
          <span className="meter" aria-hidden="true">
            <i className={`is-${item.kind}`} style={{ width: `${(item.cents / largest) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Where the month's money went, biggest first: each row opens that category's payments of the month. */
export default function Categories({ summary, pace }: { summary: DashboardSummary; pace: Pace }) {
  const items = itemsOf(summary.category_breakdown)
  if (items.length === 0)
    return <p className="empty">{pace.status === 'ok' ? 'No spending recorded for this month.' : "Can't tell yet."}</p>
  const top = items.find((i) => i.id !== null) ?? items[0]
  const largest = Math.max(...items.map((i) => i.cents))
  const kinds = ([...SERIES.map((s) => s.kind), 'other'] as const).filter((k) => items.some((i) => i.kind === k))
  const more = items.slice(SHOWN)
  const month = pace.month === pace.current_month ? '1' : pace.month
  const without = leftOut(summary.category_breakdown)
  return (
    <>
      {!tooLittle(pace) && (
        <p className="trend-finding">
          {top.name} took the most: {Math.round(top.share)}% of what went out.
        </p>
      )}
      <p className="trend-note">Share of spending and savings · {plural(items.length, 'category', 'categories')}</p>
      <Legend kinds={kinds} />
      <List items={items.slice(0, SHOWN)} largest={largest} month={month} />
      {more.length > 0 && (
        <details className="trend-more">
          <summary>
            {plural(more.length, 'more category', 'more categories')}
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <List items={more} largest={largest} month={month} />
        </details>
      )}
      {without && <p className="trend-note">{without}</p>}
    </>
  )
}

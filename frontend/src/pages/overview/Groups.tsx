import { Link } from 'react-router-dom'
import { formatEuros } from '../../money'
import type { BudgetRow, Pace } from '../../types'
import { categoryStatus, plannedByNow, todayMark } from '../month/projection'
import { paymentsLink } from './figures'
import PartFailed from './PartFailed'

const KINDS = [
  { type: 'needs', label: 'Needs' },
  { type: 'wants', label: 'Wants' },
  { type: 'savings', label: 'Savings' },
] as const

type Tone = 'ok' | 'watch' | 'over'

function toneOf(actual: number, plan: number, byNow: number | null, saving: boolean): Tone {
  if (plan <= 0 || saving) return 'ok'
  if (actual > plan) return 'over'
  return byNow !== null && actual - byNow > plan / 10 ? 'watch' : 'ok'
}

function wordsFor(left: number, saving: boolean, isCurrent: boolean) {
  const amount = formatEuros(Math.abs(left))
  if (saving) return left <= 0 ? 'All saved' : isCurrent ? `${amount} to go` : `${amount} short of the plan`
  if (left < 0) return `${amount} over`
  return isCurrent ? `${amount} left` : `${amount} under`
}

function Bar({ actual, plan, tone, today }: { actual: number; plan: number; tone: Tone; today: number | null }) {
  const pct = plan > 0 ? Math.min(100, (actual / plan) * 100) : actual > 0 ? 100 : 0
  return (
    <span className={`ov-meter is-${tone}`} aria-hidden="true">
      <i style={{ width: `${pct}%` }} />
      {today !== null && <b style={{ left: `${today}%` }} />}
    </span>
  )
}

/**
 * Needs, wants and savings against their plans, each with only the categories heading over:
 * well ahead of the month and on course to finish above plan (already over is in Needs you).
 */
export default function Groups({
  pace,
  rows,
  payments,
  elapsed,
  failed,
}: {
  pace: Pace
  rows: BudgetRow[]
  payments: Record<number, number> | null
  elapsed: number | null
  /** The payments did not load, so what is heading over plan is not known. */
  failed?: { busy: boolean; onRetry: () => void }
}) {
  const isCurrent = pace.month === pace.current_month
  const today = todayMark(pace)
  const rowsOf = (type: string) => rows.filter((r) => r.category_type === type)
  const heading = KINDS.flatMap(({ type }) =>
    type === 'savings'
      ? []
      : rowsOf(type)
          .map((r) => {
            const status = payments
              ? categoryStatus(
                  r.actual_amount_cents ?? 0,
                  r.planned_amount_cents,
                  payments[r.category_id] ?? 0,
                  elapsed,
                  plannedByNow(pace, r, elapsed ?? 0),
                )
              : null
            return status?.kind === 'ahead' ? { r, type, note: `heading for ${formatEuros(status.endCents)}` } : null
          })
          .filter((x) => x !== null),
  ).slice(0, 3)

  return (
    <section className="ov-card ov-groups" aria-labelledby="groups" data-tour="split">
      <h2 id="groups">Needs, wants and savings</h2>
      <ul className="ov-group-list">
        {KINDS.map(({ type, label }) => {
          const actual = pace.actual_cents[type]
          const plan = pace.plan_cents[type]
          const saving = type === 'savings'
          const byNow =
            elapsed === null || rows.length === 0
              ? null
              : rowsOf(type).reduce((sum, r) => sum + plannedByNow(pace, r, elapsed), 0)
          const tone = toneOf(actual, plan, byNow, saving)
          const looks = heading.filter((h) => h.type === type)
          return (
            <li key={type} className="ov-group">
              <div className="ov-group-head">
                <span className="ov-group-name">{label}</span>
                <span className={`ov-group-left is-${tone}`}>{wordsFor(plan - actual, saving, isCurrent)}</span>
              </div>
              <Bar actual={actual} plan={plan} tone={tone} today={today} />
              <small className="ov-group-of num">
                {formatEuros(actual)} of {formatEuros(plan)}
              </small>
              {looks.length > 0 && (
                <ul className="ov-looks">
                  {looks.map(({ r, note }) => (
                    <li key={r.category_id}>
                      <Link to={paymentsLink(r.category_id, pace.month, isCurrent)}>
                        <span>{r.category_name}</span>
                        <span className="ov-look-note is-watch">{note}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
      {failed && <PartFailed text="What is heading over plan didn't load." {...failed} />}
    </section>
  )
}

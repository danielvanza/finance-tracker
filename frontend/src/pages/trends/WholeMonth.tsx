import { Link } from 'react-router-dom'
import type { DashboardSummary, Pace } from '../../types'
import { dayLabel } from '../../dates'
import { formatCents, formatEuros } from '../../money'
import { isFinished, stopsOn, tooLittle } from '../../components/reports/bankData'
import { leftLabel, savedLabel } from '../../components/reports/model'
import { Amount } from '../overview/Amount'

const spentOf = (s: DashboardSummary) => s.total_expenses_cents - s.total_savings_cents

function sentence(s: DashboardSummary, pace: Pace) {
  const income = s.total_income_cents
  const saved = s.total_savings_cents
  const stop = stopsOn(pace)
  const lead = isFinished(pace) ? '' : stop === null ? 'So far ' : `Up to ${dayLabel(stop)} `
  if (income === 0 && s.total_expenses_cents === 0 && saved === 0)
    return lead ? `${lead}nothing came in or went out.` : 'Nothing came in or went out.'
  const pot = saved === 0 ? '' : ` and ${formatEuros(Math.abs(saved))} ${saved < 0 ? 'taken from savings' : 'saved'}`
  return `${lead}${formatEuros(income)} came in: ${formatEuros(spentOf(s))} spent${pot}.`
}

function Ledger({ summary }: { summary: DashboardSummary }) {
  const left = summary.left_over_cents
  const saved = summary.total_savings_cents
  return (
    <dl className="trend-whole-ledger">
      <div>
        <dt>In</dt>
        <dd>
          <Amount cents={summary.total_income_cents} />
        </dd>
        {summary.income_breakdown.length > 1 &&
          summary.income_breakdown.map((i) => (
            <dd key={i.category_id} className="trend-whole-part">
              {i.category_name} · {formatCents(i.amount_cents)}
            </dd>
          ))}
      </div>
      <div>
        <dt>Spent</dt>
        <dd>
          <Amount cents={spentOf(summary)} />
        </dd>
      </div>
      <div>
        <dt>{savedLabel(saved)}</dt>
        <dd>
          <Amount cents={saved} />
        </dd>
      </div>
      <div className={left < 0 ? 'is-over' : undefined}>
        <dt>{leftLabel(left)}</dt>
        <dd>
          <Amount cents={left} />
        </dd>
      </div>
    </dl>
  )
}

/**
 * The month shown, whole: what came in, what was spent, what was put aside and what is left over. One sentence and one
 * ledger line, or "Can't tell yet" when no bank file reaches the month.
 */
export default function WholeMonth({ summary, pace }: { summary: DashboardSummary; pace: Pace }) {
  const income = summary.total_income_cents
  const share = income > 0 && !tooLittle(pace) ? Math.round((spentOf(summary) / income) * 100) : null
  const known = pace.status === 'ok'
  return (
    <section
      className={known ? 'panel trend-whole' : 'panel trend-whole is-unknown'}
      aria-labelledby="trend-whole-title"
    >
      <h2 id="trend-whole-title" className="sr-only">
        The whole month
      </h2>
      <p className="trend-whole-line">
        {known ? sentence(summary, pace) : "Can't tell yet. No bank files reach this month."}
        {known && share !== null && <span> Spending took {share}% of what came in.</span>}
      </p>
      {known ? (
        <Ledger summary={summary} />
      ) : (
        <Link to="/import" className="btn btn-primary">
          Import a bank file
        </Link>
      )}
    </section>
  )
}

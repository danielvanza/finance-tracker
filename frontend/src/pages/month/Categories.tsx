import { useState } from 'react'
import { formatEuros } from '../../money'
import { plural } from '../../plural'
import type { BudgetRow, Category } from '../../types'
import CategoryDetail from './CategoryDetail'
import { categoryStatus } from './projection'

const KINDS = [
  { type: 'needs', label: 'Needs' },
  { type: 'wants', label: 'Wants' },
  { type: 'savings', label: 'Savings' },
] as const

/** A group's figures for the heading: spent against planned, and its share of the month's income against the aim (null while not known). */
export type KindFigures = Record<
  (typeof KINDS)[number]['type'],
  { actual: number; plan: number; incomePct: number | null; aim: number | null }
>

const share = (actual: number, planned: number) => (planned > 0 ? actual / planned : actual > 0 ? Infinity : 0)
const percent = (actual: number, planned: number) => Math.max(0, Math.min(100, share(actual, planned) * 100))

const byShare = (a: BudgetRow, b: BudgetRow) =>
  share(b.actual_amount_cents ?? 0, b.planned_amount_cents) - share(a.actual_amount_cents ?? 0, a.planned_amount_cents)

function Spent({ row, isPaid }: { row: BudgetRow; isPaid: boolean }) {
  const actual = row.actual_amount_cents ?? 0
  const planned = formatEuros(row.planned_amount_cents)
  if (actual > row.planned_amount_cents) {
    return (
      <>
        {formatEuros(actual - row.planned_amount_cents)} over
        <small>
          {' '}
          · {formatEuros(actual)} of {planned}
        </small>
      </>
    )
  }
  return (
    <>
      {formatEuros(actual)}
      <small>
        {' '}
        of {planned}
        {isPaid && ' · paid'}
      </small>
    </>
  )
}

/**
 * The plan by category: furthest through its budget first. A row opens to edit it and see what's in it.
 * While a row is open the order stays as it was, so saving a plan never moves the row you are editing;
 * it sorts again when the row closes (and the page starts fresh when the month changes).
 * `payments` (per category), `elapsed` (share of the month gone) and `byNow` (each category's plan so far) add a word to
 * some rows. `known` is false for a month without bank data: it shows plans only.
 */
export default function Categories({
  rows,
  month,
  isCurrent,
  known,
  categories,
  todayPct,
  kinds,
  payments,
  elapsed,
  byNow,
}: {
  rows: BudgetRow[]
  month: string
  isCurrent: boolean
  known: boolean
  categories: Category[]
  todayPct: number | null
  kinds?: KindFigures | null
  payments: Record<number, number> | null
  elapsed: number | null
  byNow: Record<number, number> | undefined
}) {
  const [open, setOpen] = useState<number | null>(null)
  const [frozen, setFrozen] = useState<BudgetRow[] | null>(null)

  const toggle = (id: number) => {
    if (open === id) {
      setOpen(null)
      setFrozen(null)
      return
    }
    if (frozen === null) setFrozen([...rows].sort(byShare))
    setOpen(id)
  }
  const place = new Map(frozen?.map((r, i) => [r.category_id, i]))
  const order = (a: BudgetRow, b: BudgetRow) =>
    (place.get(a.category_id) ?? Infinity) - (place.get(b.category_id) ?? Infinity) || byShare(a, b)
  const idle = new Set((frozen ?? rows).filter((r) => (r.actual_amount_cents ?? 0) === 0).map((r) => r.category_id))

  const renderRow = (row: BudgetRow) => {
    const actual = row.actual_amount_cents ?? 0
    const isOpen = open === row.category_id
    const planned = formatEuros(row.planned_amount_cents)
    const status = payments
      ? categoryStatus(
          actual,
          row.planned_amount_cents,
          payments[row.category_id] ?? 0,
          elapsed,
          byNow?.[row.category_id],
        )
      : null
    return (
      <li className="cat" key={row.id}>
        <button type="button" className="cat-row" aria-expanded={isOpen} onClick={() => toggle(row.category_id)}>
          <span className="cat-name">{row.category_name}</span>
          <span className="cat-amount num">
            {known ? <Spent row={row} isPaid={status?.kind === 'paid'} /> : <small>{planned} planned</small>}
          </span>
          {known && row.planned_amount_cents > 0 && (
            <span className="meter" aria-hidden="true">
              <i style={{ width: `${percent(actual, row.planned_amount_cents)}%` }} />
              {todayPct !== null && <b style={{ left: `${todayPct}%` }} />}
            </span>
          )}
          {status?.kind === 'ahead' && (
            <span className="cat-note">
              On course for about {formatEuros(status.endCents)}, {formatEuros(status.overCents)} over
            </span>
          )}
        </button>
        {isOpen && <CategoryDetail row={row} month={month} isCurrent={isCurrent} categories={categories} />}
      </li>
    )
  }

  return (
    <div className="cat-groups">
      {KINDS.map((kind) => {
        const group = rows.filter((r) => r.category_type === kind.type).sort(order)
        if (group.length === 0) return null
        const untouched = known ? group.filter((r) => idle.has(r.category_id)) : group
        const fold = untouched.length >= 2
        const shown = fold ? group.filter((r) => !untouched.includes(r)) : group
        const figures = kinds?.[kind.type]
        return (
          <section className="panel cat-group" key={kind.type} aria-label={kind.label}>
            <h3>{kind.label}</h3>
            {figures && (
              <>
                <p className="kh-fig">
                  {formatEuros(figures.actual)} of {formatEuros(figures.plan)}{' '}
                  {figures.incomePct !== null && (
                    <span className="kind-share">
                      · {figures.incomePct}% of income
                      {figures.aim !== null && `, aim ${figures.aim}%`}
                    </span>
                  )}
                </p>
                <span className="meter kh-meter" aria-hidden="true">
                  <i style={{ width: `${percent(figures.actual, figures.plan)}%` }} />
                  {todayPct !== null && <b style={{ left: `${todayPct}%` }} />}
                </span>
              </>
            )}
            {shown.length > 0 && <ul>{shown.map((row) => renderRow(row))}</ul>}
            {fold && (
              <details className="untouched" open={untouched.some((r) => r.category_id === open) || undefined}>
                <summary>
                  {known ? `${untouched.length} untouched` : plural(untouched.length, 'category', 'categories')}
                  <small>{formatEuros(untouched.reduce((sum, r) => sum + r.planned_amount_cents, 0))} planned</small>
                </summary>
                <ul>{untouched.map((row) => renderRow(row))}</ul>
              </details>
            )}
          </section>
        )
      })}
    </div>
  )
}

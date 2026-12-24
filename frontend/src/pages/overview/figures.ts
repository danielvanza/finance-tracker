import type { BudgetRow, Pace } from '../../types'

const STALE_DAYS = 7

/** Whole days from one calendar date to another. */
export const daysBetween = (from: string, to: string) =>
  Math.round((new Date(`${to}T12:00:00`).getTime() - new Date(`${from}T12:00:00`).getTime()) / 86_400_000)

/** The last day in the bank files when that is more than a week ago in the current month, else null. */
export function staleSince(pace: Pace): string | null {
  const newest = pace.newest_bank_date
  if (pace.month !== pace.current_month || pace.status !== 'ok' || newest === null) return null
  return daysBetween(newest, pace.today) > STALE_DAYS ? newest : null
}

/** The address of a category's payments in one financial month. */
export const paymentsLink = (categoryId: number, month: string, isCurrent: boolean) =>
  `/transactions?category=${categoryId}&month=${isCurrent ? '1' : month}`

/** Needs and wants that spent more than they planned this month, biggest overrun first. */
export function overCategories(rows: BudgetRow[]) {
  return rows
    .filter(
      (r) =>
        (r.category_type === 'needs' || r.category_type === 'wants') &&
        r.planned_amount_cents > 0 &&
        (r.actual_amount_cents ?? 0) > r.planned_amount_cents,
    )
    .map((r) => ({ row: r, over: (r.actual_amount_cents ?? 0) - r.planned_amount_cents }))
    .sort((a, b) => b.over - a.over)
}

/** An overrun worth its own red row: at least €20 and a tenth of the plan. Smaller ones are only a little over. */
export const isMarked = ({ row, over }: { row: BudgetRow; over: number }) =>
  over >= 2000 && over >= row.planned_amount_cents / 10

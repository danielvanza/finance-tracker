import type { BudgetRow, Pace, Transaction } from '../../types'

const EARLY_DAYS = 5

/** The share of the month that is both over and covered by the bank files, or null while it is too early or unknown. */
export function elapsedShare(p: Pace): number | null {
  if (p.status !== 'ok' || p.day_number === null) return null
  const covered = Math.min(p.daily.length, p.day_number - 1)
  return covered < EARLY_DAYS ? null : covered / p.days_total
}

/** Where today falls on a bar that is the whole month, in percent; null for a month that is over or not known. */
export const todayMark = (p: Pace) =>
  p.status !== 'ok' || p.day_number === null ? null : ((p.day_number - 0.5) / p.days_total) * 100

/** What a category's plan had room for by the last day in the bank files. */
export const plannedByNow = (p: Pace, row: BudgetRow, elapsed: number) =>
  p.plan_by_now_by_category?.[row.category_id] ?? row.planned_amount_cents * elapsed

const tens = (cents: number) => Math.round(cents / 1000) * 1000

/** How many payments each category took this month: refunds are not payments, a split counts for each part's category. */
export function paymentsByCategory(txs: Transaction[]): Record<number, number> {
  const counts: Record<number, number> = {}
  for (const tx of txs) {
    const parts =
      tx.splits.length > 0
        ? tx.splits.map((s) => ({ id: s.category_id, amount: s.amount_cents, refund: s.is_refund ?? tx.is_refund }))
        : [{ id: tx.category_id, amount: tx.amount_cents, refund: tx.is_refund }]
    for (const part of parts) {
      if (part.id !== null && part.amount < 0 && !part.refund) counts[part.id] = (counts[part.id] ?? 0) + 1
    }
  }
  return counts
}

export type CategoryStatus = { kind: 'paid' } | { kind: 'ahead'; endCents: number; overCents: number }

/**
 * Words for a row that its bar and tick leave you to work out. Over plan is already said by the row itself.
 * Paid: nearly all of the plan went in one or two payments. Ahead: well past what was planned by now (`byNow`, an even
 * share of the plan when left out), with at least two payments; it ends over plan by as much again for the days to come.
 */
export function categoryStatus(
  actual: number,
  planned: number,
  payments: number,
  elapsed: number | null,
  byNow = planned * (elapsed ?? 0),
): CategoryStatus | null {
  if (planned <= 0 || actual > planned) return null
  if (payments >= 1 && payments <= 2 && actual >= planned * 0.9) return { kind: 'paid' }
  if (elapsed === null || payments < 2 || actual - byNow <= planned * 0.15) return null
  const over = (actual - byNow) / elapsed
  return { kind: 'ahead', endCents: tens(planned + over), overCents: tens(over) }
}

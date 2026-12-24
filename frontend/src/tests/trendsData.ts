import type { DashboardSummary, Pace } from '../types'

/** October 2026, finished and fully in the bank files, seen from 9 November. */
export const pace = (over: Partial<Pace> = {}): Pace => ({
  month: '2026-10',
  current_month: '2026-11',
  status: 'ok',
  start_date: '2026-09-24',
  end_date: '2026-10-23',
  today: '2026-11-09',
  days_total: 30,
  day_number: null,
  days_left: null,
  plan_cents: { needs: 0, wants: 0, savings: 0 },
  actual_cents: { needs: 0, wants: 0, savings: 0 },
  spendable_plan_cents: 0,
  spendable_actual_cents: 0,
  pace_delta_cents: null,
  daily: [],
  data_through: '2026-11-08',
  last_import_by_bank: [],
  behind_months: ['2026-11'],
  to_review: 0,
  to_review_in_month: 0,
  free: null,
  money_in_cents: 0,
  ordinary_day: null,
  newest_bank_date: null,
  ...over,
})

/** One month of `getTrends`, with what the page adds to it. */
export const trendRow = (
  month: string,
  needs: number,
  wants: number,
  savings: number,
  income: number,
  finished = true,
) => ({
  month,
  hasData: needs + wants + savings + income > 0,
  finished,
  total_expenses_cents: needs + wants + savings,
  needs_cents: needs,
  wants_cents: wants,
  savings_cents: savings,
  total_income_cents: income,
})

/** A month whose categories spent these cents: `[id, name, cents]`. */
export const summary = (month: string, cats: Array<[number, string, number]>): DashboardSummary => ({
  month,
  total_income_cents: 0,
  total_expenses_cents: 0,
  total_savings_cents: 0,
  left_over_cents: 0,
  category_breakdown: cats.map(([category_id, category_name, actual_cents]) => ({
    category_id,
    category_name,
    actual_cents,
    planned_cents: 0,
    type: 'needs' as const,
  })),
  needs_wants_savings: { needs_cents: 0, wants_cents: 0, savings_cents: 0 },
  income_breakdown: [],
})

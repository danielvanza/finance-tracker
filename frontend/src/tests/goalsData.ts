import type { Goal, GoalsResponse } from '../components/goals/types'

/** A dated goal that is on track. */
export const goal = (over: Partial<Goal> = {}): Goal => ({
  name: 'Holiday, Portugal',
  category_id: 15,
  category_name: 'Fun Account',
  target_cents: 300000,
  start_cents: 40000,
  started: '2026-08-01',
  by: '2027-07',
  saved_cents: 124000,
  status: 'on_track',
  needed_cents: 21944,
  pace_cents: 25000,
  short_cents: null,
  reach: null,
  tick_pct: 36,
  ...over,
})

/** The answer of `GET /api/goals`, seen from November 2026. */
export const response = (goals: Goal[], over: Partial<GoalsResponse> = {}): GoalsResponse => ({
  goals,
  savings_categories: [
    { id: 14, name: 'DEGIRO' },
    { id: 15, name: 'Fun Account' },
    { id: 16, name: 'Savings Transfer' },
  ],
  max_goals: 5,
  current_month: '2026-11',
  today: '2026-11-09',
  ...over,
})

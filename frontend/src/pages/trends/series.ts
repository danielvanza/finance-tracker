/** The three kinds of money going out, in the order the chart stacks them. */
export const SERIES = [
  { key: 'needs_cents', kind: 'needs', label: 'Needs' },
  { key: 'wants_cents', kind: 'wants', label: 'Wants' },
  { key: 'savings_cents', kind: 'savings', label: 'Savings' },
] as const

export type SeriesKey = (typeof SERIES)[number]['key']
export type Kind = (typeof SERIES)[number]['kind'] | 'other'

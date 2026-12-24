import type { Category, Transaction } from '../types'

/** Two spending categories and one for income. */
export const cats: Category[] = [
  { id: 1, name: 'Food - Essential', type: 'needs', sort_order: 1 },
  { id: 2, name: 'Clothing', type: 'wants', sort_order: 2 },
  { id: 3, name: 'Salary', type: 'income', sort_order: 3 },
]

const START_DAY = 24
const monthOfDate = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  const ends = new Date(Date.UTC(y, m - 1 + (d >= START_DAY ? 1 : 0), 1))
  return ends.toISOString().slice(0, 7)
}

let nextId = 1
/** One sorted payment; its financial month starts on the 24th. */
export const tx = (date: string, cents: number, description: string, over: Partial<Transaction> = {}): Transaction => ({
  id: nextId++,
  date,
  bank_month: monthOfDate(date),
  counts_in: null,
  description,
  amount_cents: cents,
  source: 'ing',
  category_id: 1,
  category_name: 'Food - Essential',
  confirmed: true,
  categorised_by: 'rule',
  ai_confidence: null,
  is_refund: false,
  set_aside_id: null,
  set_aside_name: null,
  splits: [],
  ...over,
})

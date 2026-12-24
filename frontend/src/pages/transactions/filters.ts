import { formatCents } from '../../money'
import type { Transaction } from '../../types'
import { SOURCE_FILTERS } from './sources'

/** The month filter's value for the running financial month, whichever it is. */
export const THIS_MONTH = '1'

export interface ListFilters {
  q: string
  needsReview: boolean
  /** 'YYYY-MM', THIS_MONTH, or null for every month */
  month: string | null
  categoryId: number | null
  source: string
  over100: boolean
}

const OVER_CENTS = 10_000

/** The financial month ('YYYY-MM') a payment counts in. */
export const monthOf = (tx: Transaction) => tx.counts_in ?? tx.bank_month

/** The months that have payments, newest first. */
export const monthsWith = (list: Transaction[]): string[] =>
  [...new Set(list.map((tx) => monthOf(tx)))].filter((m) => m !== undefined).toSorted((a, b) => b.localeCompare(a))

function haystack(tx: Transaction): string {
  const abs = Math.abs(tx.amount_cents)
  return [
    tx.description,
    tx.category_name ?? '',
    ...tx.splits.map((s) => s.category_name ?? ''),
    formatCents(abs),
    (abs / 100).toFixed(2),
  ]
    .join(' ')
    .toLowerCase()
}

function matchesQuery(tx: Transaction, q: string): boolean {
  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true
  const text = haystack(tx)
  return tokens.every((t) => text.includes(t))
}

/** The payments that pass every filter; `thisMonth` ('YYYY-MM') is null until it is known, and then filters nothing. */
export function filterTransactions(list: Transaction[], f: ListFilters, thisMonth: string | null): Transaction[] {
  const month = f.month === THIS_MONTH ? thisMonth : f.month
  return list.filter((tx) => {
    if (f.needsReview && tx.confirmed) return false
    if (month != null && monthOf(tx) !== month) return false
    if (
      f.categoryId != null &&
      tx.category_id !== f.categoryId &&
      !tx.splits.some((s) => s.category_id === f.categoryId)
    )
      return false
    if (f.source !== 'all' && tx.source !== f.source) return false
    if (f.over100 && Math.abs(tx.amount_cents) <= OVER_CENTS) return false
    return matchesQuery(tx, f.q)
  })
}

export const hasFilters = (f: ListFilters) =>
  f.q.trim() !== '' || f.needsReview || f.month != null || f.categoryId != null || f.source !== 'all' || f.over100

export type Chips = Omit<ListFilters, 'q'>

export const NO_CHIPS: Chips = { needsReview: false, month: null, categoryId: null, source: 'all', over100: false }

const isMonth = (value: string | null) =>
  value != null && (value === THIS_MONTH || /^\d{4}-(0[1-9]|1[0-2])$/.test(value))

/**
 * The chips held in the address: review=1, month=1 (this month) or month=2026-12, category=<id>, source=ing, over=1.
 * Anything else is ignored.
 */
export function chipsFromParams(params: URLSearchParams): Chips {
  const id = Number(params.get('category'))
  const source = params.get('source') ?? 'all'
  const month = params.get('month')
  return {
    needsReview: params.get('review') === '1',
    month: isMonth(month) ? month : null,
    categoryId: Number.isInteger(id) && id > 0 ? id : null,
    source: SOURCE_FILTERS.includes(source) ? source : 'all',
    over100: params.get('over') === '1',
  }
}

/** The address parameters for a change to some chips: a chip that is off leaves the address (null). */
export function paramsFromChips(patch: Partial<Chips>): Record<string, string | null> {
  const out: Record<string, string | null> = {}
  if ('needsReview' in patch) out.review = patch.needsReview ? '1' : null
  if ('month' in patch) out.month = patch.month ?? null
  if ('categoryId' in patch) out.category = patch.categoryId == null ? null : String(patch.categoryId)
  if ('source' in patch) out.source = patch.source && patch.source !== 'all' ? patch.source : null
  if ('over100' in patch) out.over = patch.over100 ? '1' : null
  return out
}

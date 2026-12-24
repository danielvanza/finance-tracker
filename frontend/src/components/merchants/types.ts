import type { Transaction } from '../../types'

/** One financial month in the sheet's bars. `label` is the month the period is named after ("2026-11"). */
export interface MerchantMonth {
  label: string
  short: string
  /** Net spend in cents, refunds netted off. */
  cents: number
  purchases: number
  /** Still running, or the bank files may not reach it yet: drawn striped. */
  partial: boolean
  /** No bank data yet (listed in pace.behind_months) and nothing recorded: empty track and a dash. */
  noData: boolean
}

export interface MerchantModel {
  key: string
  name: string
  /** Every payment under this key, by the month it counts in, newest first. */
  history: Transaction[]
  /** Distinct bank descriptions, most used first. */
  raws: string[]
  months: MerchantMonth[]
  windowCents: number
  windowPurchases: number
  /** Categories the counted payments are in, most used first. */
  categories: Array<{ id: number; name: string; count: number }>
  /** Payments still to sort: in `history`, in no sum. */
  uncounted: number
  /** The category most counted payments are in, or null. */
  topCategoryId: number | null
  /** Waiting payments a new rule sorts too. */
  waiting: Transaction[]
  /** Spend and number of counted payments for every financial month the shop appears in. */
  byMonth: Record<string, { cents: number; purchases: number }>
}

export interface RankedMerchant {
  key: string
  name: string
  /** A bank description to open the sheet with. */
  sample: string
  cents: number
  purchases: number
}

export type MerchantScope = 'month' | 'six' | 'all'
export type MerchantView = 'transactions' | 'merchants'

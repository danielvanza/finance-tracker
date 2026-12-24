export type CategoryType = 'needs' | 'wants' | 'savings' | 'income' | 'exclude'
export type TransactionSource = 'ing' | 'manual'
export type CategorisedBy = 'rule' | 'ai' | 'manual'

export interface TransactionSplit {
  id: number
  category_id: number | null
  category_name: string | null
  amount_cents: number
  is_refund: boolean
}

export interface Transaction {
  id: number
  date: string
  description: string
  amount_cents: number
  source: TransactionSource
  category_id: number | null
  category_name: string | null
  confirmed: boolean
  categorised_by: CategorisedBy | null
  ai_confidence: number | null
  is_refund: boolean
  set_aside_id: number | null
  set_aside_name: string | null
  splits: TransactionSplit[]
  /** The financial month ('YYYY-MM') of its bank date. */
  bank_month?: string
  /** The month it counts in when a person moved it; null: its bank month. */
  counts_in?: string | null
  /** A payment service that hides the shop, such as Tikkie or PayPal: no shop to open, no rule to make. */
  hides_shop?: boolean
}

/** A payment as `patchTransaction` returns it, with what else the answer did. */
export interface AnsweredTransaction extends Transaction {
  /** the other waiting payments this answer sorted */
  settled_ids: number[]
  rule_made: boolean
  /** its shop can be put on always-ask: not on it yet, and confirmed in two or more categories */
  can_always_ask: boolean
}

/** A payment as it was before a change, as `restoreTransactions` puts it back. */
export interface RestoreRow {
  id: number
  category_id: number | null
  confirmed: boolean
  categorised_by: CategorisedBy | null
  is_refund: boolean
  splits: { category_id: number; amount_cents: number; is_refund: boolean }[]
}

/** A likely category for a payment waiting to be sorted, most likely first (Claude's guess leads). */
export interface ReviewOption {
  category_id: number
  label: string
  /** Money coming back on an earlier purchase in this category. */
  refund: boolean
}

/** The next payment to sort, with the answers to offer as one tap. */
export interface ReviewTransaction extends Transaction {
  options?: ReviewOption[]
  /** what the payer typed, "" when nothing */
  note?: string
  /** a rule could be made for its shop */
  can_remember?: boolean
  /** all waiting payments of its shop in its direction, itself included */
  same_shop_ids?: number[]
}

/** A split part as sent: it has no per-part refund flag. */
export interface SplitInput {
  category_id: number
  amount_cents: number
}

/** A bill that does not come monthly, spread over the months before it is due, as one month sees it. */
export interface SetAside {
  id: number
  name: string
  amount_cents: number
  /** YYYY-MM */
  start_month: string
  /** YYYY-MM */
  due_month: string
  /** how often it comes back (3: quarterly, 12: yearly); null: once */
  every_months: number | null
  /** this month's share, which lowers what is free to spend */
  monthly_cents: number
  /** set aside so far for the bill that is coming */
  saved_cents: number
  /** The payment that settled the bill; `counted_cents` of it had not been set aside yet and counts as spending. */
  payment: {
    transaction_id: number
    date: string
    description: string
    amount_cents: number
    counted_cents: number
  } | null
  /** a one-off whose due month has passed */
  over: boolean
}
export interface SetAsides {
  month: string
  items: SetAside[]
  set_aside_cents: number
}

/** What can still be spent freely this month: the Month page's headline. */
export interface FreeToSpend {
  /** the headline: money in (and expected) less spent, saved, bills, set-asides */
  free_cents: number
  per_day_cents: number | null
  left_in_plan_cents: number
  bills_cents: number
  bills: Array<{
    key: string
    name: string
    amount_cents: number
    next_date: string | null
    category_name: string
    added?: boolean
    /** expected: the bank files stop before its day, so it may be paid already */
    state?: 'due' | 'expected'
  }>
  set_aside_cents: number
  set_asides: Array<{ id: number; name: string; monthly_cents: number }>
  /** What free_cents is made of: in + still expected in - spent - saved - bills - set-asides. */
  money_in_cents: number
  income_expected_cents: number
  income_expected: Array<{ key: string; name: string; amount_cents: number; next_date: string | null }>
  spent_cents: number
  /** put away less taken from savings */
  saved_cents: number
  taken_from_savings_cents: number
  to_save_cents: number
  /** the plan's view: left in the plan less bills and set-asides */
  plan_free_cents: number
  /** bills + set-asides + still to save */
  still_to_come_cents: number
  /** null: too early, or no ordinary day yet */
  avg_day_cents: number | null
  avg_day_days: number | null
  avg_day_spent_cents: number | null
  /** days the average is carried over, today's part day included only if unseen */
  days_ahead: number
  month_end_cents: number | null
}

export interface Category {
  id: number
  name: string
  type: CategoryType
  sort_order: number
}

export interface BudgetRow {
  id: number
  category_id: number
  category_name: string
  category_type?: CategoryType
  month: string | null
  planned_amount_cents: number
  actual_amount_cents: number | null
}

/** A saved plan amount: later months that held the old one follow. */
export interface SavedPlan {
  id: number
  category_name: string
  month: string
  planned_amount_cents: number
  /** how many months hold the new amount, this one included */
  months_changed: number
}

/** What was written on Plan about one category in a month, or (no category) about the month. */
export interface PlanNote {
  category_id: number | null
  month: string
  text: string
}

export interface Rule {
  id: number
  pattern: string
  category_id: number
  category_name: string
}
/** A shop that sells a bit of everything: its payments are always asked about. */
export interface AskShop {
  pattern: string
}

/** The dashboard summary: the nested keys keep their original names; all money is integer cents. */
export interface DashboardSummary {
  month: string
  total_income_cents: number
  total_expenses_cents: number
  total_savings_cents: number
  left_over_cents: number
  category_breakdown: Array<{
    category_id: number
    category_name: string
    actual_cents: number
    /** integer cents */
    planned_cents: number
    type: CategoryType
  }>
  needs_wants_savings: { needs_cents: number; wants_cents: number; savings_cents: number }
  income_breakdown: Array<{
    category_id: number
    category_name: string
    /** integer cents */
    amount_cents: number
  }>
}

export interface Pace {
  month: string
  current_month: string
  status: 'ok' | 'gap' | 'empty'
  start_date: string
  end_date: string
  today: string
  days_total: number
  day_number: number | null
  days_left: number | null
  plan_cents: { needs: number; wants: number; savings: number }
  actual_cents: { needs: number; wants: number; savings: number }
  spendable_plan_cents: number
  spendable_actual_cents: number
  /** the current month with bank data only */
  free: FreeToSpend | null
  /** confirmed income in the month */
  money_in_cents: number
  ordinary_day: { avg_cents: number; days: number; spent_cents: number } | null
  newest_bank_date: string | null
  /** spent so far against `plan_daily` on that day */
  pace_delta_cents: number | null
  /** needs and wants planned up to and including each day of the month; the last is `spendable_plan_cents` */
  plan_daily?: number[]
  /** each needs, wants or savings category's plan up to `data_through`; empty without bank data */
  plan_by_now_by_category?: Record<number, number>
  daily: Array<{ date: string; cumulative_cents: number }>
  data_through: string | null
  last_import_by_bank: Array<{ source: string; last_date: string | null }>
  behind_months: string[]
  to_review: number
  to_review_in_month: number
}

export interface TrendMonth {
  month: string
  total_expenses_cents: number
  needs_cents: number
  wants_cents: number
  savings_cents: number
  total_income_cents: number
}

export interface DashboardTrends {
  months_requested: number
  start_month: string
  end_month: string
  /** oldest first */
  series: TrendMonth[]
}

export interface SettingsMap {
  [key: string]: string
}

export interface MonthStart {
  year: number
  month: number
  start_date: string
}

export interface ImportPreviewRow {
  date: string
  amount_cents: number
  description: string
  source: string
  import_hash: string
  duplicate: boolean
}

export interface ImportPreviewResponse {
  rows: ImportPreviewRow[]
  total: number
  duplicates: number
}

export interface ImportConfirmResponse {
  imported: number
  skipped_duplicates: number
  categorised_by_rule: number
  /** Claude was sure: counted already */
  categorised_by_ai: number
  /** Claude was not sure: waiting for an answer */
  doubtful: number
  uncategorised: number
  /** rows already in that got the bank's note they were imported without */
  notes_added?: number
}

export interface ChatFieldChange {
  label: string
  before: string
  after: string
}
export interface ChatChange {
  title: string
  fields: ChatFieldChange[]
}
export interface ChatTransactionRef {
  id: number
  date_label: string
  amount_label: string
  description: string
  category: string | null
}
/** A card's `data`: the app's preview, and how a chat shows it. */
export interface ChatCardData {
  changes: ChatChange[]
  purchase: ChatTransactionRef | null
  /** what it does to this month's budget lines, before → after */
  effect_lines: string[]
  /** many rows, shown as a summary; the rows themselves on request */
  summed_up: boolean
  rows: number
  payments: number
}
/** An applied card's `result`. */
export interface ChatCardResult {
  applied_text?: string
  effect_lines?: string[]
  /** payments still waiting for an answer, when the card sorted waiting ones */
  waiting?: number
  offer?: { transaction_ids: number[]; label: string } | null
}
/** A file made in the chat, on the answer it came with (`payload.export`). */
export interface ChatExport {
  id: number
  filename: string
  rows: number
  columns: string[]
  cut_off?: boolean
  title?: string
}
export interface ChatImportCounts {
  imported: number
  skipped: number
  by_rule: number
  by_ai: number
  doubtful?: number
  uncategorised: number
  noted?: number
}
/** A question about payments Claude was not sure of (`kind: question`). */
export interface ChatQuestion {
  status: 'open' | 'answered'
  name: string
  incoming: boolean
  count: number
  total_cents: number
  examples: { date_label: string; amount_label: string; description: string; note: string }[]
  options: { category_id: number; label: string; refund: boolean }[]
  result?: string
}
/** Every row of a card (`kind: all_rows`): grouped by what changes. */
export interface ChatRowGroup {
  heading: string
  rows?: { when: string; amount: string; name: string }[]
  lines?: string[]
}

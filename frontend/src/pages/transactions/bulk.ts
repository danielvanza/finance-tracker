import { api } from '../../api'
import { describeApiError } from '../../components/apiError'
import type { AnsweredTransaction, Category, Transaction } from '../../types'
import { changesOf, type Change } from './changes'

type Patch = Parameters<typeof api.patchTransaction>[1]

/** What saving several payments did. */
export interface BulkOutcome {
  /** the payments that were saved */
  saved: AnsweredTransaction[]
  /** every payment that changed, the ones that followed an answer included */
  changes: Change[]
  /** why the others were left, one sentence each; empty when all were saved */
  problem: string
}

/** Whether Confirm can do anything for a waiting payment: it has a category or parts. */
export const canConfirm = (tx: Transaction) => tx.category_id !== null || tx.splits.length > 0

/** The patch that sorts a payment into one category; money coming in under a spending category is a refund. */
export const intoCategory = (tx: Transaction, category: Category): Patch => ({
  category_id: category.id,
  is_refund: tx.amount_cents > 0 && ['needs', 'wants', 'savings'].includes(category.type),
  confirmed: true,
})

const failures = (results: PromiseSettledResult<unknown>[]) =>
  results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')

function whyLeft(results: PromiseSettledResult<unknown>[]): string {
  const failed = failures(results)
  if (failed.length === 0) return ''
  const why = describeApiError(failed[0].reason)
  return failed.length === results.length ? `Nothing was saved. ${why}` : `${failed.length} not saved. ${why}`
}

async function patchEach(
  rows: Transaction[],
  before: Transaction[],
  patch: (tx: Transaction) => Patch,
): Promise<BulkOutcome> {
  const results = await Promise.allSettled(rows.map((tx) => api.patchTransaction(tx.id, patch(tx))))
  const saved = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  const changes = new Map(saved.flatMap((tx) => changesOf(before, tx)).map((c) => [c.was.id, c]))
  for (const now of saved) {
    const change = changes.get(now.id)
    if (change) change.now = now
  }
  return { saved, changes: [...changes.values()], problem: whyLeft(results) }
}

/** Confirms each payment with the category or parts it already has. `before` is the whole list as it was. */
export const confirmRows = (rows: Transaction[], before: Transaction[]) =>
  patchEach(rows, before, (t) =>
    t.splits.length > 0 || t.category_id === null
      ? { confirmed: true }
      : { category_id: t.category_id, confirmed: true },
  )

/** Sorts payments into one category; split ones are left alone. `before` is the whole list as it was. */
export async function categoriseRows(
  rows: Transaction[],
  before: Transaction[],
  category: Category,
): Promise<BulkOutcome> {
  const plain = rows.filter((t) => t.splits.length === 0)
  const split = rows.length - plain.length
  const outcome = await patchEach(plain, before, (t) => intoCategory(t, category))
  if (split === 0) return outcome
  const left = split === 1 ? '1 is split: change it with Split.' : `${split} are split: change those with Split.`
  return { ...outcome, problem: `${outcome.problem} ${left}`.trim() }
}

/** Deletes payments added by hand; answers why some were left, or an empty text. */
export async function deleteRows(rows: Transaction[]): Promise<{ deleted: number[]; problem: string }> {
  const results = await Promise.allSettled(rows.map((t) => api.deleteTransaction(t.id)))
  return {
    deleted: rows.filter((_, i) => results[i].status === 'fulfilled').map((t) => t.id),
    problem: whyLeft(results),
  }
}

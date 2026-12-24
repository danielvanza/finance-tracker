import { api } from '../../api'
import { changesOf, putBack, type Change } from '../../pages/transactions/changes'
import type { Transaction } from '../../types'
import { waitingFor } from './merchantData'

export interface MadeRule {
  /** how many waiting payments were sorted with it */
  sorted: number
  /** how many could not be, and still wait */
  failed: number
  /** Puts those payments back to waiting and removes the rule. */
  undo: () => Promise<unknown>
}

/**
 * One rule for a shop, by its cleaned key, and the shop's waiting payments sorted with it. Counted payments stay as
 * they are. Fails when the rule is refused; a payment that cannot be sorted is counted in `failed`.
 */
export async function createMerchantRule(
  key: string,
  categoryId: number,
  transactions: Transaction[],
): Promise<MadeRule> {
  const rule = await api.createRule({ pattern: key, category_id: categoryId })
  const waiting = waitingFor(key, transactions)
  const changes: Change[] = []
  const isSorted = (tx: Transaction) => changes.some(({ was }) => was.id === tx.id)
  for (const tx of waiting) {
    if (isSorted(tx)) continue
    try {
      const answered = await api.patchTransaction(tx.id, { category_id: categoryId, confirmed: true })
      changes.push(...changesOf(transactions, answered))
    } catch {}
  }
  return {
    sorted: changes.length,
    failed: waiting.filter((tx) => !isSorted(tx)).length,
    undo: async () => {
      await putBack(changes)
      await api.deleteRule(rule.id)
    },
  }
}

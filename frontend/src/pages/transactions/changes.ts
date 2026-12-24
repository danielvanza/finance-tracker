import { api } from '../../api'
import type { AnsweredTransaction, RestoreRow, Rule, Transaction } from '../../types'

/** One payment before and after a change. */
export interface Change {
  was: Transaction
  now: Transaction
}

/** What a saved answer changed among `before`: the payment itself and the shop's waiting payments that followed it. */
export function changesOf(before: Transaction[], answered: AnsweredTransaction): Change[] {
  const followed = new Set(answered.settled_ids)
  return before.flatMap<Change>((was) => {
    if (was.id === answered.id) return [{ was, now: answered }]
    if (!followed.has(was.id)) return []
    const { category_id, category_name } = answered
    return [{ was, now: { ...was, confirmed: true, categorised_by: 'rule', category_id, category_name } }]
  })
}

const asItWas = ({ was }: Change): RestoreRow => ({
  id: was.id,
  category_id: was.category_id,
  confirmed: was.confirmed,
  categorised_by: was.categorised_by,
  is_refund: was.is_refund,
  splits: was.splits.map((s) => ({
    category_id: s.category_id!,
    amount_cents: s.amount_cents,
    is_refund: s.is_refund,
  })),
})

const sameSorting = (a: Transaction, b: Transaction) =>
  a.confirmed === b.confirmed &&
  a.category_id === b.category_id &&
  a.splits.map((s) => `${s.category_id}:${s.amount_cents}`).join() ===
    b.splits.map((s) => `${s.category_id}:${s.amount_cents}`).join()

/** Puts payments back as they were; one that was changed again since stays as it is. Returns the ones put back. */
export async function putBack(changes: Change[]): Promise<Change[]> {
  const rows = new Map((await api.getTransactions()).map((t) => [t.id, t]))
  const untouched = changes.filter(({ was, now }) => {
    const row = rows.get(was.id)
    return row !== undefined && sameSorting(row, now)
  })
  if (untouched.length > 0) await api.restoreTransactions(untouched.map((c) => asItWas(c)))
  return untouched
}

/** The way back for the rule an answer just made, or gave another category, given the rules `before` it. */
export async function ruleUndo(before: Rule[]): Promise<() => Promise<unknown>> {
  const known = new Map(before.map((rule) => [rule.id, rule.category_id]))
  const after = await api.getRules()
  return () =>
    Promise.all(
      after
        .filter((rule) => known.get(rule.id) !== rule.category_id)
        .map((rule) => {
          const category_id = known.get(rule.id)
          return category_id === undefined ? api.deleteRule(rule.id) : api.patchRule(rule.id, { category_id })
        }),
    )
}

const andMore = (n: number) => (n > 0 ? `, with ${n} more` : '')

/** What Undo says: whose payments went back (`own` changed by hand, the rest followed), and how many stayed changed. */
export function undoneLine(who: string, own: number, back: number, stayed: number): string {
  if (back === 0) return `Nothing was undone: ${who} changed again since.`
  const put = `Put ${who} back${andMore(back - own)}.`
  if (stayed === 0) return put
  return `${put} ${stayed} changed again since, so ${stayed === 1 ? 'it stays as it is' : 'they stay as they are'}.`
}

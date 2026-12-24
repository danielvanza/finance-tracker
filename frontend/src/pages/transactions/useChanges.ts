import { useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../../api'
import { describeApiError } from '../../components/apiError'
import { merchantFor } from '../../components/merchants'
import { useNotice } from '../../components/notice/useNotice'
import type { Transaction } from '../../types'
import { putBack, undoneLine, type Change } from './changes'

/** The two lists of payments this page reads: every one, and the ones to sort. */
export const ALL = { queryKey: ['transactions', 'all'], queryFn: () => api.getTransactions() }
export const WAITING = {
  queryKey: ['transactions', 'to-review'],
  queryFn: () => api.getTransactions({ confirmed: 'false' }),
}

/** A payment's shop or person, short enough for one line. */
export const shopOf = (tx: Transaction) => merchantFor(tx.description).name

/** What a finished change says and can take back. */
export interface Told {
  /** "Moved Lidl to Clothing." */
  text: string
  /** whose payments Undo puts back: "Lidl", "2 payments" */
  who: string
  changes: Change[]
  /** how many were changed by hand; the rest followed */
  own: number
  /** offer to always ask about this payment's shop */
  ask?: Transaction
  /** takes back the rule the answer made; null when that is not possible */
  rule?: (() => Promise<unknown>) | null
  /** hears how many payments Undo put back */
  onBack?: (n: number) => void
}

const RULE_STAYS = ' The shop rule stays: remove it under Rules in Plan.'

async function takeRuleBack({ rule }: Told): Promise<string> {
  if (rule === undefined) return ''
  try {
    if (rule === null) return RULE_STAYS
    await rule()
    return ' The shop rule is gone too.'
  } catch {
    return RULE_STAYS
  }
}

function useAlwaysAsk() {
  const notify = useNotice()
  const navigate = useNavigate()
  return useCallback(
    async (tx: Transaction) => {
      try {
        const { removed_rules } = await api.alwaysAsk(tx.id)
        const gone = removed_rules.length > 0 ? ` The rule “${removed_rules.join('”, “')}” is gone.` : ''
        notify({
          text: `From now on you are asked about each payment at ${shopOf(tx)}.${gone}`,
          action: { label: 'See Rules in Plan', run: () => navigate('/setup#rules') },
        })
      } catch (e) {
        notify({ text: `Not saved. ${describeApiError(e)}`, tone: 'error' })
      }
    },
    [notify, navigate],
  )
}

/**
 * For a change to payments: `paint` shows the changed rows in the lists at once, `refresh` reads the lists and the next
 * question again (done when the question is there), `tell` says the change with Undo and returns that undo.
 */
export function useChanges() {
  const qc = useQueryClient()
  const notify = useNotice()
  const alwaysAsk = useAlwaysAsk()

  const paint = useCallback(
    (rows: Transaction[]) => {
      const changed = new Map(rows.map((tx) => [tx.id, tx]))
      qc.setQueryData<Transaction[]>(ALL.queryKey, (list) => list?.map((tx) => changed.get(tx.id) ?? tx))
      qc.setQueryData<Transaction[]>(
        WAITING.queryKey,
        (list) => list && [...list.filter((tx) => !changed.has(tx.id)), ...rows.filter((tx) => !tx.confirmed)],
      )
    },
    [qc],
  )
  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ['transactions'] })
    return qc.invalidateQueries({ queryKey: ['review'] })
  }, [qc])

  const tell = useCallback(
    (told: Told) => {
      const { text, who, changes, own, ask } = told
      const undo = async () => {
        const back = await putBack(changes)
        paint(back.map((c) => c.was))
        void refresh()
        told.onBack?.(back.length)
        const rule = back.length > 0 ? await takeRuleBack(told) : ''
        return undoneLine(who, own, back.length, changes.length - back.length) + rule
      }
      const followed = changes.length - own
      notify({
        text: `${text}${followed > 0 ? ` ${followed} more followed.` : ''}${ask ? ' Ask about every payment there?' : ''}`,
        undo,
        action: ask && { label: 'Always ask', run: () => void alwaysAsk(ask) },
      })
      return undo
    },
    [notify, paint, refresh, alwaysAsk],
  )

  return useMemo(() => ({ paint, refresh, tell }), [paint, refresh, tell])
}

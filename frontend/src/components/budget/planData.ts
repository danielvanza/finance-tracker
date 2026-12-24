import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api'
import type { Pace } from '../../types'
import { describeApiError } from '../apiError'
import { useNotice } from '../notice/useNotice'
import { aimsOf, clashes, shiftMonth, type NoteChange } from './plan'

export type { Pace } from '../../types'

const paceOf = (month: string) => ({ queryKey: ['pace', month], queryFn: () => api.getPace(month) })
const budgetOf = (month: string) => ({ queryKey: ['budget', month], queryFn: () => api.getBudget(month) })
const notesOf = (month: string) => ({ queryKey: ['plan-notes', month], queryFn: () => api.getPlanNotes(month) })
const historyOf = (month: string) => [-1, -2, -3].map((k) => shiftMonth(month, k))

/** The pace of the running month, which says which month that is. */
export const usePace = () => useQuery({ queryKey: ['pace', 'current'], queryFn: () => api.getPace() })

/**
 * Everything Plan shows for the running month, or for the next one when `ahead`: `data` once all of it is there,
 * `failed` the calls that failed with nothing to show for them; `aims` is null when the target split did not load.
 */
export function usePlanMonth(pace: Pace, ahead: boolean) {
  const month = ahead ? shiftMonth(pace.current_month, 1) : pace.current_month
  const last = shiftMonth(month, -1)
  const history = historyOf(month)
  const finished = new Set(history.filter((m) => !pace.behind_months.includes(m)))
  const lastFinished = !ahead && finished.has(last)

  const aheadPace = useQuery({ ...paceOf(month), enabled: ahead })
  const budgets = useQueries({ queries: [month, ...history].map((m) => budgetOf(m)) })
  const notes = useQuery(notesOf(month))
  const income = useQuery({
    queryKey: ['dashboard', last],
    queryFn: () => api.getDashboard(last),
    enabled: lastFinished,
  })
  const { data: categories } = useQuery({ queryKey: ['categories'], queryFn: api.getCategories })
  const settings = useQuery({ queryKey: ['settings'], queryFn: api.getSettings })
  const period = ahead ? aheadPace.data : pace
  const [thisBudget, ...past] = budgets.map((b) => b.data)
  const pastBudgets = past.filter((b) => b !== undefined)
  const complete = pastBudgets.length === history.length && !income.isLoading && !settings.isLoading
  const data =
    complete && thisBudget && period && notes.data
      ? {
          thisBudget,
          lastBudget: pastBudgets[0],
          finishedBudgets: pastBudgets.filter((_, i) => finished.has(history[i])),
          period,
          notes: notes.data,
          income: lastFinished ? (income.data?.total_income_cents ?? null) : null,
        }
      : null
  return {
    month,
    last,
    lastFinished,
    categories: categories ?? [],
    incomeFailed: income.isError && !income.data,
    aims: settings.data ? aimsOf(settings.data.target_split) : null,
    failed: [aheadPace, notes, ...budgets].filter((q) => q.isError && !q.data),
    data,
  }
}

/** Fetches what Plan needs for a month before it is shown; false (and a line that says why) when that failed. */
export function useOpenMonth() {
  const qc = useQueryClient()
  const notify = useNotice()
  return async (month: string, ahead: boolean) => {
    try {
      await Promise.all([
        ...(ahead ? [qc.ensureQueryData(paceOf(month))] : []),
        qc.ensureQueryData(notesOf(month)),
        ...[month, ...historyOf(month)].map((m) => qc.ensureQueryData(budgetOf(m))),
      ])
      return true
    } catch (e) {
      notify({ text: describeApiError(e), tone: 'error' })
      return false
    }
  }
}

export interface PlanChanges {
  amounts: { id: number; cents: number }[]
  notes: NoteChange[]
}

/**
 * Saves amounts and notes. It answers how many `months` an amount reached, the notes `left` because they were changed
 * elsewhere, and the `error` to show when some or all failed ('' when none did).
 */
export function useSavePlan(month: string) {
  const qc = useQueryClient()
  const send = async ({ amounts, notes }: PlanChanges) => {
    const savedNow = notes.length > 0 ? await qc.fetchQuery({ ...notesOf(month), staleTime: 0 }) : []
    const left = notes.filter((n) => clashes(savedNow, n))
    const mine = notes.filter((n) => !left.includes(n))
    const results = await Promise.allSettled([
      ...amounts.map(async (a) => (await api.patchBudget(a.id, a.cents)).months_changed ?? 0),
      ...mine.map(async (n) => {
        await api.putPlanNote({ month: n.month, category_id: n.category_id, text: n.text })
        return 0
      }),
    ])
    void qc.invalidateQueries({ queryKey: ['dashboard'] })
    void qc.invalidateQueries({ queryKey: ['pace'] })
    await Promise.all(['budget', 'plan-notes'].map((key) => qc.invalidateQueries({ queryKey: [key] })))
    const failures = results.filter((r) => r.status === 'rejected')
    const months = Math.max(0, ...results.map((r) => (r.status === 'fulfilled' ? r.value : 0)))
    if (failures.length === 0) return { months, left, error: '' }
    const why = describeApiError(failures[0].reason)
    const done = results.length - failures.length
    return {
      months,
      left,
      error: done > 0 ? `${done} of ${results.length} saved. The rest is still here: ${why}` : `Not saved: ${why}`,
    }
  }
  return (changes: PlanChanges) =>
    send(changes).catch((error: unknown) => ({ months: 0, left: [], error: `Not saved: ${describeApiError(error)}` }))
}

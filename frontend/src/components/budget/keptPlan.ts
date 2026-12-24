export interface NoteDraft {
  text: string
  /** The saved note when typing began: another one by now means it was changed elsewhere. */
  base: string
}

/** What is typed in Plan and not saved yet. */
export interface KeptPlan {
  /** The financial month that was running while it was typed ('YYYY-MM'). */
  current: string
  ahead: boolean
  amounts: Record<number, string>
  notes: Record<string, NoteDraft>
  opened: Record<string, boolean>
}

const STORE = 'finances.plan-drafts'

/** What was left unsaved on this device in this visit, or null when there is nothing for the current month. */
export function readKept(current: string): KeptPlan | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as KeptPlan | null
    return kept?.current === current ? kept : null
  } catch {
    return null
  }
}

/** Keeps the unsaved plan until the browser tab closes; without any amount or note it forgets the last one. */
export function keepPlan(plan: KeptPlan) {
  try {
    if (Object.keys(plan.amounts).length + Object.keys(plan.notes).length === 0) sessionStorage.removeItem(STORE)
    else sessionStorage.setItem(STORE, JSON.stringify(plan))
  } catch {}
}

/** The amounts typed while a save of `sent` ran: what is left to save after it. */
export const typedSince = (now: Record<number, string>, sent: Record<number, string>): Record<number, string> =>
  Object.fromEntries(Object.entries(now).filter(([id, raw]) => raw !== sent[Number(id)]))

/** The notes left to save after a save of `sent`: typed on since, or in `left` because they were not saved. */
export const notesSince = (
  now: Record<string, NoteDraft>,
  sent: Record<string, NoteDraft>,
  left: Set<string>,
): Record<string, NoteDraft> =>
  Object.fromEntries(
    Object.entries(now)
      .filter(([key, note]) => left.has(key) || note.text !== sent[key]?.text)
      .map(([key, note]) => [key, !left.has(key) && sent[key] ? { ...note, base: sent[key].text.trim() } : note]),
  )

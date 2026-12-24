import type { DashboardSummary } from '../../types'

export interface Mover {
  id: number
  name: string
  now: number
  avg: number
  /** cents against the average, negative when lower */
  delta: number
  /** whole percent of the average; null when nothing was spent on average */
  pct: number | null
}

interface MonthRow {
  month: string
  hasData: boolean
  finished: boolean
}

const EARLIER_MONTHS = 3
const SHOWN = 4
const SMALL_CENTS = 2000
const MIN_SHARE = 0.15

/** Up to three finished months with spending before the picked one; none when the picked month is unfinished. */
export function earlierMonths(rows: MonthRow[], month: string): string[] {
  const picked = rows.find((r) => r.month === month)
  if (!picked || !picked.hasData || !picked.finished) return []
  return rows
    .filter((r) => r.month < month && r.hasData && r.finished)
    .slice(-EARLIER_MONTHS)
    .map((r) => r.month)
}

/** The categories furthest from their own average of the earlier months, biggest euro change first. */
export function findMovers(current: DashboardSummary, earlier: DashboardSummary[]): Mover[] {
  if (earlier.length === 0) return []
  const names = new Map<number, string>()
  for (const s of [...earlier, current]) for (const c of s.category_breakdown) names.set(c.category_id, c.category_name)
  const actual = (s: DashboardSummary, id: number) =>
    s.category_breakdown.find((c) => c.category_id === id)?.actual_cents ?? 0

  const movers: Mover[] = []
  for (const [id, name] of names) {
    const avg = Math.round(earlier.reduce((sum, s) => sum + actual(s, id), 0) / earlier.length)
    const now = actual(current, id)
    const delta = now - avg
    const share = avg > 0 ? Math.abs(delta) / avg : null
    if (Math.max(avg, now) < SMALL_CENTS || (share !== null && share < MIN_SHARE)) continue
    movers.push({ id, name, now, avg, delta, pct: share === null ? null : Math.round(share * 100) })
  }
  return movers.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, SHOWN)
}

/** The biggest change first, then the biggest one the other way. */
export function moversHeadline(movers: Mover[]) {
  const says = (m: Mover) => `${m.name} ${m.delta < 0 ? 'fell' : 'rose'} the most`
  const first = movers[0]
  if (!first) return ''
  const other = movers.find((m) => m.delta < 0 !== first.delta < 0)
  return `${says(first)}${other ? `, and ${says(other)}` : ''}.`
}

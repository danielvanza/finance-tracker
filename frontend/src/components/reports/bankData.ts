import type { Pace } from '../../types'
import { CATCHUP_DAYS } from '../../pages/import/catchup'
import { daysBefore } from '../../pages/import/freshness'

/** Whether the month shown is over and the bank files reach its end: only then can it be compared. */
export const isFinished = (p: Pace) => p.month < p.current_month && !p.behind_months.includes(p.month)

/** The last day the bank files hold, when they stop before yesterday in a month that is not finished; else null. */
export function stopsOn(p: Pace): string | null {
  if (isFinished(p) || p.data_through === null) return null
  return daysBefore(p.data_through, p.today) > 1 ? p.data_through : null
}

/** Whether the bank files say too little about the month shown to draw a conclusion from it. */
export const tooLittle = (p: Pace) => {
  const last = stopsOn(p)
  return p.status !== 'ok' || (last !== null && daysBefore(last, p.today) >= CATCHUP_DAYS)
}

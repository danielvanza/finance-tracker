import { ChevronLeft, ChevronRight } from 'lucide-react'
import { shiftMonth } from '../../components/budget/plan'

/** The period being shown, with the arrows to the month before and after it. */
export default function MonthBar({
  period,
  day,
  month,
  current,
  onGo,
}: {
  period: string
  /** "day 14 of 31", in the current month. */
  day?: string
  month: string
  /** The current month, which is the last one to go to; undefined while it is not known. */
  current: string | undefined
  onGo: (month: string) => void
}) {
  return (
    <div className="ov-bar" data-tour="month">
      <span className="ov-period">
        {period}
        {day && <span className="ov-day"> · {day}</span>}
      </span>
      <div className="ov-nav">
        <button
          type="button"
          className="btn btn-icon"
          aria-label="Previous month"
          onClick={() => onGo(shiftMonth(month, -1))}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn btn-icon"
          aria-label="Next month"
          disabled={current !== undefined && month >= current}
          onClick={() => onGo(shiftMonth(month, 1))}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

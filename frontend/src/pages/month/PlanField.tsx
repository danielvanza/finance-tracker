import { useState } from 'react'
import { api } from '../../api'
import { describeApiError } from '../../components/apiError'
import { useNotice } from '../../components/notice/useNotice'
import { AMOUNT_HELP, centsToInputString, formatCents, parseToCents } from '../../money'
import { plural } from '../../plural'
import type { BudgetRow } from '../../types'

const savedLine = (name: string, monthsAfter: number) =>
  monthsAfter === 0
    ? `Plan for ${name} saved.`
    : `Plan for ${name} saved, also for the ${monthsAfter === 1 ? 'month' : plural(monthsAfter, 'month')} after it.`

function usePlan(row: BudgetRow, onSaved: () => Promise<unknown>) {
  const notify = useNotice()
  const [saved, setSaved] = useState(row.planned_amount_cents)
  const [text, setText] = useState(centsToInputString(saved))
  const [problem, setProblem] = useState<{ text: string; canRetry: boolean } | null>(null)

  const put = async (cents: number) => {
    const { months_changed: months } = await api.patchBudget(row.id, cents)
    setSaved(cents)
    return months
  }
  const save = async () => {
    const cents = parseToCents(text)
    setProblem(cents === null ? { text: AMOUNT_HELP, canRetry: false } : null)
    if (cents === null || cents === saved) return
    try {
      const months = await put(cents)
      const undo = async () => {
        const putBack = await put(saved)
        setText(centsToInputString(saved))
        await onSaved()
        if (putBack > months) return 'Undone. Later months with that same amount changed too: check them in Plan.'
      }
      notify({ text: savedLine(row.category_name, months - 1), undo })
      void onSaved()
    } catch (e) {
      const still = `The plan is still ${formatCents(saved)}.`
      setProblem({ text: `Not saved. ${describeApiError(e)} ${still}`, canRetry: true })
    }
  }
  const type = (typed: string) => {
    setText(typed)
    setProblem(null)
  }
  return { text, type, save, problem }
}

/** One category's planned amount for one month. It saves on leaving the field; what went wrong stands under it. */
export default function PlanField({ row, onSaved }: { row: BudgetRow; onSaved: () => Promise<unknown> }) {
  const { text, type, save, problem } = usePlan(row, onSaved)
  const id = `plan-${row.id}`
  return (
    <div className="cat-fields">
      <div className="form-row">
        <label className="lab" htmlFor={id}>
          Planned
        </label>
        <input
          id={id}
          className="field field-num"
          inputMode="decimal"
          autoComplete="off"
          value={text}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${id}-problem` : undefined}
          onChange={(e) => type(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </div>
      {problem && (
        <div className="cat-problem" role="alert">
          <p id={`${id}-problem`}>{problem.text}</p>
          {problem.canRetry && (
            <button type="button" className="btn btn-sm" onClick={() => void save()}>
              Try again
            </button>
          )}
        </div>
      )}
    </div>
  )
}

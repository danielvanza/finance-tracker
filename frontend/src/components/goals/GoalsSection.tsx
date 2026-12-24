import '../../styles/goals.css'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import ErrorBanner from '../ErrorBanner'
import { describeApiError } from '../apiError'
import { useNotice } from '../notice/useNotice'
import { goalsApi } from './api'
import GoalList from './GoalList'
import GoalSheet from './GoalSheet'
import { useGoalChanges } from './useGoalChanges'
import type { Goal, GoalInput } from './types'

/**
 * Savings goals for Trends: `<GoalsSection />` inside `.trends-grid`. It fetches and saves by itself
 * (GET and PUT /api/goals) and renders its own `<section className="section" id="goals">` with a heading.
 */
export default function GoalsSection() {
  const { data, error, refetch } = useQuery({ queryKey: ['goals'], queryFn: goalsApi.getGoals })
  const changes = useGoalChanges()
  const notify = useNotice()
  const [editing, setEditing] = useState<Goal | 'new' | null>(null)
  const [removals, setRemovals] = useState(0)
  const add = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (removals > 0) add.current?.focus()
  }, [removals])

  const close = () => setEditing(null)
  const edited = editing === 'new' ? null : editing

  const save = async (input: GoalInput) => {
    if (edited && !(await changes.edit(edited, input))) return 'This goal was removed in the meantime.'
    if (!edited) await changes.add(input)
    close()
    return ''
  }

  const remove = async (goal: Goal) => {
    const undo = await changes.remove(goal)
    close()
    setRemovals((n) => n + 1)
    notify({ text: `${goal.name} removed.`, undo })
    return ''
  }

  const taken = new Set(data?.goals.map((g) => g.category_id))
  const free = data?.savings_categories.filter((c) => !taken.has(c.id) || c.id === edited?.category_id) ?? []
  const canAdd = !!data && data.goals.length < data.max_goals && data.savings_categories.some((c) => !taken.has(c.id))

  return (
    <section className="section" id="goals">
      <div className="goals-head">
        <h2>Savings goals</h2>
        {canAdd && (
          <button ref={add} type="button" className="btn btn-sm" onClick={() => setEditing('new')}>
            Add a goal
          </button>
        )}
      </div>
      {error && (
        <ErrorBanner
          title={data ? 'These figures are from before' : undefined}
          message={describeApiError(error)}
          onRetry={() => void refetch()}
        />
      )}
      {data && <GoalList data={data} canAdd={canAdd} onOpen={setEditing} />}
      {!data && !error && (
        <span className="skeleton goals-skeleton" aria-busy="true" aria-label="Loading savings goals" />
      )}
      {data && editing && (
        <GoalSheet
          goal={edited ?? undefined}
          categories={free}
          currentMonth={data.current_month}
          onClose={close}
          onSave={save}
          onRemove={edited ? () => remove(edited) : undefined}
        />
      )}
    </section>
  )
}

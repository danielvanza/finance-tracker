import { useQueryClient } from '@tanstack/react-query'
import { goalsApi } from './api'
import type { Goal, GoalInput } from './types'

const toInput = (g: Goal): GoalInput => ({
  name: g.name,
  category_id: g.category_id,
  target_cents: g.target_cents,
  start_cents: g.start_cents,
  by: g.by,
  started: g.started,
})

const placeOf = (goals: GoalInput[], goal: Goal) => goals.findIndex((g) => g.category_id === goal.category_id)

/**
 * Adding, editing and removing one goal. Each reads the goals first, so a goal the other person changed in the meantime
 * stays as they left it.
 */
export function useGoalChanges() {
  const qc = useQueryClient()

  const change = async (apply: (goals: GoalInput[]) => GoalInput[] | null) => {
    const fresh = await goalsApi.getGoals()
    const next = apply(fresh.goals.map((g) => toInput(g)))
    qc.setQueryData(['goals'], next ? await goalsApi.putGoals(next) : fresh)
    return next !== null
  }

  return {
    add: (input: GoalInput) => change((goals) => [...goals, input]),
    /** Answers false when the goal is no longer there. */
    edit: (goal: Goal, input: GoalInput) =>
      change((goals) => {
        const at = placeOf(goals, goal)
        return at === -1 ? null : goals.with(at, input)
      }),
    /** Answers the function that puts the goal back in its place, with the start it had. */
    remove: async (goal: Goal) => {
      let at = 0
      await change((goals) => {
        at = placeOf(goals, goal)
        return at === -1 ? null : goals.toSpliced(at, 1)
      })
      return () => change((goals) => goals.toSpliced(at === -1 ? goals.length : at, 0, toInput(goal)))
    },
  }
}

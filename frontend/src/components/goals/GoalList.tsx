import { Link } from 'react-router-dom'
import { formatEuros } from '../../money'
import { describeGoal } from './describe'
import type { Goal, GoalsResponse } from './types'

const percent = (cents: number, of: number) => Math.max(0, Math.min(100, (cents / of) * 100))

function Row({ goal, onOpen }: { goal: Goal; onOpen: () => void }) {
  return (
    <li className="goal">
      <button type="button" className="goal-btn" aria-haspopup="dialog" onClick={onOpen}>
        <span className="goal-top">
          <span className="goal-name">{goal.name}</span>
          <span className="goal-amount num">
            {formatEuros(goal.saved_cents)}
            <small> of {formatEuros(goal.target_cents)}</small>
          </span>
        </span>
        <span className="meter" aria-hidden="true">
          <i style={{ width: `${percent(goal.saved_cents, goal.target_cents)}%` }} />
          {goal.tick_pct !== null && <b style={{ left: `${goal.tick_pct}%` }} />}
        </span>
        <span className="goal-says">{describeGoal(goal).says}</span>
      </button>
    </li>
  )
}

function whyNoMore({ goals, savings_categories: categories, max_goals: max }: GoalsResponse) {
  if (goals.length >= max) return `${max} goals is the most.`
  if (categories.length > 0) return 'Every savings category has a goal.'
  return (
    <>
      To add a goal, first make a savings category under <Link to="/setup#categories">Categories in Plan</Link>.
    </>
  )
}

/** The goals, or an invitation to make the first one; `canAdd` false says why there can be no more. */
export default function GoalList({
  data,
  canAdd,
  onOpen,
}: {
  data: GoalsResponse
  canAdd: boolean
  onOpen: (goal: Goal) => void
}) {
  const limit = !canAdd && <p className="goal-hint">{whyNoMore(data)}</p>
  if (data.goals.length === 0)
    return (
      <div className="panel goal-empty">
        <p>No goals yet. Give money you are setting aside a name and a target, and it shows how long it will take.</p>
        {limit}
      </div>
    )
  return (
    <div className="panel goals-panel">
      <ul className="goals-list">
        {data.goals.map((g) => (
          <Row key={g.category_id} goal={g} onOpen={() => onOpen(g)} />
        ))}
      </ul>
      {limit && <div className="goals-foot">{limit}</div>}
    </div>
  )
}

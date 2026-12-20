import { apiFetch, BASE } from '../../api'
import type { GoalInput, GoalsResponse } from './types'

export const goalsApi = {
  getGoals: (): Promise<GoalsResponse> => apiFetch(`${BASE}/goals`),

  putGoals: (goals: GoalInput[]): Promise<GoalsResponse> =>
    apiFetch(`${BASE}/goals`, { method: 'PUT', body: { goals } }),
}

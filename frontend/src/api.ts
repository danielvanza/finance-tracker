export const BASE = `${import.meta.env.BASE_URL}api`
/** The chat: the bot kit's HTTP API (botkit SPEC §9), reached through bot-kit's own client. */
export const CHAT_BASE = `${BASE}/chat`
/** A file made in the chat (`payload.export`), served as a download. */
export const exportUrl = (id: number) => `${BASE}/exports/${id}`

export class ApiError extends Error {
  readonly status: number
  readonly detail: string | null
  constructor(status: number, message: string, detail: string | null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

let wrote = () => {}
/** Calls `tell` after every successful change made through `apiFetch`, before the caller hears of it. */
export const onWrite = (tell: () => void) => {
  wrote = tell
}

export async function apiFetch<T>(
  pathTemplate: string,
  opts: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown } = {},
): Promise<T> {
  try {
    const init: RequestInit = { method: opts.method ?? 'GET' }
    if (opts.body !== undefined) {
      // the browser sets the multipart boundary, so no Content-Type here: https://developer.mozilla.org/en-US/docs/Web/API/XMLHttpRequest_API/Using_FormData_Objects
      if (opts.body instanceof FormData) {
        init.body = opts.body
      } else {
        init.headers = { 'Content-Type': 'application/json' }
        init.body = JSON.stringify(opts.body)
      }
    }
    const res = await fetch(pathTemplate, init)
    if (!res.ok) {
      let detail: string | null = null
      try {
        const data = await res.json()
        if (data && typeof data.detail === 'string') detail = data.detail
      } catch {}
      throw new ApiError(res.status, detail ?? (res.statusText || `Request failed (${res.status})`), detail)
    }
    const answer = (await res.json()) as T
    if (init.method !== 'GET') wrote()
    return answer
  } catch (e) {
    if (e instanceof ApiError) throw e
    if (e instanceof SyntaxError) throw new ApiError(401, 'Signed out', null)
    throw new ApiError(0, 'Network error', null)
  }
}

export const api = {
  getDashboard: (month: string): Promise<import('./types').DashboardSummary> =>
    apiFetch(`${BASE}/dashboard/summary?month=${month}`, { method: 'GET' }),

  getPace: (month?: string): Promise<import('./types').Pace> => {
    const q = month ? `month=${month}` : ''
    return apiFetch(`${BASE}/dashboard/pace${q ? '?' + q : ''}`, { method: 'GET' })
  },

  getTrends: (months: number, endMonth: string): Promise<import('./types').DashboardTrends> =>
    apiFetch(`${BASE}/dashboard/trends?months=${months}&end_month=${endMonth}`, { method: 'GET' }),

  previewImport: (file: File): Promise<import('./types').ImportPreviewResponse> => {
    const fd = new FormData()
    fd.append('file', file)
    return apiFetch(`${BASE}/import/preview`, { method: 'POST', body: fd })
  },

  confirmImport: (file: File): Promise<import('./types').ImportConfirmResponse> => {
    const fd = new FormData()
    fd.append('file', file)
    return apiFetch(`${BASE}/import/confirm`, { method: 'POST', body: fd })
  },

  getTransactions: (params: Record<string, string> = {}): Promise<import('./types').Transaction[]> => {
    const q = new URLSearchParams(params).toString()
    return apiFetch(`${BASE}/transactions${q ? '?' + q : ''}`, { method: 'GET' })
  },

  getNextReview: (skipIds: number[] = []): Promise<import('./types').ReviewTransaction | null> => {
    const params = skipIds.length > 0 ? '?' + skipIds.map((id) => `skip_ids=${id}`).join('&') : ''
    return apiFetch(`${BASE}/transactions/review${params}`, { method: 'GET' })
  },

  patchTransaction: (
    id: number,
    body: Partial<Omit<import('./types').Transaction, 'splits'>> & {
      splits?: import('./types').SplitInput[]
      remember?: boolean
    },
  ): Promise<import('./types').AnsweredTransaction> =>
    apiFetch(`${BASE}/transactions/${id}`, {
      method: 'PATCH',
      body,
    }),

  restoreTransactions: (rows: import('./types').RestoreRow[]): Promise<{ restored: number }> =>
    apiFetch(`${BASE}/transactions/restore`, { method: 'PUT', body: { rows } }),

  setCountsIn: (id: number, month: string | null) =>
    apiFetch(`${BASE}/transactions/${id}/counts-in`, {
      method: 'PUT',
      body: { month },
    }),

  createTransaction: (body: {
    date: string
    amount_cents: number
    description: string
    category_id: number
    is_refund?: boolean
  }): Promise<import('./types').Transaction> =>
    apiFetch(`${BASE}/transactions`, {
      method: 'POST',
      body,
    }),

  deleteTransaction: (id: number) => apiFetch(`${BASE}/transactions/${id}`, { method: 'DELETE' }),

  getSetAsides: (month?: string): Promise<import('./types').SetAsides> => {
    const q = month ? `month=${month}` : ''
    return apiFetch(`${BASE}/set-asides${q ? '?' + q : ''}`, { method: 'GET' })
  },

  createSetAside: (body: {
    name: string
    amount_cents: number
    due_month: string
    every_months: number | null
  }): Promise<import('./types').SetAsides> => apiFetch(`${BASE}/set-asides`, { method: 'POST', body }),

  patchSetAside: (
    id: number,
    body: { name?: string; amount_cents?: number; due_month?: string; every_months?: number | null },
  ): Promise<import('./types').SetAsides> => apiFetch(`${BASE}/set-asides/${id}`, { method: 'PATCH', body }),

  deleteSetAside: (id: number): Promise<import('./types').SetAsides> =>
    apiFetch(`${BASE}/set-asides/${id}`, { method: 'DELETE' }),

  paySetAside: (id: number, transactionId: number): Promise<import('./types').SetAsides> =>
    apiFetch(`${BASE}/set-asides/${id}/payments`, { method: 'POST', body: { transaction_id: transactionId } }),

  unpaySetAside: (id: number, transactionId: number): Promise<import('./types').SetAsides> =>
    apiFetch(`${BASE}/set-asides/${id}/payments/${transactionId}`, { method: 'DELETE' }),

  ignoreBill: (key: string) => apiFetch(`${BASE}/recurring/ignored`, { method: 'POST', body: { key } }),

  countBillAgain: (key: string) =>
    apiFetch(`${BASE}/recurring/ignored/${encodeURIComponent(key)}`, { method: 'DELETE' }),

  getCategories: (): Promise<import('./types').Category[]> => apiFetch(`${BASE}/categories`, { method: 'GET' }),

  getBudget: (month: string): Promise<import('./types').BudgetRow[]> =>
    apiFetch(`${BASE}/budget?month=${month}`, { method: 'GET' }),

  patchBudget: (id: number, planned_amount_cents: number): Promise<import('./types').SavedPlan> =>
    apiFetch(`${BASE}/budget/${id}`, {
      method: 'PATCH',
      body: { planned_amount_cents },
    }),

  getPlanNotes: (month: string): Promise<import('./types').PlanNote[]> =>
    apiFetch(`${BASE}/plan-notes?month=${month}`, { method: 'GET' }),

  putPlanNote: (note: import('./types').PlanNote) => apiFetch(`${BASE}/plan-notes`, { method: 'PUT', body: note }),

  patchCategory: (id: number, body: { type?: string; name?: string; force?: boolean }) =>
    apiFetch(`${BASE}/categories/${id}`, {
      method: 'PATCH',
      body,
    }),

  createCategory: (body: { name: string; type: string; sort_order?: number }) =>
    apiFetch(`${BASE}/categories`, {
      method: 'POST',
      body,
    }),

  deleteCategory: (id: number) => apiFetch(`${BASE}/categories/${id}`, { method: 'DELETE' }),

  reorderCategories: (categoryIds: number[]) =>
    apiFetch(`${BASE}/categories/reorder`, {
      method: 'PATCH',
      body: { category_ids: categoryIds },
    }),

  getRules: (): Promise<import('./types').Rule[]> => apiFetch(`${BASE}/rules`, { method: 'GET' }),

  createRule: (body: { pattern: string; category_id: number }): Promise<import('./types').Rule> =>
    apiFetch(`${BASE}/rules`, {
      method: 'POST',
      body,
    }),

  patchRule: (id: number, body: { pattern?: string; category_id?: number }): Promise<import('./types').Rule> =>
    apiFetch(`${BASE}/rules/${id}`, { method: 'PATCH', body }),

  deleteRule: (id: number) => apiFetch(`${BASE}/rules/${id}`, { method: 'DELETE' }),

  getAskShops: (): Promise<import('./types').AskShop[]> => apiFetch(`${BASE}/rules/ask-shops`, { method: 'GET' }),

  alwaysAsk: (transactionId: number): Promise<{ pattern: string; removed_rules: string[] }> =>
    apiFetch(`${BASE}/rules/ask-shops`, { method: 'POST', body: { transaction_id: transactionId } }),

  deleteAskShop: (pattern: string) =>
    apiFetch(`${BASE}/rules/ask-shops?pattern=${encodeURIComponent(pattern)}`, { method: 'DELETE' }),

  getSettings: (): Promise<import('./types').SettingsMap> => apiFetch(`${BASE}/settings`, { method: 'GET' }),

  patchSetting: (key: string, value: string) =>
    apiFetch(`${BASE}/settings/${key}`, {
      method: 'PATCH',
      body: { value },
    }),

  getMonthStarts: (): Promise<import('./types').MonthStart[]> =>
    apiFetch(`${BASE}/settings/month-starts`, { method: 'GET' }),

  setMonthStart: (year: number, month: number, startDate: string): Promise<import('./types').MonthStart[]> =>
    apiFetch(`${BASE}/settings/month-starts/${year}/${month}`, { method: 'PUT', body: { start_date: startDate } }),

  clearMonthStart: (year: number, month: number): Promise<import('./types').MonthStart[]> =>
    apiFetch(`${BASE}/settings/month-starts/${year}/${month}`, { method: 'DELETE' }),

  getTour: (): Promise<{ seen: boolean }> => apiFetch(`${BASE}/tour`, { method: 'GET' }),

  markTourSeen: (): Promise<{ seen: boolean }> => apiFetch(`${BASE}/tour`, { method: 'PUT' }),
}

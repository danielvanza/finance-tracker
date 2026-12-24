export const monthName = (label: string, month: 'short' | 'long') =>
  new Date(`${label}-15T12:00:00`).toLocaleDateString('en-GB', { month })

/** "August", "August and September", "June, July and August". */
export function nameList(labels: string[]) {
  const names = labels.map((l) => monthName(l, 'long'))
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

/** The address of a category's payments in one financial month: its label, or "1" for this month. */
export const paymentsOf = (categoryId: number, month: string) => `/transactions?category=${categoryId}&month=${month}`

/** The financial month in the address (`?month=2026-12`), or undefined when it names none. */
export const monthIn = (params: URLSearchParams) => /^\d{4}-(?:0[1-9]|1[0-2])$/u.exec(params.get('month') ?? '')?.[0]

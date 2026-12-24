import type { SetAside, Transaction } from '../../types'
import { formatEuros } from '../../money'

const monthWord = (label: string) =>
  new Date(`${label}-15T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

/** What a set-aside is for and how far it is; its payment is said on a line of its own. */
export function aboutBill(bill: SetAside) {
  const parts = [`${formatEuros(bill.amount_cents)} due ${monthWord(bill.due_month)}`]
  if (bill.every_months) parts.push(bill.every_months === 12 ? 'every year' : `every ${bill.every_months} months`)
  if (bill.over) parts.push('its month has passed')
  else if (!bill.payment)
    parts.push(`${formatEuros(bill.monthly_cents)} this month`, `${formatEuros(bill.saved_cents)} set aside so far`)
  return parts.join(' · ')
}

const ABOUT_THE_SAME = 0.25
const MOST_NEAR = 20
const MOST_OTHERS = 150

/**
 * The payments that could be a bill: `near` are within a quarter of its amount, closest first; `others` the latest
 * of the rest. Money coming in, split payments and payments of another set-aside are left out.
 */
export function payChoices(payments: Transaction[], billCents: number) {
  const off = (t: Transaction) => Math.abs(Math.abs(t.amount_cents) - billCents)
  const possible = payments
    .filter((t) => t.amount_cents < 0 && t.set_aside_id === null && t.splits.length === 0)
    .toSorted((a, b) => b.date.localeCompare(a.date))
  const near = possible
    .filter((t) => off(t) <= billCents * ABOUT_THE_SAME)
    .toSorted((a, b) => off(a) - off(b))
    .slice(0, MOST_NEAR)
  return { near, others: possible.filter((t) => !near.includes(t)).slice(0, MOST_OTHERS) }
}

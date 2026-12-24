/** Money as integer cents. `formatCents` never emits '+', only '-' (call sites compose signs). */
const GROUP = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 0 })

export function formatCents(cents: number): string {
  if (!Number.isInteger(cents)) {
    throw new TypeError(`formatCents: expected integer cents, got ${cents}`)
  }
  const abs = Math.abs(cents)
  const euros = (abs - (abs % 100)) / 100
  const rem = String(abs % 100).padStart(2, '0')
  return `${cents < 0 ? '-' : ''}\u20AC${GROUP.format(euros)},${rem}`
}

/** Whole euros for headlines and rows: rounded, never cents. */
export function formatEuros(cents: number): string {
  const euros = Math.floor((Math.abs(cents) + 50) / 100)
  return `${cents < 0 && euros > 0 ? '-' : ''}\u20AC${GROUP.format(euros)}`
}

/** What to say under any amount field whose text `parseToCents` cannot read. */
export const AMOUNT_HELP = 'Type the amount like 12,50 or 1.250,00.'

/**
 * A typed amount in cents, or null when it cannot be read. "2.500" and "1.250,00" have thousands dots, "12,50" and
 * "12.50" have cents, bare digits are whole euros; spaces and a euro sign are ignored.
 */
export function parseToCents(raw: string): number | null {
  const typed = raw.replaceAll(/[\s€]/g, '')
  const plain = /^[+-]?[1-9]\d{0,2}(\.\d{3})+(,\d{0,2})?$/.test(typed) ? typed.replaceAll('.', '') : typed
  const parts = /^([+-]?)(\d+)(?:[.,](\d{0,2}))?$/.exec(plain)
  if (!parts) return null
  const cents = Number(parts[2]) * 100 + Number((parts[3] ?? '').padEnd(2, '0'))
  return parts[1] === '-' && cents > 0 ? -cents : cents
}

/** Cents as an amount field shows them: a decimal comma, no thousands dots, and no cents when there are none. */
export function centsToInputString(cents: number): string {
  if (!Number.isInteger(cents)) {
    throw new TypeError(`centsToInputString: expected integer cents, got ${cents}`)
  }
  const abs = Math.abs(cents)
  const euros = (abs - (abs % 100)) / 100
  const rem = abs % 100
  return `${cents < 0 ? '-' : ''}${euros}${rem === 0 ? '' : `,${String(rem).padStart(2, '0')}`}`
}

export function sumCents(values: readonly number[]): number {
  return values.reduce((acc, v) => acc + v, 0)
}

export function splitRemainingCents(totalCents: number, parts: readonly { amount_cents: number }[]): number {
  return totalCents - sumCents(parts.map((p) => p.amount_cents))
}

import { NO_CHIPS, filterTransactions } from '../../pages/transactions/filters'
import { plural } from '../../plural'
import { flipTheme } from '../../theme'
import type { Transaction } from '../../types'
import { ACTION_WORDS, PAGES, PLACES } from './keys'
import { paymentHit } from './paymentHit'

/** A row in Find. */
export interface FindItem {
  id: string
  group: string
  label: string
  /** More words that find it. */
  words?: string
  hint?: string
  sub?: string
  amount?: string
  run: () => void
}

interface Sources {
  payments: Transaction[]
  toSort: number
  go: (to: string) => void
  onAdd: () => void
  onHelp: () => void
}

const MAX_PAYMENTS = 5
const MAX_PLACES = 5

const hasEvery = (text: string, words: string[]) => words.every((w) => text.toLowerCase().includes(w))

function listActions(group: string, { toSort, go, onAdd, onHelp }: Sources): FindItem[] {
  const night = document.documentElement.dataset.theme === 'night'
  const sort = {
    id: 'review',
    group,
    label: `Sort ${plural(toSort, 'payment')}`,
    words: ACTION_WORDS.review,
    run: () => go('/transactions?review=1'),
  }
  const chat = document.querySelector<HTMLElement>('.chat-fab')
  const ask = { id: 'chat', group, label: 'Open chat', words: 'ask claude question', run: () => chat?.click() }
  const help = { id: 'help', group, label: 'Keyboard shortcuts', words: ACTION_WORDS.help, hint: '?', run: onHelp }
  return [
    { id: 'add', group, label: 'Add payment', words: ACTION_WORDS.add, hint: 'N', run: onAdd },
    ...(toSort > 0 ? [sort] : []),
    ...(chat ? [ask] : []),
    {
      id: 'theme',
      group,
      label: night ? 'Switch to day' : 'Switch to night',
      words: ACTION_WORDS.theme,
      run: () => void flipTheme(night ? 'night' : 'day'),
    },
    ...(window.matchMedia?.('(hover: none)').matches ? [] : [help]),
  ]
}

function findPayments(q: string, { payments, go }: Sources): FindItem[] {
  const hits = filterTransactions(payments, { ...NO_CHIPS, q }, null)
  const named = (t: Transaction) => t.description.toLowerCase().includes(q)
  return [...hits.filter((t) => named(t)), ...hits.filter((t) => !named(t))].slice(0, MAX_PAYMENTS).map((t) =>
    Object.assign(paymentHit(t), {
      group: 'Payments',
      run: () => go(`/transactions?q=${encodeURIComponent(t.description)}&tx=${t.id}`),
    }),
  )
}

/**
 * What Find lists for `query`: pages and actions, and once something is typed also payments (by name, category or
 * amount) and places such as settings.
 */
export function findItems(query: string, sources: Sources): FindItem[] {
  const q = query.trim().toLowerCase()
  const pages: FindItem[] = PAGES.map((p) => ({
    id: `page-${p.key}`,
    group: 'Go to',
    label: p.label,
    words: p.words,
    hint: `G ${p.key.toUpperCase()}`,
    run: () => sources.go(p.to),
  }))
  const actions = listActions(q ? 'Actions' : 'Do', sources)
  if (!q) return [...pages, ...actions]

  const words = q.split(/\s+/u)
  const found = findPayments(q, sources)
  const matching = [...pages, ...actions].filter(
    (i) => hasEvery(`${i.label} ${i.words}`, words) || (i.id === 'add' && found.length > 0),
  )
  const places = PLACES.filter((p) => hasEvery(`${p.label} ${p.sub} ${p.words}`, words)).slice(0, MAX_PLACES)
  return [
    ...found,
    ...matching,
    ...places.map((p) => ({
      id: `place-${p.label}`,
      group: 'Places',
      label: p.label,
      sub: p.sub,
      run: () => sources.go(p.to),
    })),
  ]
}

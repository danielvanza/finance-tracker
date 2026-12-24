import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { api } from '../api'
import type { AskShop, Category, Rule } from '../types'
import { useNotice } from '../components/notice/useNotice'
import { findSuggestions, type Suggestion } from './ruleSuggestions'
import { useRun } from './setup/useRun'
import { plural } from '../plural'

export type NewRule = Pick<Rule, 'pattern' | 'category_id'>

const STORE = 'finances.dismissed-rule-suggestions'
const loadDismissed = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(STORE) ?? '[]'))
  } catch {
    return new Set()
  }
}

interface Props {
  rules: Rule[]
  askShops: AskShop[]
  categories: Category[]
  onAdded: (rule: NewRule) => void
}

/** A quiet offer above the Add rule form. It shows nothing when there is nothing to suggest. */
export default function RuleSuggestions({ rules, askShops, categories, onAdded }: Props) {
  const notify = useNotice()
  const { busy, error, run } = useRun()
  const [dismissed, setDismissed] = useState(loadDismissed)
  const { data: payments = [] } = useQuery({
    queryKey: ['transactions', 'all'],
    queryFn: () => api.getTransactions(),
  })

  const suggestions = findSuggestions(payments, [...rules, ...askShops], dismissed)
  if (suggestions.length === 0) return null

  const keep = (next: Set<string>) => {
    setDismissed(next)
    try {
      localStorage.setItem(STORE, JSON.stringify([...next]))
    } catch {}
  }
  const dismiss = (pattern: string) => {
    keep(new Set(dismissed).add(pattern))
    notify({
      text: `${pattern} is not suggested again.`,
      undo: () => {
        const back = loadDismissed()
        back.delete(pattern)
        keep(back)
        return Promise.resolve()
      },
    })
  }
  const add = async (s: Suggestion) => {
    const rule = { pattern: s.pattern, category_id: s.categoryId }
    if (await run(() => api.createRule(rule))) onAdded(rule)
  }

  return (
    <div className="panel setup-panel rs-panel">
      <h3>From your corrections</h3>
      <p className="setup-note">
        You gave these the same category by hand each time. A rule does it for you next time.
      </p>
      <ul className="rs-list">
        {suggestions.map((s) => (
          <li className="rs-row" key={s.pattern}>
            <div className="rs-text">
              <code className="setup-code">{s.pattern}</code>
              <small>
                {categories.find((c) => c.id === s.categoryId)?.name ?? 'Category'} · chosen {s.count} times
                {s.waiting > 0 && ` · fits ${plural(s.waiting, 'payment')} to sort`}
              </small>
            </div>
            <div className="rs-actions">
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void add(s)}>
                Add rule
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger setup-icon"
                onClick={() => dismiss(s.pattern)}
                aria-label={`Dismiss ${s.pattern}`}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="setup-error">
          {error}
        </p>
      )}
    </div>
  )
}

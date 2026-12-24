import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { api } from '../api'
import ErrorBanner from '../components/ErrorBanner'
import { describeApiError } from '../components/apiError'
import CategorySelect from '../components/CategorySelect'
import { useNotice } from '../components/notice/useNotice'
import RuleSuggestions, { type NewRule } from './RuleSuggestions'
import { useRun } from './setup/useRun'

const without = <T,>(record: Record<number, T>, id: number): Record<number, T> =>
  Object.fromEntries(Object.entries(record).filter(([key]) => Number(key) !== id))

/** Plan > Rules: texts that sort a payment by themselves, newest first, and the shops that are always asked about. */
export default function Rules() {
  const qc = useQueryClient()
  const [newPattern, setNewPattern] = useState('')
  const [newCategory, setNewCategory] = useState<number | null>(null)
  const [editing, setEditing] = useState<Record<number, { pattern: string; category_id: number }>>({})
  const [failedId, setFailedId] = useState<number | null>(null)
  const adding = useRun()
  const saving = useRun()
  const notify = useNotice()
  const [showAll, setShowAll] = useState(false)

  const rulesQuery = useQuery({ queryKey: ['rules'], queryFn: api.getRules })
  const rules = (rulesQuery.data ?? []).toReversed()
  const { data: categories = [] } = useQuery({ queryKey: ['categories'], queryFn: api.getCategories })
  const { data: askShops = [] } = useQuery({ queryKey: ['ask-shops'], queryFn: api.getAskShops })

  const again = () => void qc.invalidateQueries({ queryKey: ['rules'] })
  const nameOf = (id: number) => categories.find((c) => c.id === id)?.name ?? 'its category'
  const added = (rule: NewRule) => {
    notify({ text: `Added: ${rule.pattern} goes to ${nameOf(rule.category_id)}.` })
    again()
  }

  const sortAgain = async (pattern: string) => {
    try {
      await api.deleteAskShop(pattern)
    } catch (e) {
      notify({ text: describeApiError(e), tone: 'error' })
      return
    }
    notify({ text: `Claude sorts ${pattern} again.` })
    void qc.invalidateQueries({ queryKey: ['ask-shops'] })
  }

  const canCreate = Boolean(newPattern.trim() && newCategory) && !adding.busy
  const handleCreate = async () => {
    if (!canCreate || !newCategory) return
    const rule = { pattern: newPattern.trim(), category_id: newCategory }
    if (!(await adding.run(() => api.createRule(rule)))) return
    added(rule)
    setNewPattern('')
    setNewCategory(null)
  }

  const handleDelete = async (rule: NewRule & { id: number }) => {
    try {
      await api.deleteRule(rule.id)
    } catch (e) {
      notify({ text: `${rule.pattern} was not deleted. ${describeApiError(e)}`, tone: 'error' })
      return
    }
    notify({
      text: `Deleted: the rule ${rule.pattern}.`,
      undo: async () => {
        await api.createRule({ pattern: rule.pattern, category_id: rule.category_id })
        again()
      },
    })
    again()
  }

  const stopEditing = (id: number) => setEditing((prev) => without(prev, id))
  const handleSaveEdit = async (id: number) => {
    if (!(await saving.run(() => api.patchRule(id, editing[id])))) {
      setFailedId(id)
      return
    }
    await qc.invalidateQueries({ queryKey: ['rules'] })
    stopEditing(id)
  }

  const FOLD = 6
  const folded = !showAll && rules.length > FOLD + 1
  const shown = folded ? rules.filter((r, i) => i < FOLD || editing[r.id]) : rules

  return (
    <section className="section">
      <h2>Rules</h2>

      {rulesQuery.data && <RuleSuggestions rules={rules} askShops={askShops} categories={categories} onAdded={added} />}

      <div className="panel setup-rule-form">
        <div className="form-row">
          <label className="lab" htmlFor="rule-pattern">
            Description contains
          </label>
          <input
            id="rule-pattern"
            className="field setup-mono"
            value={newPattern}
            onChange={(e) => {
              setNewPattern(e.target.value)
              adding.setError('')
            }}
            onKeyDown={(e) => e.key === 'Enter' && void handleCreate()}
            placeholder="e.g. albert heijn"
          />
        </div>
        <div className="form-row">
          <span className="lab" id="rule-category-label">
            Category
          </span>
          <CategorySelect
            labelledBy="rule-category-label"
            categories={categories}
            value={newCategory}
            onChange={(id) => {
              setNewCategory(id)
              adding.setError('')
            }}
            placeholder="Select category…"
          />
        </div>
        <button type="button" className="btn" onClick={() => void handleCreate()} disabled={!canCreate}>
          {adding.busy ? 'Adding…' : 'Add rule'}
        </button>
        {adding.error && (
          <p role="alert" className="setup-error setup-form-error">
            {adding.error}
          </p>
        )}
      </div>

      {rulesQuery.isLoading && <span className="skeleton setup-skeleton" aria-busy="true" aria-label="Loading rules" />}
      {rulesQuery.isError && (
        <ErrorBanner message={describeApiError(rulesQuery.error)} onRetry={() => void rulesQuery.refetch()} />
      )}

      {rulesQuery.data && (
        <div className="panel setup-table-panel">
          <table className="table card-table rules-table">
            <thead>
              <tr>
                <th>Description contains</th>
                <th>Category</th>
                <th className="right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((rule) => {
                const e = editing[rule.id]
                return (
                  <tr key={rule.id} className={e ? 'is-editing' : undefined}>
                    <td>
                      {e ? (
                        <>
                          <input
                            className="field setup-mono"
                            aria-label={`Text for ${rule.pattern}`}
                            value={e.pattern}
                            onChange={(ev) =>
                              setEditing((prev) => ({
                                ...prev,
                                [rule.id]: { ...prev[rule.id], pattern: ev.target.value },
                              }))
                            }
                          />
                          {failedId === rule.id && saving.error && (
                            <p role="alert" className="setup-error">
                              {saving.error}
                            </p>
                          )}
                        </>
                      ) : (
                        <code className="setup-code">{rule.pattern}</code>
                      )}
                    </td>
                    <td>
                      {e ? (
                        <CategorySelect
                          categories={categories}
                          value={e.category_id}
                          onChange={(v) =>
                            setEditing((prev) => ({ ...prev, [rule.id]: { ...prev[rule.id], category_id: v } }))
                          }
                          compact
                        />
                      ) : (
                        rule.category_name
                      )}
                    </td>
                    <td>
                      <div className="setup-actions">
                        {e ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={saving.busy}
                              onClick={() => void handleSaveEdit(rule.id)}
                            >
                              Save
                            </button>
                            <button type="button" className="btn btn-sm" onClick={() => stopEditing(rule.id)}>
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn btn-sm"
                              aria-label={`Edit ${rule.pattern}`}
                              onClick={() =>
                                setEditing((prev) => ({
                                  ...prev,
                                  [rule.id]: { pattern: rule.pattern, category_id: rule.category_id },
                                }))
                              }
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger setup-icon"
                              onClick={() => void handleDelete(rule)}
                              aria-label={`Delete ${rule.pattern}`}
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
              {rules.length === 0 && (
                <tr>
                  <td colSpan={3}>
                    <p className="empty">
                      No rules yet. Add a text above, and payments with that text are sorted for you.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {rules.length > FOLD + 1 && (
            <button
              type="button"
              className="btn rules-more"
              aria-expanded={!folded}
              onClick={() => setShowAll((v) => !v)}
            >
              {folded ? `Show all ${rules.length} rules` : 'Show fewer rules'}
            </button>
          )}
        </div>
      )}

      {askShops.length > 0 && (
        <div className="panel setup-panel rules-ask" aria-labelledby="ask-shops-title">
          <h3 id="ask-shops-title">Always asked about</h3>
          <p className="setup-note">
            These shops sell a bit of everything, so their payments are never sorted by themselves: each one is asked
            about.
          </p>
          {askShops.map((shop) => (
            <div className="setup-adj rules-ask-row" key={shop.pattern}>
              <code className="setup-code">{shop.pattern}</code>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void sortAgain(shop.pattern)}
                aria-label={`Let Claude sort ${shop.pattern} again`}
              >
                Let Claude sort it again
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

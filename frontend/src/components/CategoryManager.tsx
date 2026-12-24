import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, api } from '../api'
import type { Category } from '../types'
import AddCategory from '../pages/setup/AddCategory'
import { CategoryFields, CategoryPlace } from '../pages/setup/CategoryRow'
import { useNotice } from './notice/useNotice'
import ErrorBanner from './ErrorBanner'
import { describeApiError } from './apiError'
import { TYPE_META, GROUP_ORDER } from './CategorySelect'

function withoutKey<T>(record: Record<number, T>, key: number): Record<number, T> {
  const rest = { ...record }
  delete rest[key]
  return rest
}

const ORDER = ['category-order']

const moved = (ids: number[], from: number, to: number) => {
  const next = ids.toSpliced(from, 1)
  next.splice(to, 0, ids[from])
  return next
}

/** Plan > Categories: rename, change what one counts as, change the order, add and delete. */
export default function CategoryManager() {
  const qc = useQueryClient()
  const notify = useNotice()
  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: api.getCategories,
  })
  const categories = categoriesQuery.data ?? []

  const [listOpen, setListOpen] = useState(false)
  const [ordering, setOrdering] = useState(false)
  const [place, setPlace] = useState('')
  const [problem, setProblem] = useState<{ id: number; text: string } | null>(null)
  const [editedNames, setEditedNames] = useState<Record<number, string>>({})
  const [draggedId, setDraggedId] = useState<number | null>(null)
  const [overId, setOverId] = useState<number | null>(null)

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['categories'] })
    qc.invalidateQueries({ queryKey: ['budget'] })
    qc.invalidateQueries({ queryKey: ['dashboard'] })
    qc.invalidateQueries({ queryKey: ['transactions'] })
    qc.invalidateQueries({ queryKey: ['rules'] })
  }

  const groups = GROUP_ORDER.map((type) => ({
    type,
    items: categories.filter((c) => c.type === type).sort((a, b) => a.sort_order - b.sort_order),
  })).filter((g) => g.items.length > 0)

  const saveName = async (cat: Category) => {
    const raw = editedNames[cat.id]
    if (raw == null) return
    const trimmed = raw.trim()
    if (!trimmed || trimmed === cat.name) {
      setEditedNames((prev) => withoutKey(prev, cat.id))
      return
    }
    setProblem(null)
    try {
      await api.patchCategory(cat.id, { name: trimmed })
      notify({ text: `${cat.name} is now called ${trimmed}.` })
      await qc.invalidateQueries({ queryKey: ['categories'] })
      invalidate()
    } catch (e) {
      setProblem({ id: cat.id, text: describeApiError(e) })
    } finally {
      setEditedNames((prev) => withoutKey(prev, cat.id))
    }
  }

  const changeType = async (cat: Category, type: string) => {
    if (type === cat.type) return
    setProblem(null)
    const label = TYPE_META[type as keyof typeof TYPE_META].label
    try {
      await api.patchCategory(cat.id, { type })
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 409)) {
        setProblem({ id: cat.id, text: describeApiError(e) })
        return
      }
      if (
        !window.confirm(
          `"${cat.name}" already has payments or rules. Count it as ${label} from now on? Everything in it, in past months too, then counts as ${label}.`,
        )
      )
        return
      try {
        await api.patchCategory(cat.id, { type, force: true })
      } catch (again) {
        setProblem({ id: cat.id, text: describeApiError(again) })
        return
      }
    }
    notify({ text: `${cat.name} counts as ${label}.` })
    invalidate()
    qc.invalidateQueries({ queryKey: ['pace'] })
  }

  const remove = async (cat: Category) => {
    if (!window.confirm(`Delete category "${cat.name}"?`)) return
    setProblem(null)
    try {
      await api.deleteCategory(cat.id)
    } catch (e) {
      setProblem({ id: cat.id, text: describeApiError(e) })
      return
    }
    notify({ text: `${cat.name} deleted.` })
    invalidate()
  }

  const order = useMutation({
    mutationKey: ORDER,
    scope: { id: ORDER[0] },
    mutationFn: (ids: number[]) => api.reorderCategories(ids),
    onError: (e) => notify({ text: `The order was not saved. ${describeApiError(e)}`, tone: 'error' }),
    onSettled: () => {
      if (qc.isMutating({ mutationKey: ORDER }) === 1) invalidate()
    },
  })
  const move = (items: Category[], from: number, to: number) => {
    const places = items.map((c) => c.sort_order)
    const ids = moved(
      items.map((c) => c.id),
      from,
      to,
    )
    void qc.cancelQueries({ queryKey: ['categories'] })
    qc.setQueryData<Category[]>(['categories'], (list) =>
      list?.map((c) => (ids.includes(c.id) ? { ...c, sort_order: places[ids.indexOf(c.id)] } : c)),
    )
    setPlace(`${items[from].name}: ${to + 1} of ${items.length}`)
    order.mutate(ids)
  }
  const endDrag = () => {
    setDraggedId(null)
    setOverId(null)
  }

  return (
    <section className="section">
      <h2>Categories</h2>

      {categoriesQuery.isLoading && (
        <span className="skeleton setup-skeleton cat-skeleton" aria-busy="true" aria-label="Loading categories" />
      )}
      {categoriesQuery.isError && (
        <ErrorBanner message={describeApiError(categoriesQuery.error)} onRetry={() => void categoriesQuery.refetch()} />
      )}

      {categoriesQuery.data && (
        <div className={`panel setup-panel cat-panel${listOpen ? ' is-open' : ''}`}>
          <p className="setup-note">
            A category can only be deleted once nothing uses it. “Left out” is for money that is not spending or income,
            such as moves between your own accounts.
          </p>

          {categories.length === 0 && <p className="empty">No categories yet.</p>}
          {categories.length > 0 && (
            <div className="setup-form-actions">
              <button
                type="button"
                className="btn cat-toggle"
                aria-expanded={listOpen}
                onClick={() => setListOpen((v) => !v)}
              >
                {listOpen ? 'Hide categories' : `Show all ${categories.length} categories`}
              </button>
              <button type="button" className="btn cat-order" onClick={() => setOrdering(!ordering)}>
                {ordering ? 'Done' : 'Change the order'}
              </button>
            </div>
          )}
          <output className="sr-only">{place}</output>

          {groups.map((group) => {
            const from = group.items.findIndex((c) => c.id === draggedId)
            return (
              <div className="setup-group" key={group.type}>
                <h3>{TYPE_META[group.type].label}</h3>
                {group.items.map((cat, i) => (
                  <div
                    key={cat.id}
                    className={`setup-cat${from !== -1 && from !== i && overId === cat.id ? (from < i ? ' is-drop-after' : ' is-drop-before') : ''}`}
                    draggable
                    onDragStart={() => setDraggedId(cat.id)}
                    onDragOver={(e) => {
                      if (from === -1) return
                      e.preventDefault()
                      setOverId(cat.id)
                    }}
                    onDrop={() => {
                      endDrag()
                      if (from !== -1 && from !== i) move(group.items, from, i)
                    }}
                    onDragEnd={endDrag}
                  >
                    {ordering ? (
                      <CategoryPlace
                        name={cat.name}
                        isFirst={i === 0}
                        isLast={i === group.items.length - 1}
                        onMove={(by) => move(group.items, i, i + by)}
                      />
                    ) : (
                      <CategoryFields
                        category={cat}
                        name={editedNames[cat.id] ?? cat.name}
                        onName={(name) => setEditedNames((prev) => ({ ...prev, [cat.id]: name }))}
                        onNamed={() => void saveName(cat)}
                        onType={(type) => void changeType(cat, type)}
                        onDelete={() => void remove(cat)}
                      />
                    )}
                    {problem?.id === cat.id && (
                      <p role="alert" className="setup-error setup-cat-problem">
                        {problem.text}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )
          })}

          <AddCategory onAdded={invalidate} />
        </div>
      )}
    </section>
  )
}

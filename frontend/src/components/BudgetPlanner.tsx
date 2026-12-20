import { useEffect, useRef, useState } from 'react'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, Pencil, Plus, StickyNote } from 'lucide-react'
import { api } from '../api'
import { centsToInputString, formatEuros, parseToCents } from '../money'
import { dayLabel } from '../dates'
import ErrorBanner from './ErrorBanner'
import { describeApiError } from './apiError'
import MonthNote from './budget/MonthNote'
import {
  KINDS,
  MAX_NOTE,
  aimsOf,
  averageSpend,
  lastMonth,
  lastMonthFill,
  noteText,
  planRows,
  shiftMonth,
} from './budget/plan'

type Fill = 'last' | 'avg'

const SAVED_MS = 6000

const monthWord = (label: string) => new Date(`${label}-15T12:00:00`).toLocaleDateString('en-GB', { month: 'long' })

/**
 * Setup > Budget: plan a month (this one or the next) in one list, with the balance against the target split
 * live as you type. While anything is changed, the count and Save plan stay in view at the foot of the panel.
 */
export default function BudgetPlanner() {
  const qc = useQueryClient()
  const [drafts, setDrafts] = useState<Record<number, string>>({})
  const [filled, setFilled] = useState<Fill | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState('')
  const [error, setError] = useState('')
  const [ahead, setAhead] = useState(false)
  const [opened, setOpened] = useState<Record<string, boolean>>({})
  // Typed notes by key: `m` this month's note, `l` last month's note, `c<category id>` a category's.
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({})
  const [shown, setShown] = useState<Record<number, boolean>>({})
  const [editingLast, setEditingLast] = useState(false)
  // Categories whose last-month note is open for editing (its draft key is `p<category id>`).
  const [editingRows, setEditingRows] = useState<Record<number, boolean>>({})
  // The category whose note field was just opened with "Add a note" and should take focus.
  const focusNext = useRef<number | null>(null)

  const paceQuery = useQuery({ queryKey: ['pace', 'current'], queryFn: () => api.getPace() })
  const pace = paceQuery.data
  const current = pace?.current_month
  const month = current ? (ahead ? shiftMonth(current, 1) : current) : undefined
  // The next month's dates come from the same endpoint Month reads any month with.
  const aheadQuery = useQuery({
    queryKey: ['pace', month],
    queryFn: () => api.getPace(month),
    enabled: ahead && Boolean(month),
  })
  const period = ahead ? aheadQuery.data : pace
  const last = month ? shiftMonth(month, -1) : ''
  const yearBack = month ? shiftMonth(month, -12) : ''
  // The three months before this one; a month still being imported is not history yet.
  const history = month ? [-1, -2, -3].map((k) => shiftMonth(month, k)) : []
  const finished = new Set(history.filter((m) => !pace?.behind_months.includes(m)))
  // Planning ahead, last month is the one still running: nothing to compare with yet.
  const lastFinished = !ahead && finished.has(last)

  const { data: categories = [] } = useQuery({ queryKey: ['categories'], queryFn: api.getCategories })
  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: api.getSettings })
  const aims = aimsOf(settings?.target_split)
  const budgets = useQueries({
    queries: (month ? [month, ...history] : []).map((m) => ({
      queryKey: ['budget', m],
      queryFn: () => api.getBudget(m),
    })),
  })
  const notesQuery = useQuery({
    queryKey: ['plan-notes', month],
    queryFn: () => api.getPlanNotes(month!),
    enabled: Boolean(month),
  })
  const incomeQuery = useQuery({
    queryKey: ['dashboard', last],
    queryFn: () => api.getDashboard(last),
    enabled: Boolean(month) && lastFinished,
  })

  useEffect(() => {
    if (!saved) return
    const timer = window.setTimeout(() => setSaved(''), SAVED_MS)
    return () => window.clearTimeout(timer)
  }, [saved])

  const failed =
    paceQuery.error ?? (ahead ? aheadQuery.error : null) ?? budgets.find((b) => b.isError)?.error ?? notesQuery.error
  if (failed)
    return (
      <Shell bare>
        <ErrorBanner message={describeApiError(failed)} />
      </Shell>
    )
  if (!pace || !month) {
    return (
      <Shell bare>
        <span className="skeleton setup-skeleton" aria-busy="true" aria-label="Loading the budget" />
      </Shell>
    )
  }

  // Moving to the other month keeps the page (and the focus on the choice) while its rows arrive.
  const loaded = budgets.length > 0 && budgets.every((b) => b.data) && Boolean(period) && Boolean(notesQuery.data)
  const [thisBudget = [], ...past] = loaded ? budgets.map((b) => b.data!) : []
  const rows = planRows(thisBudget, categories)
  const lastBudget = past[0] ?? []
  const finishedBudgets = past.filter((_, i) => finished.has(history[i]))
  const lastFill = lastMonthFill(rows, lastBudget)
  const averages = averageSpend(rows, finishedBudgets)
  const income = lastFinished ? (incomeQuery.data?.total_income_cents ?? null) : null

  const valueOf = (id: number, savedCents: number) => {
    const raw = drafts[id]
    if (raw === undefined) return savedCents
    const v = parseToCents(raw)
    return v === null || v < 0 ? null : v
  }
  const values = rows.map((r) => ({ r, v: valueOf(r.id, r.savedCents) }))
  const invalid = values.some((x) => x.v === null)
  const changed = values.filter((x) => x.v !== null && x.v !== x.r.savedCents)
  const dirty = changed.length > 0
  const notes = notesQuery.data ?? []
  const noteValue = (key: string, stored: string) => noteDrafts[key] ?? stored
  const noteKeys = [
    { key: 'm', month, categoryId: null as number | null },
    { key: 'l', month: last, categoryId: null as number | null },
    ...rows.map((r) => ({ key: `c${r.categoryId}`, month, categoryId: r.categoryId as number | null })),
    ...rows.map((r) => ({ key: `p${r.categoryId}`, month: last, categoryId: r.categoryId as number | null })),
  ]
  const changedNotes = noteKeys.filter(
    (n) => noteDrafts[n.key] !== undefined && noteDrafts[n.key].trim() !== noteText(notes, n.month, n.categoryId),
  )
  const notesDirty = changedNotes.length > 0
  const touched = dirty || invalid || notesDirty
  const net = changed.reduce((s, x) => s + x.v! - x.r.savedCents, 0)
  const kindTotal = (k: string) => values.filter((x) => x.r.kind === k).reduce((s, x) => s + (x.v ?? x.r.savedCents), 0)
  const total = KINDS.reduce((s, k) => s + kindTotal(k.kind), 0)

  const editNote = (key: string, text: string) => {
    setNoteDrafts((d) => ({ ...d, [key]: text }))
    setSaved('')
  }
  const clearNotes = () => {
    setNoteDrafts({})
    setShown({})
    setEditingLast(false)
    setEditingRows({})
  }
  const edit = (id: number, raw: string) => {
    setDrafts((d) => ({ ...d, [id]: raw }))
    setFilled(null)
    setSaved('')
  }
  const fill = (mode: Fill, source: Map<number, number>) => {
    // A fill only moves the fields; nothing is stored until Save plan.
    const next: Record<number, string> = {}
    for (const r of rows) {
      const v = source.get(r.id)
      if (v !== undefined && v !== r.savedCents) next[r.id] = centsToInputString(v)
    }
    setDrafts(next)
    setFilled(mode)
    setSaved('')
    setError('')
  }
  const undo = () => {
    setDrafts({})
    clearNotes()
    setFilled(null)
    setError('')
  }
  const planFor = (toNext: boolean) => {
    if (toNext === ahead) return
    setAhead(toNext)
    setDrafts({})
    clearNotes()
    setFilled(null)
    setSaved('')
    setError('')
  }

  const save = async () => {
    setSaving(true)
    setError('')
    const results = await Promise.allSettled([
      ...changed.map((x) => api.patchBudget(x.r.id, x.v!)),
      ...changedNotes.map((n) =>
        api.putPlanNote({ month: n.month, category_id: n.categoryId, text: noteDrafts[n.key].trim() }),
      ),
    ])
    setSaving(false)
    const rejected = results.find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined
    qc.invalidateQueries({ queryKey: ['budget'] })
    qc.invalidateQueries({ queryKey: ['plan-notes'] })
    qc.invalidateQueries({ queryKey: ['dashboard'] })
    qc.invalidateQueries({ queryKey: ['pace'] })
    if (rejected) {
      setError(describeApiError(rejected.reason))
      return
    }
    // A change carries on into later months until one holds another amount; say how far it went.
    const months = results.reduce(
      (most, r) =>
        Math.max(
          most,
          r.status === 'fulfilled' ? ((r.value as { months_changed?: number } | undefined)?.months_changed ?? 0) : 0,
        ),
      0,
    )
    setDrafts({})
    clearNotes()
    setFilled(null)
    setSaved(months > 1 ? `Saved for ${months} months` : months === 1 ? `Saved for ${monthWord(month)}` : 'Saved')
  }

  const diff = total - (income ?? 0)
  const avgMonths = finishedBudgets.filter((m) => m.some((b) => (b.actual_amount_cents ?? 0) !== 0)).length
  const hasIncome = income !== null && income > 0
  const invalidCount = values.filter((x) => x.v === null).length
  const barred = touched || Boolean(saved)
  const gap = formatEuros(net) === '€0' ? 'no net change' : `${formatEuros(Math.abs(net))} ${net > 0 ? 'more' : 'less'}`

  return (
    <Shell>
      <p className="setup-note">
        {monthWord(month)} plan{period ? `, ${dayLabel(period.start_date)} to ${dayLabel(period.end_date)}` : ''}
        {ahead ? ', not started yet' : ''}. Fill from history, then change what you like. A changed amount stays for the
        months after {monthWord(month)} too; earlier months keep theirs.
      </p>

      {loaded && (
        <MonthNote
          lastLabel={monthWord(last)}
          lastText={noteText(notes, last, null)}
          editingLast={editingLast}
          lastValue={noteValue('l', noteText(notes, last, null))}
          onEditLast={() => setEditingLast(true)}
          onChangeLast={(t) => editNote('l', t)}
          yearLabel={`${monthWord(yearBack)} ${yearBack.slice(0, 4)}`}
          yearText={noteText(notes, yearBack, null)}
          value={noteValue('m', noteText(notes, month, null))}
          onChange={(t) => editNote('m', t)}
        />
      )}

      {loaded && (
        <div className="bud-balance">
          {hasIncome ? (
            <p className="bud-head">
              <strong className="num">{formatEuros(Math.abs(diff))}</strong>
              <span>{diff > 0 ? 'more planned than income' : 'left to plan'}</span>
              <span>Plan against {formatEuros(income)} income last month</span>
            </p>
          ) : (
            <p className="bud-head">
              <strong className="num">{formatEuros(total)}</strong>
              <span>planned</span>
              <span>
                {lastFinished
                  ? "No income was recorded last month, so there's nothing to compare the plan with."
                  : ahead
                    ? `${monthWord(last)} isn't finished yet, so there's no income to compare the plan with.`
                    : "Last month isn't fully imported yet, so there's no income to compare the plan with."}
              </span>
            </p>
          )}
          {hasIncome && (
            <>
              <ul className="bud-shares">
                {KINDS.map((k) => {
                  const pct = Math.round((kindTotal(k.kind) / income) * 100)
                  return (
                    <li key={k.kind}>
                      <span className="lab">{k.label}</span>
                      <span className="num">
                        {pct}%<small> of income, aim {aims[k.kind]}%</small>
                      </span>
                      <span className="meter" aria-hidden="true">
                        <i style={{ width: `${Math.min(100, pct)}%` }} />
                        <b style={{ left: `${aims[k.kind]}%` }} />
                      </span>
                    </li>
                  )
                })}
              </ul>
              <p className="bud-key">
                The tick marks your target split, {aims.needs}/{aims.wants}/{aims.savings}.
              </p>
            </>
          )}
        </div>
      )}

      <div className="bud-options">
        <div className="bud-fill">
          <span className="lab" id="plan-for-label">
            Plan for
          </span>
          <div className="seg" role="group" aria-labelledby="plan-for-label">
            {[false, true].map((toNext) => (
              <button
                key={String(toNext)}
                type="button"
                aria-pressed={ahead === toNext}
                disabled={ahead !== toNext && (touched || saving)}
                onClick={() => planFor(toNext)}
              >
                {monthWord(toNext ? shiftMonth(current!, 1) : current!)}
              </button>
            ))}
          </div>
        </div>
        {touched && <p className="bud-key">Save or undo to plan another month.</p>}
        <div className="bud-fill">
          <span className="lab" id="fill-from-label">
            Fill from
          </span>
          <div className="seg" role="group" aria-labelledby="fill-from-label">
            <button
              type="button"
              aria-pressed={filled === 'last'}
              disabled={lastFill.size === 0}
              onClick={() => fill('last', lastFill)}
            >
              {ahead ? `${monthWord(last)}'s plan` : "Last month's plan"}
            </button>
            <button
              type="button"
              aria-pressed={filled === 'avg'}
              disabled={avgMonths === 0}
              onClick={() => fill('avg', averages)}
            >
              {avgMonths > 0 ? `${avgMonths}-month average` : 'Average'}
            </button>
          </div>
        </div>
      </div>
      {loaded && avgMonths === 0 && <p className="bud-key">No finished month with spending to average yet.</p>}

      {!loaded && (
        <span
          className="skeleton setup-skeleton"
          aria-busy="true"
          aria-label={`Loading the ${monthWord(month)} plan`}
        />
      )}
      {loaded && rows.length === 0 && <p className="empty">No categories to plan yet.</p>}
      <div className="bud-rows">
        {loaded && rows.length > 0 && (
          <div className="bud-cols" aria-hidden="true">
            <span>Category</span>
            <span>Notes</span>
            <span>Planned</span>
          </div>
        )}
        {loaded &&
          KINDS.map((k) => {
            const group = values.filter((x) => x.r.kind === k.kind)
            if (group.length === 0) return null
            const noteworthy = group.some(({ r }) => {
              const before = lastMonth(r, lastBudget, lastFinished)
              return (
                (before?.overCents ?? 0) > 0 ||
                noteText(notes, last, r.categoryId) ||
                noteText(notes, month, r.categoryId) ||
                noteDrafts[`c${r.categoryId}`] !== undefined ||
                noteDrafts[`p${r.categoryId}`] !== undefined
              )
            })
            const isOpen = opened[k.kind] ?? (noteworthy || group.some((x) => x.v === null))
            return (
              <div className="bud-group" key={k.kind}>
                <h3>
                  <button
                    type="button"
                    className="bud-fold"
                    aria-expanded={isOpen}
                    aria-controls={`bud-list-${k.kind}`}
                    onClick={() => setOpened((o) => ({ ...o, [k.kind]: !isOpen }))}
                  >
                    <ChevronRight size={15} aria-hidden="true" />
                    <span>{k.label}</span>
                    <small>
                      {group.length} {group.length === 1 ? 'category' : 'categories'}
                    </small>
                    <span className="num">{formatEuros(kindTotal(k.kind))} planned</span>
                  </button>
                </h3>
                <ul id={`bud-list-${k.kind}`} hidden={!isOpen}>
                  {group.map(({ r, v }) => {
                    const avg = averages.get(r.id)
                    const was = v !== null && v !== r.savedCents ? `was ${formatEuros(r.savedCents)}` : ''
                    const average = avg === undefined ? '' : `averages ${formatEuros(avg)}`
                    const before = lastMonth(r, lastBudget, lastFinished)
                    const lastNote = noteText(notes, last, r.categoryId)
                    const key = `c${r.categoryId}`
                    const mine = noteValue(key, noteText(notes, month, r.categoryId))
                    const showField =
                      Boolean(lastNote || mine) || shown[r.categoryId] === true || noteDrafts[key] !== undefined
                    return (
                      <li className="bud-row" key={r.id}>
                        <label className="bud-name" htmlFor={`plan-${r.id}`}>
                          {r.name}
                          {(before || was || average) && (
                            <small>
                              {before && (
                                <>
                                  {r.kind === 'savings' ? 'Saved' : 'Spent'} {formatEuros(before.spentCents)} last month
                                  {before.overCents > 0 && (
                                    <>
                                      {' · '}
                                      <span className={before.marked ? 'bud-over is-over' : 'bud-over is-watch'}>
                                        {formatEuros(before.overCents)} more than planned
                                      </span>
                                    </>
                                  )}
                                </>
                              )}
                              {[was, average].filter(Boolean).map((part, i) => (
                                <span key={part}>
                                  {before || i > 0 ? ' · ' : ''}
                                  {part}
                                </span>
                              ))}
                            </small>
                          )}
                        </label>
                        <input
                          id={`plan-${r.id}`}
                          className="field field-num"
                          inputMode="decimal"
                          aria-label={`${r.name} planned amount`}
                          aria-invalid={v === null || undefined}
                          value={drafts[r.id] ?? centsToInputString(r.savedCents)}
                          onChange={(e) => edit(r.id, e.target.value)}
                        />
                        <div className="bud-notes">
                          {lastNote && (
                            <div className="bud-last-note">
                              <StickyNote size={15} aria-hidden="true" />
                              {editingRows[r.categoryId] ? (
                                <textarea
                                  className="field bud-note-field"
                                  rows={1}
                                  maxLength={MAX_NOTE}
                                  aria-label={`${r.name} note for ${monthWord(last)}`}
                                  value={noteValue(`p${r.categoryId}`, lastNote)}
                                  onChange={(e) => editNote(`p${r.categoryId}`, e.target.value)}
                                />
                              ) : (
                                <>
                                  <span>
                                    <span className="bud-last-month">{monthWord(last)}:</span> {lastNote}
                                  </span>
                                  <button
                                    type="button"
                                    className="bud-edit"
                                    aria-label={`Edit ${r.name} note for ${monthWord(last)}`}
                                    onClick={() => setEditingRows((o) => ({ ...o, [r.categoryId]: true }))}
                                  >
                                    <Pencil size={14} aria-hidden="true" />
                                    Edit
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                          {showField ? (
                            <textarea
                              className="field bud-note-field"
                              rows={1}
                              maxLength={MAX_NOTE}
                              aria-label={`${r.name} note for ${monthWord(month)}`}
                              placeholder={`Note for ${monthWord(month)}`}
                              value={mine}
                              onChange={(e) => editNote(key, e.target.value)}
                              ref={(el) => {
                                if (el && focusNext.current === r.categoryId) {
                                  el.focus()
                                  focusNext.current = null
                                }
                              }}
                            />
                          ) : (
                            <button
                              type="button"
                              className="bud-add"
                              aria-label={`Add a note for ${r.name}`}
                              onClick={() => {
                                focusNext.current = r.categoryId
                                setShown((o) => ({ ...o, [r.categoryId]: true }))
                              }}
                            >
                              <Plus size={15} aria-hidden="true" />
                              Add a note
                            </button>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
      </div>

      {error && (
        <p role="alert" className="setup-error">
          {error}
        </p>
      )}
      {loaded && (
        <div className={`bud-actions${barred ? ' is-bar' : ''}`}>
          {touched && (
            <p className="bud-sum">
              <b>
                {invalid
                  ? `${invalidCount} amount${invalidCount === 1 ? '' : 's'} to fix`
                  : [
                      dirty && `${changed.length} change${changed.length === 1 ? '' : 's'}`,
                      notesDirty && `${changedNotes.length} note${changedNotes.length === 1 ? '' : 's'}`,
                    ]
                      .filter(Boolean)
                      .join(', ')}
              </b>
              <small>{invalid || !dirty ? `${monthWord(month)} plan` : `${gap}, ${monthWord(month)} plan`}</small>
            </p>
          )}
          <span className="setup-saved" role="status">
            {saved}
          </span>
          <button
            type="button"
            className={`btn${dirty || notesDirty ? ' btn-primary' : ''}`}
            disabled={!(dirty || notesDirty) || invalid || saving}
            onClick={save}
          >
            {saving ? 'Saving…' : 'Save plan'}
          </button>
          {touched && (
            <button type="button" className="btn" onClick={undo} disabled={saving}>
              Undo
            </button>
          )}
        </div>
      )}
    </Shell>
  )
}

function Shell({ children, bare }: { children: React.ReactNode; bare?: boolean }) {
  return (
    <section className="section">
      <h2>Budget</h2>
      {bare ? children : <div className="panel setup-panel">{children}</div>}
    </section>
  )
}

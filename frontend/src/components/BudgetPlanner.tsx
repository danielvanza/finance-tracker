import { useEffect, useRef, useState } from 'react'
import { ChevronRight, Pencil, Plus, StickyNote } from 'lucide-react'
import { AMOUNT_HELP, centsToInputString, formatEuros, parseToCents } from '../money'
import { dayLabel } from '../dates'
import MonthNote from './budget/MonthNote'
import NoteChanged from './budget/NoteChanged'
import PlanShell, { PlanFailed, PlanLoading } from './budget/PlanShell'
import { keepPlan, notesSince, readKept, typedSince, type NoteDraft } from './budget/keptPlan'
import { usePace, usePlanMonth, useOpenMonth, useSavePlan, type Pace } from './budget/planData'
import {
  KINDS,
  MAX_NOTE,
  averageSpend,
  clashes,
  lastMonth,
  lastMonthFill,
  noteText,
  planRows,
  plural,
  shiftMonth,
} from './budget/plan'

type Fill = 'last' | 'avg'

const SAVED_MS = 6000

const monthWord = (label: string) => new Date(`${label}-15T12:00:00`).toLocaleDateString('en-GB', { month: 'long' })

const noteField = (key: string) => document.querySelector<HTMLElement>(`#note-${key}`)

/**
 * Plan > Budget: plan a month (this one or the next) in one list, with the balance against the target split
 * live as you type. While anything is changed, the count and Save plan stay in view at the foot of the panel,
 * and it is still there after a visit to another page.
 */
export default function BudgetPlanner() {
  const pace = usePace()
  if (pace.data) return <Planner key={pace.data.current_month} pace={pace.data} />
  return pace.isError ? <PlanFailed calls={[pace]} /> : <PlanLoading />
}

function Planner({ pace }: { pace: Pace }) {
  const current = pace.current_month
  const [kept] = useState(() => readKept(current))
  const [drafts, setDrafts] = useState<Record<number, string>>(kept?.amounts ?? {})
  const [filled, setFilled] = useState<Fill | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState('')
  const [error, setError] = useState('')
  const [ahead, setAhead] = useState(kept?.ahead ?? false)
  const [moving, setMoving] = useState(false)
  const [opened, setOpened] = useState<Record<string, boolean>>(kept?.opened ?? {})
  const [noteDrafts, setNoteDrafts] = useState<Record<string, NoteDraft>>(kept?.notes ?? {})
  const [shown, setShown] = useState<Record<number, boolean>>({})
  const [editingLast, setEditingLast] = useState(false)
  const [editingRows, setEditingRows] = useState<Record<number, boolean>>({})
  const focusNext = useRef<number | null>(null)

  const openMonth = useOpenMonth()
  const { month, last, lastFinished, incomeFailed, categories, aims, failed, data } = usePlanMonth(pace, ahead)
  const savePlan = useSavePlan(month)
  const yearBack = shiftMonth(month, -12)

  useEffect(() => {
    if (!saved) return
    const timer = window.setTimeout(() => setSaved(''), SAVED_MS)
    return () => window.clearTimeout(timer)
  }, [saved])

  useEffect(
    () => keepPlan({ current, ahead, amounts: drafts, notes: noteDrafts, opened }),
    [current, ahead, drafts, noteDrafts, opened],
  )

  if (failed.length > 0) return <PlanFailed calls={failed} />
  if (!data) return <PlanLoading />

  const { period, notes, income, lastBudget, finishedBudgets } = data
  const rows = planRows(data.thisBudget, categories)
  const lastFill = lastMonthFill(rows, lastBudget)
  const averages = averageSpend(rows, finishedBudgets)

  const valueOf = (id: number, savedCents: number) => {
    const raw = drafts[id]
    if (raw === undefined) return savedCents
    const v = parseToCents(raw)
    return v === null || v < 0 ? null : v
  }
  const values = rows.map((r) => ({ r, v: valueOf(r.id, r.savedCents) }))
  const invalid = values.find((x) => x.v === null)
  const changed = values.filter((x) => x.v !== null && x.v !== x.r.savedCents)
  const dirty = changed.length > 0
  const noteValue = (key: string, stored: string) => noteDrafts[key]?.text ?? stored
  const changedNotes = [
    { key: 'm', month, category_id: null },
    { key: 'l', month: last, category_id: null },
    ...rows.map((r) => ({ key: `c${r.categoryId}`, month, category_id: r.categoryId })),
    ...rows.map((r) => ({ key: `p${r.categoryId}`, month: last, category_id: r.categoryId })),
  ].flatMap((n) => {
    const draft = noteDrafts[n.key]
    const text = draft?.text.trim()
    if (!draft || text === noteText(notes, n.month, n.category_id)) return []
    return [{ key: n.key, month: n.month, category_id: n.category_id, text, base: draft.base }]
  })
  const clashing = changedNotes.filter((n) => clashes(notes, n))
  const notesDirty = changedNotes.length > 0
  const savable = dirty || changedNotes.length > clashing.length
  const touched = dirty || Boolean(invalid) || notesDirty
  const net = changed.reduce((s, x) => s + x.v! - x.r.savedCents, 0)
  const kindTotal = (k: string) => values.filter((x) => x.r.kind === k).reduce((s, x) => s + (x.v ?? x.r.savedCents), 0)
  const total = KINDS.reduce((s, k) => s + kindTotal(k.kind), 0)

  const editNote = (key: string, text: string, stored: string) => {
    setNoteDrafts((d) => ({ ...d, [key]: { text, base: d[key]?.base ?? stored } }))
    setSaved('')
  }
  const changedNote = (key: string) => {
    const clash = clashing.find((n) => n.key === key)
    if (!clash) return null
    const theirs = noteText(notes, clash.month, clash.category_id)
    return (
      <NoteChanged
        theirs={theirs}
        onKeepMine={() => {
          setNoteDrafts((d) => ({ ...d, [key]: { ...d[key], base: theirs } }))
          noteField(key)?.focus()
        }}
        onUseTheirs={() => {
          noteField(key)?.focus()
          setNoteDrafts((d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== key)))
        }}
      />
    )
  }
  const goTo = (id: string, categoryId: number | null) => {
    const kind = rows.find((r) => r.categoryId === categoryId)?.kind
    if (kind) setOpened((o) => ({ ...o, [kind]: true }))
    window.setTimeout(() => {
      const field = document.querySelector<HTMLElement>(`#${id}`)
      field?.scrollIntoView?.({ block: 'center' })
      field?.focus({ preventScroll: true })
    })
  }
  const hideNotes = () => {
    setShown({})
    setEditingLast(false)
    setEditingRows({})
  }
  const clearNotes = () => {
    setNoteDrafts({})
    hideNotes()
  }
  const edit = (id: number, raw: string) => {
    setDrafts((d) => ({ ...d, [id]: raw }))
    setFilled(null)
    setSaved('')
  }
  const fill = (mode: Fill, source: Map<number, number>) => {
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
  const planFor = async (toNext: boolean) => {
    if (toNext === ahead || moving) return
    setMoving(true)
    const ready = await openMonth(toNext ? shiftMonth(current, 1) : current, toNext)
    setMoving(false)
    if (!ready) return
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
    const [sentAmounts, sentNotes] = [drafts, noteDrafts]
    const result = await savePlan({ amounts: changed.map((x) => ({ id: x.r.id, cents: x.v! })), notes: changedNotes })
    setSaving(false)
    if (result.error) {
      setError(result.error)
      return
    }
    setDrafts((now) => typedSince(now, sentAmounts))
    setNoteDrafts((now) => notesSince(now, sentNotes, new Set(result.left.map((n) => n.key))))
    hideNotes()
    setFilled(null)
    if (result.left.length > 0) return
    if (result.months === 0) setSaved('Saved')
    else setSaved(`Saved for ${result.months > 1 ? `${result.months} months` : monthWord(month)}`)
  }

  const diff = total - (income ?? 0)
  const avgMonths = finishedBudgets.filter((m) => m.some((b) => (b.actual_amount_cents ?? 0) !== 0)).length
  const hasIncome = income !== null && income > 0
  const invalidCount = values.filter((x) => x.v === null).length
  const barred = touched || Boolean(saved)
  const gap = formatEuros(net) === '€0' ? 'no net change' : `${formatEuros(Math.abs(net))} ${net > 0 ? 'more' : 'less'}`

  return (
    <PlanShell busy={moving}>
      <p className="setup-note">
        {monthWord(month)} plan, {dayLabel(period.start_date)} to {dayLabel(period.end_date)}
        {ahead ? ', not started yet' : ''}. Fill from history, then change what you like. A changed amount stays for the
        months after {monthWord(month)} too; earlier months keep theirs.
      </p>

      <MonthNote
        question={ahead ? `What’s different in ${monthWord(month)}?` : 'What’s different this month?'}
        lastLabel={monthWord(last)}
        lastText={noteText(notes, last, null)}
        editingLast={editingLast || noteDrafts.l !== undefined}
        lastValue={noteValue('l', noteText(notes, last, null))}
        onEditLast={() => setEditingLast(true)}
        onChangeLast={(t) => editNote('l', t, noteText(notes, last, null))}
        lastChanged={changedNote('l')}
        yearLabel={`${monthWord(yearBack)} ${yearBack.slice(0, 4)}`}
        yearText={noteText(notes, yearBack, null)}
        value={noteValue('m', noteText(notes, month, null))}
        onChange={(t) => editNote('m', t, noteText(notes, month, null))}
        changed={changedNote('m')}
      />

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
              {incomeFailed
                ? "Last month's income didn't load, so there's nothing to compare the plan with."
                : lastFinished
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
                      {pct}%<small> of income{aims && `, aim ${aims[k.kind]}%`}</small>
                    </span>
                    <span className="meter" aria-hidden="true">
                      <i style={{ width: `${Math.min(100, pct)}%` }} />
                      {aims && <b style={{ left: `${aims[k.kind]}%` }} />}
                    </span>
                  </li>
                )
              })}
            </ul>
            {aims && (
              <p className="bud-key">
                The tick marks your target split, {aims.needs}/{aims.wants}/{aims.savings}.
              </p>
            )}
          </>
        )}
      </div>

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
                onClick={() => void planFor(toNext)}
              >
                {monthWord(toNext ? shiftMonth(current, 1) : current)}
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
      {avgMonths === 0 && <p className="bud-key">No finished month with spending to average yet.</p>}

      {rows.length === 0 && <p className="empty">No categories to plan yet.</p>}
      <div className="bud-rows">
        {rows.length > 0 && (
          <div className="bud-cols" aria-hidden="true">
            <span>Category</span>
            <span>Notes</span>
            <span>Planned</span>
          </div>
        )}
        {KINDS.map((k) => {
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
                  const figures = [
                    v !== null && v !== r.savedCents && `was ${formatEuros(r.savedCents)}`,
                    avg !== undefined && `averages ${formatEuros(avg)}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                  const before = lastMonth(r, lastBudget, lastFinished)
                  const lastNote = noteText(notes, last, r.categoryId)
                  const key = `c${r.categoryId}`
                  const lastKey = `p${r.categoryId}`
                  const thisNote = noteText(notes, month, r.categoryId)
                  const mine = noteValue(key, thisNote)
                  const showField =
                    Boolean(lastNote || mine) || shown[r.categoryId] === true || noteDrafts[key] !== undefined
                  return (
                    <li className="bud-row" key={r.id}>
                      <label className="bud-name" htmlFor={`plan-${r.id}`}>
                        {r.name}
                        {(before || figures) && (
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
                            {before && before.overCents === 0 && figures && ' · '}
                            {figures && (
                              <span className={before && before.overCents > 0 ? 'bud-figures' : undefined}>
                                {figures}
                              </span>
                            )}
                          </small>
                        )}
                        {v === null && (
                          <small className="setup-error" id={`plan-help-${r.id}`}>
                            {AMOUNT_HELP}
                          </small>
                        )}
                      </label>
                      <input
                        id={`plan-${r.id}`}
                        className="field field-num"
                        inputMode="decimal"
                        aria-label={`${r.name} planned amount`}
                        aria-invalid={v === null || undefined}
                        aria-describedby={v === null ? `plan-help-${r.id}` : undefined}
                        value={drafts[r.id] ?? centsToInputString(r.savedCents)}
                        onChange={(e) => edit(r.id, e.target.value)}
                        onFocus={(e) => e.target.select()}
                      />
                      <div className="bud-notes">
                        {(lastNote || noteDrafts[lastKey]) && (
                          <div className="bud-last-note">
                            <StickyNote size={15} aria-hidden="true" />
                            {editingRows[r.categoryId] || noteDrafts[lastKey] ? (
                              <textarea
                                id={`note-${lastKey}`}
                                className="field bud-note-field"
                                rows={1}
                                maxLength={MAX_NOTE}
                                aria-label={`${r.name} note for ${monthWord(last)}`}
                                value={noteValue(lastKey, lastNote)}
                                onChange={(e) => editNote(lastKey, e.target.value, lastNote)}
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
                        {changedNote(lastKey)}
                        {showField ? (
                          <textarea
                            id={`note-${key}`}
                            className="field bud-note-field"
                            rows={1}
                            maxLength={MAX_NOTE}
                            aria-label={`${r.name} note for ${monthWord(month)}`}
                            placeholder={`Note for ${monthWord(month)}`}
                            value={mine}
                            onChange={(e) => editNote(key, e.target.value, thisNote)}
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
                        {changedNote(key)}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </div>

      <div className={`bud-actions${barred ? ' is-bar' : ''}`}>
        {error && (
          <p role="alert" className="setup-error">
            {error}
          </p>
        )}
        {touched && (
          <p className="bud-sum">
            {invalid ? (
              <button
                type="button"
                className="bud-edit"
                onClick={() => goTo(`plan-${invalid.r.id}`, invalid.r.categoryId)}
              >
                {plural(invalidCount, 'amount')} to fix
              </button>
            ) : clashing.length > 0 ? (
              <button
                type="button"
                className="bud-edit"
                onClick={() => goTo(`note-${clashing[0].key}`, clashing[0].category_id)}
              >
                {plural(clashing.length, 'note')} to check
              </button>
            ) : (
              <b>
                {[dirty && plural(changed.length, 'change'), notesDirty && plural(changedNotes.length, 'note')]
                  .filter(Boolean)
                  .join(', ')}
              </b>
            )}
            <small>{invalid || !dirty ? `${monthWord(month)} plan` : `${gap}, ${monthWord(month)} plan`}</small>
          </p>
        )}
        <span className="setup-saved" role="status">
          {saved}
        </span>
        <button
          type="button"
          className={`btn${savable ? ' btn-primary' : ''}`}
          disabled={!savable || Boolean(invalid) || saving}
          onClick={() => void save()}
        >
          {saving ? 'Saving…' : 'Save plan'}
        </button>
        {touched && (
          <button type="button" className="btn" onClick={undo} disabled={saving}>
            Undo
          </button>
        )}
      </div>
    </PlanShell>
  )
}

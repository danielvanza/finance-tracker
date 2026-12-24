import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft } from 'lucide-react'
import type { Category, ReviewOption, ReviewTransaction, SplitInput } from '../types'
import { parseToCents, centsToInputString } from '../money'
import ReviewPayment from '../pages/transactions/ReviewPayment'
import { merchantFor } from './merchants/merchantKey'
import { dialogOpen } from './shell/keys'
import CategorySelect from './CategorySelect'
import SplitEditor from './SplitEditor'
import { splitRowsValid, type SplitRow } from './splitRows'

export interface ReviewDecision {
  category_id?: number
  is_refund: boolean
  splits?: SplitInput[]
  remember?: boolean
}

type PositiveKind = 'income' | 'refund' | 'transfer'
type Mode = 'pick' | 'other' | 'split'

interface Props {
  transaction: ReviewTransaction
  categories: Category[]
  /** Resolves once the answer is saved (or refused); the card stays until then. */
  onConfirm: (id: number, decision: ReviewDecision) => unknown
  onSkip: () => void
  /** Put focus on the first answer when the card appears (after the last one was answered). */
  focusFirst?: boolean
}

const KIND_META: Record<PositiveKind, { label: string; hint: string }> = {
  income: { label: 'Income', hint: 'Salary, interest, gifts: money the household gained.' },
  refund: { label: 'Refund', hint: 'Money back on an earlier expense: reduces that category.' },
  transfer: { label: 'Transfer', hint: "Between the household's own accounts: left out of totals." },
}

const KEYS = ['1', '2', '3']

function keyIsFree(e: KeyboardEvent) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return false
  const t = e.target as HTMLElement | null
  if (t?.closest('input, textarea, select, [contenteditable="true"], [role="listbox"], [role="combobox"]')) return false
  return !dialogOpen()
}

function optionsOf(tx: ReviewTransaction): ReviewOption[] {
  if (tx.options && tx.options.length > 0) return tx.options
  if (tx.category_id != null && tx.category_name) {
    return [{ category_id: tx.category_id, label: tx.category_name, refund: tx.is_refund }]
  }
  return []
}

export default function ReviewCard({ transaction: tx, categories, onConfirm, onSkip, focusFirst = false }: Props) {
  const options = useMemo(() => optionsOf(tx), [tx])
  const [mode, setMode] = useState<Mode>(tx.splits.length > 0 ? 'split' : options.length > 0 ? 'pick' : 'other')
  const [chosen, setChosen] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [remember, setRemember] = useState(false)
  const cardRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!focusFirst) return
    cardRef.current?.querySelector<HTMLElement>('.rev-choice, .cs-trigger')?.focus({ preventScroll: true })
  }, [focusFirst])

  const isPositive = tx.amount_cents > 0
  const isAi = tx.categorised_by === 'ai'
  const shop = merchantFor(tx.description).name

  const initialKind: PositiveKind = useMemo(() => {
    if (tx.is_refund) return 'refund'
    const cat = categories.find((c) => c.id === tx.category_id)
    if (cat?.type === 'exclude') return 'transfer'
    if (cat && cat.type !== 'income') return 'refund'
    return 'income'
  }, [tx, categories])
  const [kind, setKind] = useState<PositiveKind>(initialKind)

  const forKind = (k: PositiveKind) =>
    k === 'income'
      ? categories.filter((c) => c.type === 'income')
      : k === 'transfer'
        ? categories.filter((c) => c.type === 'exclude')
        : categories.filter((c) => ['needs', 'wants', 'savings'].includes(c.type))
  const filteredCategories = useMemo(
    () => (isPositive ? forKind(kind) : categories.filter((c) => c.type !== 'income')),
    [categories, isPositive, kind], // eslint-disable-line react-hooks/exhaustive-deps
  )

  const [selectedCategory, setSelectedCategory] = useState<number | null>(
    filteredCategories.some((c) => c.id === tx.category_id) ? tx.category_id : null,
  )
  const [splitRows, setSplitRows] = useState<SplitRow[]>(() =>
    tx.splits.length > 0
      ? tx.splits.map((s) => ({ category_id: s.category_id, amount: centsToInputString(Math.abs(s.amount_cents)) }))
      : [
          { category_id: null, amount: '' },
          { category_id: null, amount: '' },
        ],
  )

  const changeKind = (k: PositiveKind) => {
    if (k === kind) return
    setKind(k)
    const fit = forKind(k)
    if (fit.some((c) => c.id === selectedCategory)) return
    setSelectedCategory(fit.length === 1 ? fit[0].id : null)
  }

  const pressed = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!busy && document.activeElement === document.body) pressed.current?.focus()
  }, [busy])

  const answer = async (decision: ReviewDecision, option: number | null = null) => {
    if (busy) return
    pressed.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null
    setBusy(true)
    setChosen(option)
    try {
      await onConfirm(tx.id, decision)
    } catch {
    } finally {
      setBusy(false)
      setChosen(null)
    }
  }

  const pick = (i: number) => {
    const o = options[i]
    if (!o) return
    answer({ category_id: o.category_id, is_refund: o.refund, ...(remember && !o.refund ? { remember: true } : {}) }, i)
  }

  const isRefund = isPositive && kind === 'refund'
  const sign = isPositive ? 1 : -1
  const canConfirm = mode === 'split' ? splitRowsValid(splitRows, tx.amount_cents) : selectedCategory != null
  const confirmOther = () => {
    if (!canConfirm) return
    if (mode === 'split') {
      answer({
        is_refund: isRefund,
        splits: splitRows.map((r) => ({ category_id: r.category_id!, amount_cents: parseToCents(r.amount)! * sign })),
      })
    } else {
      answer({
        category_id: selectedCategory ?? undefined,
        is_refund: isRefund,
        ...(remember && !isRefund ? { remember: true } : {}),
      })
    }
  }

  const keys = useRef({ pick, onSkip, mode, busy })
  keys.current = { pick, onSkip, mode, busy }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = keys.current
      const onScreen = cardRef.current?.checkVisibility?.() ?? true
      if (k.mode !== 'pick' || k.busy || !onScreen || !keyIsFree(e)) return
      const n = KEYS.indexOf(e.key)
      if (n >= 0 && n < options.length) {
        e.preventDefault()
        k.pick(n)
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault()
        k.onSkip()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [options.length])

  const canRemember = {
    pick: options.some((o) => !o.refund),
    other: !isRefund,
    split: false,
  }[mode]
  const orRefund = mode === 'pick' && options.some((o) => o.refund)

  return (
    <div className={`panel rev${busy ? ' is-saving' : ''}`} ref={cardRef}>
      <ReviewPayment tx={tx} />

      {mode === 'pick' && (
        <>
          <p className="rev-ask" id={`rev-ask-${tx.id}`}>
            {isAi ? 'Claude wasn’t sure. Which is it?' : 'Which is it?'}
          </p>
          <div className="rev-choices" role="group" aria-labelledby={`rev-ask-${tx.id}`}>
            {options.map((o, i) => (
              <button
                key={`${o.category_id}-${o.refund}`}
                type="button"
                className={`rev-choice${i === 0 && isAi ? ' is-guess' : ''}${chosen === i ? ' is-chosen' : ''}`}
                aria-keyshortcuts={KEYS[i]}
                disabled={busy}
                onClick={() => pick(i)}
              >
                <span className="rev-choice-name">{o.label}</span>
                {i === 0 && isAi && <span className="rev-choice-note">Claude’s guess</span>}
                {chosen === i ? (
                  <Check className="rev-choice-tick" size={18} aria-hidden="true" />
                ) : (
                  <kbd className="rev-key" aria-hidden="true">
                    {KEYS[i]}
                  </kbd>
                )}
              </button>
            ))}
          </div>
          <div className="rev-more">
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setMode('other')}>
              Something else…
            </button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setMode('split')}>
              Split
            </button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={onSkip} aria-keyshortcuts="S">
              Skip
            </button>
          </div>
        </>
      )}

      {mode !== 'pick' && (
        <div className="rev-decide">
          {mode === 'other' && isPositive && (
            <div className="form-row">
              <span className="lab">What is this money?</span>
              <div role="radiogroup" aria-label="Incoming money kind" className="seg seg-fill">
                {(Object.keys(KIND_META) as PositiveKind[]).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => changeKind(k)}>
                    {KIND_META[k].label}
                  </button>
                ))}
              </div>
              <p className="tx-hint">{KIND_META[kind].hint}</p>
            </div>
          )}

          <div className="form-row">
            <span className="lab" id={`rev-cat-${tx.id}`}>
              {mode === 'split' ? 'Split into parts' : 'Category'}
            </span>
            {mode === 'split' ? (
              <SplitEditor
                totalAmount={tx.amount_cents}
                categories={filteredCategories}
                rows={splitRows}
                onChange={setSplitRows}
                seededRefunds={tx.splits.map((s) => s.is_refund)}
              />
            ) : (
              <CategorySelect
                categories={filteredCategories}
                value={selectedCategory}
                onChange={setSelectedCategory}
                labelledBy={`rev-cat-${tx.id}`}
              />
            )}
          </div>

          <div className="rev-actions">
            <button type="button" className="btn btn-primary" onClick={confirmOther} disabled={!canConfirm || busy}>
              {mode === 'split' ? 'Confirm split' : isRefund ? 'Confirm refund' : 'Confirm category'}
            </button>
            {options.length > 0 ? (
              <button type="button" className="btn" onClick={() => setMode('pick')} disabled={busy}>
                <ChevronLeft size={15} aria-hidden="true" />
                Back
              </button>
            ) : (
              <button type="button" className="btn" onClick={onSkip} disabled={busy}>
                Skip
              </button>
            )}
          </div>
        </div>
      )}

      {tx.can_remember && canRemember && (
        <label className="rev-remember">
          <input type="checkbox" role="switch" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>
            Remember {shop} {orRefund ? 'unless it is a refund' : 'for next time'}
          </span>
        </label>
      )}
    </div>
  )
}

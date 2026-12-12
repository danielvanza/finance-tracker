import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { api } from '../api'
import { formatCents } from '../money'
import type { Transaction } from '../types'
import ReviewCard, { type ReviewDecision } from '../components/ReviewCard'
import ErrorBanner from '../components/ErrorBanner'
import { describeApiError } from '../components/apiError'
import SplitModal from '../components/SplitModal'
import CsvChip from '../components/reports/CsvChip'
import { MerchantSheetProvider, MerchantsView, ViewSwitch, type MerchantView } from '../components/merchants'
import TransactionsToolbar from './transactions/TransactionsToolbar'
import TransactionsTable from './transactions/TransactionsTable'
import SelectionBar from './transactions/SelectionBar'
import {
  chipsFromParams,
  filterTransactions,
  hasFilters,
  NO_CHIPS,
  paramsFromChips,
  type ListFilters,
  type MonthRange,
} from './transactions/filters'
import { categoriseRows, confirmRows, deleteRows, describeOutcome, type BulkOutcome } from './transactions/bulk'
import type { Category } from '../types'
import { answerLine, undoAnswer, undoneLine, type Answer } from './transactions/answer'

const NOTE_MS = 8000
const SORTED_MS = 2600 // how long "All sorted" stays before it folds away

export default function Transactions() {
  const qc = useQueryClient()
  const [showReview, setShowReview] = useState(true)
  const [skippedIds, setSkippedIds] = useState<number[]>([])
  const [splitTx, setSplitTx] = useState<Transaction | null>(null)
  const [actionError, setActionError] = useState('')
  const [view, setView] = useState<MerchantView>('transactions')
  // Payments answered on this visit (with the ones that followed), so the bar can show how far along the queue is.
  const [cleared, setCleared] = useState(0)
  const [allSorted, setAllSorted] = useState(false)

  // The search and the filter chips live in the URL (?q=, review=1, month=1, category=<id>, source=ing,
  // over=1): Back returns to them, and a link (Month's, the command palette's) can open them. The URL is
  // the only copy of the chips; the box keeps its own text so typing never waits on the router, the URL
  // follows it, and a URL we didn't write (another search link while on this page) replaces it.
  const [params, setParams] = useSearchParams()
  const urlQ = params.get('q') ?? ''
  const [q, setQLocal] = useState(urlQ)
  const written = useRef(new Set<string>())
  useEffect(() => {
    if (urlQ === q) written.current.clear()
    else if (!written.current.has(urlQ)) setQLocal(urlQ)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlQ])
  // One call per change: router updates are not queued, so two in a row would overwrite each other.
  const writeParams = (patch: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const [key, value] of Object.entries(patch)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        return next
      },
      { replace: true },
    )
  const setQ = (value: string) => {
    setQLocal(value)
    written.current.add(value)
    writeParams({ q: value })
  }
  const urlChips = chipsFromParams(params)
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [bulkError, setBulkError] = useState<{ title: string; message: string } | null>(null)
  // After a person corrects a payment the app sorted by itself: offer to always ask about its shop.
  const [offer, setOffer] = useState<{ tx: Transaction; category: string; asked?: string } | null>(null)

  const {
    data: transactions = [],
    isLoading: listLoading,
    error: listError,
  } = useQuery({
    queryKey: ['transactions', 'list'],
    queryFn: () => api.getTransactions(),
  })
  // The review queue is its own count: filtering or loading the list must not change it.
  const { data: waiting } = useQuery({
    queryKey: ['transactions', 'to-review'],
    queryFn: () => api.getTransactions({ confirmed: 'false' }),
  })
  const reviewCount = waiting ? waiting.length : null
  // "This month" is the financial month the pace endpoint names, never the calendar.
  const { data: pace } = useQuery({ queryKey: ['pace', 'current'], queryFn: () => api.getPace() })
  const month: MonthRange | null =
    pace && pace.month === pace.current_month ? { start: pace.start_date, end: pace.end_date, label: pace.month } : null
  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: () => api.getCategories(),
  })
  const {
    data: reviewTx,
    isLoading: reviewLoading,
    error: reviewError,
  } = useQuery({
    queryKey: ['review', skippedIds],
    queryFn: () => api.getNextReview(skippedIds),
    enabled: showReview,
  })

  // A category that no longer exists (an old address) filters nothing.
  const known =
    urlChips.categoryId == null || categories.length === 0 || categories.some((c) => c.id === urlChips.categoryId)
  const filters: ListFilters = { q, ...urlChips, categoryId: known ? urlChips.categoryId : null }
  const visible = useMemo(
    () => filterTransactions(transactions, filters, month),
    [transactions, q, params, month, known], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const pickedRows = useMemo(() => visible.filter((t) => picked.has(t.id)), [visible, picked])
  const narrowed = hasFilters(filters)

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['transactions'] })
    qc.invalidateQueries({ queryKey: ['review'] })
  }

  // The last answer from the review card, said once above the chat button with an Undo. It goes on the
  // next answer, on Skip, after a few seconds, and when the page is left.
  const [note, setNote] = useState<{ line: string; answer: Answer | null; n: number } | null>(null)
  // Held while focus is inside it (keyed by the line, so a removed button can't leave the next line held).
  const [heldNote, setHeldNote] = useState<number | null>(null)
  const noteSeq = useRef(0)
  const noteHeld = note != null && heldNote === note.n
  useEffect(() => {
    if (!note || noteHeld) return
    const timer = window.setTimeout(() => setNote(null), NOTE_MS)
    return () => window.clearTimeout(timer)
  }, [note, noteHeld])

  // After Confirm or Skip the next card takes focus on its category, so the keyboard carries on.
  const focusNext = useRef(false)

  const handleConfirm = async (id: number, decision: ReviewDecision) => {
    focusNext.current = true
    setActionError('')
    setNote(null)
    const queue = {
      queryKey: ['transactions', 'to-review'],
      queryFn: () => api.getTransactions({ confirmed: 'false' }),
    }
    // What was waiting before the answer, so what left the queue with it can be told apart afterwards.
    let before: Transaction[] | null = null
    try {
      before = qc.getQueryData<Transaction[]>(queue.queryKey) ?? (await qc.fetchQuery(queue))
    } catch {
      /* the answer still goes through; there is just no Undo for it */
    }
    const row = reviewTx?.id === id ? reviewTx : before?.find((t) => t.id === id)
    try {
      await api.patchTransaction(id, { ...decision, confirmed: true })
    } catch (e) {
      setActionError(describeApiError(e))
      return
    }
    setSkippedIds((prev) => prev.filter((sid) => sid !== id))
    let followed: number[] | null = null
    if (before) {
      try {
        const after = new Set((await qc.fetchQuery({ ...queue, staleTime: 0 })).map((t) => t.id))
        followed = before.filter((t) => t.id !== id && !after.has(t.id)).map((t) => t.id)
      } catch {
        /* unknown: no Undo, rather than one that might miss rows */
      }
    }
    setCleared((n) => n + 1 + (followed?.length ?? 0))
    invalidate()
    if (row == null) return
    const split = decision.splits != null
    const answer: Answer | null =
      followed == null
        ? null
        : {
            id,
            description: row.description,
            categoryId: split ? null : (decision.category_id ?? null),
            followed,
            remember: decision.remember === true,
          }
    const what = split ? 'split' : (categories.find((c) => c.id === decision.category_id)?.name ?? 'its category')
    setNote({ line: answerLine(row.description, what, answer), answer, n: ++noteSeq.current })
  }

  const handleSkip = (id: number) => {
    focusNext.current = true
    setNote(null)
    setSkippedIds((prev) => [...prev, id])
  }

  const undo = async () => {
    const answer = note?.answer
    if (!answer) return
    setNote(null)
    setActionError('')
    const result = await undoAnswer(answer)
    invalidate()
    if (result.problem) setBulkError(result.problem)
    else setNote({ line: undoneLine(answer, result.reverted), answer: null, n: ++noteSeq.current })
  }

  const handleDelete = async (tx: Transaction) => {
    if (
      !window.confirm(
        `Delete manual transaction "${tx.description}" (${tx.amount_cents < 0 ? '-' : '+'}${formatCents(Math.abs(tx.amount_cents))})?`,
      )
    )
      return
    setActionError('')
    try {
      await api.deleteTransaction(tx.id)
      invalidate()
    } catch (e) {
      setActionError(describeApiError(e))
    }
  }

  const clearFilters = () => {
    setQLocal('')
    written.current.add('')
    writeParams({ q: null, ...paramsFromChips(NO_CHIPS) })
  }

  const togglePick = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })

  const leaveSelecting = () => {
    setSelecting(false)
    setPicked(new Set())
    setBulkError(null)
  }

  // No bulk endpoint: one PATCH per row, and the rows that failed stay ticked.
  const runBulk = async (rows: typeof pickedRows, job: () => Promise<BulkOutcome>) => {
    setBusy(true)
    setBulkError(null)
    setActionError('')
    const outcome = await job()
    setBusy(false)
    setPicked((prev) => {
      const next = new Set(prev)
      outcome.done.forEach((id) => next.delete(id))
      return next
    })
    setBulkError(describeOutcome(rows.length, outcome))
    invalidate()
  }

  const bulkConfirm = () => {
    const rows = pickedRows.filter((t) => !t.confirmed)
    return runBulk(rows, () => confirmRows(rows))
  }
  const bulkCategory = (id: number) => {
    const category = categories.find((c: Category) => c.id === id)
    if (!category) return
    return runBulk(pickedRows, () => categoriseRows(pickedRows, category))
  }
  const changeCategory = async (tx: Transaction, id: number) => {
    const category = categories.find((c: Category) => c.id === id)
    if (!category) return
    setActionError('')
    const outcome = await categoriseRows([tx], category)
    invalidate()
    if (outcome.left.length > 0) {
      setActionError(`${tx.description} didn't change. Try again.`)
      return
    }
    const sortedByItself = tx.categorised_by === 'ai' || tx.categorised_by === 'rule'
    setOffer(sortedByItself ? { tx, category: category.name } : null)
  }
  const countsIn = async (tx: Transaction, target: string | null) => {
    setActionError('')
    try {
      await api.setCountsIn(tx.id, target)
    } catch (e) {
      setActionError(`${tx.description} didn't move: ${describeApiError(e)}`)
    }
    invalidate()
    qc.invalidateQueries({ queryKey: ['pace'] })
    qc.invalidateQueries({ queryKey: ['dashboard'] })
  }
  const alwaysAsk = async () => {
    if (!offer) return
    setActionError('')
    try {
      const { removed_rules } = await api.alwaysAsk(offer.tx.id)
      const rule = removed_rules.length > 0 ? ` The rule “${removed_rules.join('”, “')}” is gone.` : ''
      setOffer({
        ...offer,
        asked: `From now on you'll be asked about each payment there.${rule} Undo it on the Rules page.`,
      })
      qc.invalidateQueries({ queryKey: ['ask-shops'] })
      qc.invalidateQueries({ queryKey: ['rules'] })
    } catch (e) {
      setActionError(describeApiError(e))
    }
  }

  const bulkDelete = () => {
    const n = pickedRows.length
    if (!window.confirm(`Delete ${n} manual transaction${n === 1 ? '' : 's'}?`)) return
    return runBulk(pickedRows, () => deleteRows(pickedRows))
  }

  const reviewSkeleton = showReview && reviewLoading && reviewCount !== 0
  const onlySkippedLeft = showReview && !reviewTx && !reviewLoading && !reviewError && skippedIds.length > 0
  const reviewVisible = (showReview && !!reviewTx) || reviewSkeleton || onlySkippedLeft
  // Put away with Later: one line keeps the count and brings the card back.
  const reviewParked = !reviewVisible && !allSorted && reviewCount != null && reviewCount > 0
  const total = cleared + (reviewCount ?? 0)

  // The queue emptied on this visit: say so for a moment, then fold away.
  useEffect(() => {
    if (cleared > 0 && reviewCount === 0 && skippedIds.length === 0) setAllSorted(true)
  }, [cleared, reviewCount, skippedIds.length])
  useEffect(() => {
    if (!allSorted) return
    const timer = window.setTimeout(() => setAllSorted(false), SORTED_MS)
    return () => window.clearTimeout(timer)
  }, [allSorted])

  return (
    <MerchantSheetProvider>
      <div className="tx-page">
        {/* The Payments | Trends switch above names the page; this heading is for screen readers. */}
        <h1 className="sr-only">Payments</h1>

        {actionError && <ErrorBanner message={actionError} onDismiss={() => setActionError('')} />}
        {bulkError && (
          <ErrorBanner title={bulkError.title} message={bulkError.message} onDismiss={() => setBulkError(null)} />
        )}
        {showReview && reviewError && <ErrorBanner message={describeApiError(reviewError)} />}
        {offer && (
          <div className="panel tx-offer" role="status">
            {offer.asked ? (
              <p>
                <strong>{offer.tx.description}</strong> is always asked about. {offer.asked}
              </p>
            ) : (
              <>
                <p>
                  Moved to {offer.category}. Does <strong>{offer.tx.description}</strong> sell a bit of everything? Then
                  the app asks about each payment there instead of guessing.
                </p>
                <button type="button" className="btn btn-sm" onClick={alwaysAsk}>
                  Always ask about this shop
                </button>
              </>
            )}
            <button type="button" className="btn btn-sm" onClick={() => setOffer(null)}>
              {offer.asked ? 'OK' : 'No, just this one'}
            </button>
          </div>
        )}

        <div className={`tx-layout${reviewVisible || allSorted ? ' has-review' : ''}`}>
          {reviewParked && (
            <div className="panel tx-parked">
              <p className="num">{reviewCount} to sort</p>
              <button type="button" className="btn btn-sm" onClick={() => setShowReview(true)}>
                Sort now
              </button>
            </div>
          )}

          {(reviewVisible || allSorted) && (
            <section className="tx-review" aria-labelledby="tx-review-title">
              <div className="tx-review-head">
                <h2 id="tx-review-title">{allSorted && !reviewVisible ? 'Sorted' : 'To sort'}</h2>
                {reviewVisible && (
                  <span className="tx-review-count num">
                    {[
                      reviewCount != null && `${reviewCount} left`,
                      skippedIds.length > 0 && `${skippedIds.length} skipped`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                )}
                {reviewVisible && (
                  <button type="button" className="btn btn-sm btn-quiet" onClick={() => setShowReview(false)}>
                    Later
                  </button>
                )}
              </div>
              {cleared > 0 && total > 0 && (
                <div
                  className="tx-progress"
                  role="progressbar"
                  aria-label="Sorted on this visit"
                  aria-valuemin={0}
                  aria-valuemax={total}
                  aria-valuenow={cleared}
                >
                  <i style={{ width: `${(cleared / total) * 100}%` }} />
                </div>
              )}

              {reviewSkeleton && (
                <span className="skeleton tx-skel-review" aria-busy="true" aria-label="Loading the next transaction" />
              )}

              {showReview && reviewTx && (
                <ReviewCard
                  key={reviewTx.id}
                  transaction={reviewTx}
                  categories={categories}
                  onConfirm={handleConfirm}
                  onSkip={() => handleSkip(reviewTx.id)}
                  focusFirst={focusNext.current}
                />
              )}

              {onlySkippedLeft && (
                <div className="panel tx-skipped">
                  <p>
                    {skippedIds.length} skipped. Sort {skippedIds.length > 1 ? 'them' : 'it'} now?
                  </p>
                  <button type="button" className="btn btn-primary" onClick={() => setSkippedIds([])}>
                    Sort skipped
                  </button>
                </div>
              )}

              {allSorted && !reviewVisible && (
                <div className="panel tx-allsorted" role="status">
                  <span className="tx-allsorted-mark" aria-hidden="true">
                    <Check size={22} strokeWidth={2.5} />
                  </span>
                  <p>
                    <strong>All sorted.</strong>{' '}
                    {cleared === 1 ? 'That payment counts' : `These ${cleared} payments count`} from now on.
                  </p>
                </div>
              )}
            </section>
          )}

          <section className={`tx-list${view === 'transactions' ? ' is-transactions' : ''}`} aria-label="All payments">
            {view === 'merchants' ? (
              <MerchantsView onView={setView} />
            ) : (
              <>
                <TransactionsToolbar
                  filters={filters}
                  categories={categories}
                  reviewCount={reviewCount}
                  monthKnown={month != null}
                  shown={visible.length}
                  total={transactions.length}
                  counted={!listLoading && !listError}
                  active={narrowed}
                  onSearch={setQ}
                  onChange={(patch) => writeParams(paramsFromChips(patch))}
                  onClear={clearFilters}
                  actions={
                    transactions.length > 0 && (
                      <>
                        <ViewSwitch value="transactions" onChange={setView} />
                        <button
                          type="button"
                          className="btn btn-sm btn-quiet"
                          aria-pressed={selecting}
                          onClick={() => (selecting ? leaveSelecting() : setSelecting(true))}
                        >
                          {selecting ? 'Done' : 'Select'}
                        </button>
                        <CsvChip rows={visible} className="btn btn-sm btn-quiet" />
                      </>
                    )
                  }
                />
                {listError ? (
                  <ErrorBanner title="Transactions didn't load" message={describeApiError(listError)} />
                ) : listLoading ? (
                  <div className="panel tx-panel" aria-busy="true" aria-label="Loading transactions">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <span key={i} className="skeleton tx-skel-row" />
                    ))}
                  </div>
                ) : (
                  <TransactionsTable
                    transactions={visible}
                    categories={categories}
                    onCategory={changeCategory}
                    onCountsIn={countsIn}
                    setSplitTx={setSplitTx}
                    handleDelete={handleDelete}
                    filtered={narrowed}
                    selecting={selecting}
                    picked={picked}
                    onPick={togglePick}
                    onClear={clearFilters}
                  />
                )}
              </>
            )}
          </section>
        </div>

        <div role="status" aria-live="polite">
          {note && (
            <div className="tx-note" onFocus={() => setHeldNote(note.n)} onBlur={() => setHeldNote(null)}>
              <span>{note.line}</span>
              {note.answer && (
                <button type="button" className="btn btn-sm" onClick={undo}>
                  Undo
                </button>
              )}
            </div>
          )}
        </div>

        {selecting && pickedRows.length > 0 && (
          <SelectionBar
            rows={pickedRows}
            categories={categories}
            busy={busy}
            onConfirm={bulkConfirm}
            onCategory={bulkCategory}
            onDelete={bulkDelete}
            onClear={() => {
              setPicked(new Set())
              setBulkError(null)
            }}
          />
        )}

        {splitTx && (
          <SplitModal
            transaction={splitTx}
            categories={categories}
            onClose={() => setSplitTx(null)}
            onSaved={invalidate}
          />
        )}
      </div>
    </MerchantSheetProvider>
  )
}

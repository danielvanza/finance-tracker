import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, X } from 'lucide-react'
import { api, ApiError } from '../api'
import { formatCents } from '../money'
import type { AnsweredTransaction, Category, Transaction } from '../types'
import ReviewCard, { type ReviewDecision } from '../components/ReviewCard'
import ErrorBanner from '../components/ErrorBanner'
import { describeApiError } from '../components/apiError'
import { useNotice } from '../components/notice/useNotice'
import SplitModal from '../components/SplitModal'
import CsvChip from '../components/reports/CsvChip'
import { MerchantSheetProvider, MerchantsView, ViewSwitch } from '../components/merchants'
import TransactionsToolbar from './transactions/TransactionsToolbar'
import TransactionsTable from './transactions/TransactionsTable'
import SelectionBar from './transactions/SelectionBar'
import {
  chipsFromParams,
  filterTransactions,
  hasFilters,
  monthsWith,
  NO_CHIPS,
  paramsFromChips,
  THIS_MONTH,
  type ListFilters,
} from './transactions/filters'
import {
  canConfirm,
  categoriseRows,
  confirmRows,
  deleteRows,
  intoCategory,
  type BulkOutcome,
} from './transactions/bulk'
import { changesOf, ruleUndo, type Change } from './transactions/changes'
import { ALL, shopOf, useChanges, WAITING } from './transactions/useChanges'
import { monthName } from './transactions/monthName'
import { usePlace } from './transactions/usePlace'
import { plural } from '../plural'

const MARKED_MS = 2000
const NO_ROWS: Transaction[] = []
const NO_CATEGORIES: Category[] = []

export default function Transactions() {
  const qc = useQueryClient()
  const notify = useNotice()
  const { paint, refresh, tell } = useChanges()

  const [params, setParams] = useSearchParams()
  const urlQ = params.get('q') ?? ''
  const [q, setQLocal] = useState(urlQ)
  const written = useRef(new Set<string>())
  useEffect(() => {
    if (urlQ === q) written.current.clear()
    else if (!written.current.has(urlQ)) setQLocal(urlQ)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlQ])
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
  const byShop = params.get('view') === 'shops'

  const [showReview, setShowReview] = useState(urlChips.categoryId == null || urlChips.needsReview)
  const [sortingAt, setSortingAt] = useState<string | null>(null)
  const [skippedIds, setSkippedIds] = useState<number[]>([])
  const [cleared, setCleared] = useState(0)
  const [sortedClosed, setSortedClosed] = useState(false)
  const [undoLast, setUndoLast] = useState<(() => Promise<string>) | null>(null)
  const [splitTx, setSplitTx] = useState<Transaction | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [bulkProblem, setBulkProblem] = useState('')

  const list = useQuery(ALL)
  const transactions = list.data ?? NO_ROWS
  const { data: waiting } = useQuery(WAITING)
  const { data: pace } = useQuery({ queryKey: ['pace', 'current'], queryFn: () => api.getPace() })
  const thisMonth = pace?.current_month ?? null
  const categoryList = useQuery({ queryKey: ['categories'], queryFn: () => api.getCategories() })
  const categories = categoryList.data ?? NO_CATEGORIES
  const review = useQuery({
    queryKey: ['review', skippedIds],
    queryFn: () => api.getNextReview(skippedIds),
    enabled: showReview,
  })
  const reviewTx = categoryList.data && review.data

  const known =
    urlChips.categoryId == null || categories.length === 0 || categories.some((c) => c.id === urlChips.categoryId)
  const filters: ListFilters = { q, ...urlChips, categoryId: known ? urlChips.categoryId : null }
  const listQ = useDeferredValue(q)
  const visible = useMemo(
    () => filterTransactions(transactions, { ...filters, q: listQ }, thisMonth),
    [transactions, listQ, params, thisMonth, known], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const months = useMemo(() => monthsWith(transactions), [transactions])
  const pickedRows = useMemo(() => visible.filter((t) => picked.has(t.id)), [visible, picked])
  const narrowed = hasFilters(filters)
  const onlyThisMonth = filters.month === THIS_MONTH && !hasFilters({ ...filters, month: null })
  const [shown, setShown] = usePlace(list.data !== undefined)

  const [marked, setMarked] = useState<number | null>(null)
  const askedFor = Number(params.get('tx'))
  useEffect(() => {
    const at = askedFor ? visible.findIndex((t) => t.id === askedFor) : -1
    if (at < 0) return
    if (at >= shown) setShown(at + 1)
    setMarked(askedFor)
    writeParams({ tx: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askedFor, visible])
  useEffect(() => {
    if (marked == null) return
    document.querySelector(`#tx-${marked}`)?.scrollIntoView({ block: 'center' })
    const timer = window.setTimeout(() => setMarked(null), MARKED_MS)
    return () => window.clearTimeout(timer)
  }, [marked])

  const failed = useCallback(
    (e: unknown, what = 'Not saved.') => {
      notify({ text: `${what} ${describeApiError(e)}`, tone: 'error' })
      if (e instanceof ApiError && e.status === 404) void refresh()
    },
    [notify, refresh],
  )
  const listNow = useCallback(() => qc.getQueryData<Transaction[]>(ALL.queryKey) ?? qc.fetchQuery(ALL), [qc])

  const focusNext = useRef(false)

  const handleConfirm = async (id: number, decision: ReviewDecision) => {
    focusNext.current = true
    let changes: Change[]
    let answered: AnsweredTransaction
    let rule: (() => Promise<unknown>) | null | undefined
    try {
      const others = (await listNow()).filter((t) => t.id !== id)
      const before = reviewTx?.id === id ? [reviewTx, ...others] : await listNow()
      const rules = decision.remember ? await api.getRules() : []
      answered = await api.patchTransaction(id, { ...decision, confirmed: true })
      changes = changesOf(before, answered)
      if (answered.rule_made) rule = await ruleUndo(rules).catch(() => null)
    } catch (e) {
      failed(e)
      return
    }
    const gone = new Set(changes.map((c) => c.was.id))
    setSkippedIds((prev) => (prev.some((sid) => gone.has(sid)) ? prev.filter((sid) => !gone.has(sid)) : prev))
    setCleared((n) => n + changes.length)
    setSortedClosed(false)
    const who = shopOf(answered)
    const undo = tell({
      text:
        (decision.splits ? `Split ${who} into parts.` : `Sorted ${who} as ${answered.category_name}.`) +
        (answered.rule_made ? ' Remembered for next time.' : ''),
      who,
      changes,
      own: 1,
      ask: answered.can_always_ask && !answered.rule_made ? answered : undefined,
      rule,
      onBack: (n) => {
        setCleared((c) => c - n)
        setUndoLast(null)
      },
    })
    setUndoLast(() => undo)
    paint(changes.map((c) => c.now))
    await refresh()
  }

  const undoLastAnswer = async () => {
    if (!undoLast) return
    setUndoLast(null)
    try {
      notify({ text: await undoLast() })
    } catch (e) {
      setUndoLast(() => undoLast)
      failed(e, 'Not undone.')
    }
  }

  const handleSkip = (id: number) => {
    focusNext.current = true
    setSkippedIds((prev) => [...prev, ...(reviewTx?.same_shop_ids ?? [id])])
  }

  const saidOne = useCallback(
    (tx: Transaction, answered: AnsweredTransaction, before: Transaction[]) => {
      const changes = changesOf(before, answered)
      const who = shopOf(tx)
      const parts = answered.splits.length
      paint(changes.map((c) => c.now))
      void refresh()
      tell({
        text: parts > 0 ? `Split ${who} into ${parts} parts.` : `Moved ${who} to ${answered.category_name}.`,
        who,
        changes,
        own: 1,
        ask: answered.can_always_ask ? answered : undefined,
      })
    },
    [paint, refresh, tell],
  )

  const changeCategory = useCallback(
    async (tx: Transaction, id: number) => {
      const category = categories.find((c) => c.id === id)
      if (!category) return
      try {
        const before = await listNow()
        saidOne(tx, await api.patchTransaction(tx.id, intoCategory(tx, category)), before)
      } catch (e) {
        failed(e, `${shopOf(tx)} didn't change.`)
      }
    },
    [categories, listNow, saidOne, failed],
  )

  const countsIn = useCallback(
    async (tx: Transaction, target: string | null) => {
      const own = tx.counts_in ?? null
      const count = async (from: string | null, to: string | null) => {
        await qc.cancelQueries({ queryKey: ['transactions'] })
        paint([{ ...tx, counts_in: to }])
        try {
          await api.setCountsIn(tx.id, to)
        } catch (e) {
          paint([{ ...tx, counts_in: from }])
          throw e
        } finally {
          void refresh()
        }
      }
      try {
        await count(own, target)
        const month = target ?? tx.bank_month
        notify({
          text: `${shopOf(tx)} now counts in ${month ? monthName(month) : 'its own month'}.`,
          undo: () => count(target, own),
        })
      } catch (e) {
        failed(e, `${shopOf(tx)} didn't move.`)
      }
    },
    [qc, paint, refresh, notify, failed],
  )

  const handleDelete = useCallback(
    async (tx: Transaction) => {
      const amount = `${tx.amount_cents < 0 ? '-' : '+'}${formatCents(Math.abs(tx.amount_cents))}`
      if (!window.confirm(`Delete “${tx.description}” (${amount})? This cannot be undone.`)) return
      try {
        await api.deleteTransaction(tx.id)
        void qc.invalidateQueries({ queryKey: ['transactions'] })
        notify({ text: `Deleted ${tx.description}.` })
      } catch (e) {
        failed(e, `${tx.description} is still here.`)
      }
    },
    [qc, notify, failed],
  )

  const clearFilters = () => {
    setQLocal('')
    written.current.add('')
    writeParams({ q: null, tx: null, ...paramsFromChips(NO_CHIPS) })
  }

  const togglePick = useCallback(
    (id: number) =>
      setPicked((prev) => {
        const next = new Set(prev)
        if (!next.delete(id)) next.add(id)
        return next
      }),
    [setPicked],
  )

  const clearPicked = () => {
    setPicked(new Set())
    setBulkProblem('')
  }
  const leaveSelecting = () => {
    setSelecting(false)
    clearPicked()
  }
  const unpick = (ids: number[]) =>
    setPicked((prev) => {
      const next = new Set(prev)
      for (const id of ids) next.delete(id)
      return next
    })

  const runBulk = async (job: (before: Transaction[]) => Promise<BulkOutcome>, said: (payments: string) => string) => {
    setBusy(true)
    setBulkProblem('')
    try {
      const { saved, changes, problem } = await job(await listNow())
      unpick(saved.map((t) => t.id))
      setBulkProblem(problem)
      if (saved.length === 0) return
      paint(changes.map((c) => c.now))
      void refresh()
      const who = saved.length === 1 ? shopOf(saved[0]) : plural(saved.length, 'payment')
      tell({ text: said(who), who, changes, own: saved.length })
    } catch (e) {
      setBulkProblem(`Nothing was saved. ${describeApiError(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const bulkConfirm = () => {
    const rows = pickedRows.filter((t) => !t.confirmed && canConfirm(t))
    return runBulk(
      (before) => confirmRows(rows, before),
      (who) => `Confirmed ${who}.`,
    )
  }
  const bulkCategory = (id: number) => {
    const category = categories.find((c) => c.id === id)
    if (!category) return
    return runBulk(
      (before) => categoriseRows(pickedRows, before, category),
      (who) => `Moved ${who} to ${category.name}.`,
    )
  }
  const bulkDelete = async () => {
    if (!window.confirm(`Delete ${plural(pickedRows.length, 'payment')}? This cannot be undone.`)) return
    setBusy(true)
    const { deleted, problem } = await deleteRows(pickedRows)
    setBusy(false)
    unpick(deleted)
    setBulkProblem(problem)
    if (deleted.length > 0) notify({ text: `Deleted ${plural(deleted.length, 'payment')}.` })
    void qc.invalidateQueries({ queryKey: ['transactions'] })
  }

  const reviewCount = waiting ? waiting.length : null
  const skipped = waiting ? skippedIds.filter((id) => waiting.some((t) => t.id === id)).length : skippedIds.length
  const reviewSkeleton = showReview && (review.isLoading || categoryList.isLoading) && reviewCount !== 0
  const onlySkippedLeft = showReview && review.data === null && skipped > 0
  const reviewVisible = (showReview && !!reviewTx) || reviewSkeleton || onlySkippedLeft
  const allSorted = cleared > 0 && reviewCount === 0 && !reviewVisible && !sortedClosed
  const reviewError = review.error ?? categoryList.error
  const reviewParked = !reviewVisible && reviewCount != null && reviewCount > 0
  const total = cleared + (reviewCount ?? 0)

  const filterKey = JSON.stringify(filters)
  const searching = q.trim() !== '' || (narrowed && !filters.needsReview)
  const makeRoom = searching && sortingAt !== filterKey

  return (
    <MerchantSheetProvider>
      <div className="tx-page">
        <h1 className="sr-only">Payments</h1>

        {showReview && reviewError && (
          <ErrorBanner
            title="The next payment to sort didn't load"
            message={describeApiError(reviewError)}
            onRetry={() => void (review.error ? review.refetch() : categoryList.refetch())}
          />
        )}

        <div className={`tx-layout${makeRoom ? ' is-narrowed' : ''}`}>
          {(reviewParked || (reviewVisible && makeRoom)) && (
            <div className={`panel tx-parked${reviewParked ? '' : ' is-stand-in'}`}>
              <p className="num">{reviewCount} to sort</p>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setShowReview(true)
                  setSortingAt(filterKey)
                }}
              >
                Sort now
              </button>
            </div>
          )}

          {(reviewVisible || allSorted) && (
            <section className="tx-review" aria-labelledby="tx-review-title">
              <div className="tx-review-head">
                <h2 id="tx-review-title">{allSorted ? 'Sorted' : 'To sort'}</h2>
                {reviewVisible && (
                  <span className="tx-review-count num">
                    {[reviewCount != null && `${reviewCount - skipped} left`, skipped > 0 && `${skipped} skipped`]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                )}
                {undoLast && (
                  <button type="button" className="btn btn-sm btn-quiet" onClick={undoLastAnswer}>
                    Undo last
                  </button>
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
                <span className="skeleton tx-skel-review" aria-busy="true" aria-label="Loading the next payment" />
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
                    {skipped} skipped. Sort {skipped > 1 ? 'them' : 'it'} now?
                  </p>
                  <button type="button" className="btn btn-primary" onClick={() => setSkippedIds([])}>
                    Sort skipped
                  </button>
                </div>
              )}

              {allSorted && (
                <div className="panel tx-allsorted" role="status">
                  <span className="tx-allsorted-mark" aria-hidden="true">
                    <Check size={22} strokeWidth={2.5} />
                  </span>
                  <p>
                    <strong>All sorted.</strong>{' '}
                    {cleared === 1 ? 'That payment counts' : `These ${cleared} payments count`} from now on.
                  </p>
                  <button type="button" className="tx-close" aria-label="Close" onClick={() => setSortedClosed(true)}>
                    <X size={18} aria-hidden="true" />
                  </button>
                  <Link to="/" className="btn btn-primary">
                    See what’s free to spend
                  </Link>
                </div>
              )}
            </section>
          )}

          <section className={`tx-list${byShop ? '' : ' is-transactions'}`} aria-label="All payments">
            {byShop ? (
              <MerchantsView onView={() => writeParams({ view: null })} />
            ) : (
              <>
                <TransactionsToolbar
                  filters={filters}
                  categories={categories}
                  reviewCount={reviewCount}
                  thisMonth={thisMonth}
                  months={months}
                  shown={visible.length}
                  total={transactions.length}
                  counted={list.data !== undefined}
                  active={narrowed}
                  pickAll={
                    selecting && narrowed && visible.length > 0
                      ? {
                          all: pickedRows.length === visible.length,
                          toggle: () =>
                            pickedRows.length === visible.length
                              ? clearPicked()
                              : setPicked(new Set(visible.map((t) => t.id))),
                        }
                      : null
                  }
                  onSearch={setQ}
                  onChange={(patch) => writeParams(paramsFromChips(patch))}
                  onClear={clearFilters}
                  actions={
                    transactions.length > 0 && (
                      <>
                        <ViewSwitch value="transactions" onChange={() => writeParams({ view: 'shops' })} />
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
                {list.error && (
                  <ErrorBanner
                    title={list.data ? 'These payments are from before' : "Payments didn't load"}
                    message={describeApiError(list.error)}
                    onRetry={() => void list.refetch()}
                  />
                )}
                {list.isLoading && (
                  <div className="panel tx-panel" aria-busy="true" aria-label="Loading payments">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <span key={i} className="skeleton tx-skel-row" />
                    ))}
                  </div>
                )}
                {list.data && (
                  <TransactionsTable
                    transactions={visible}
                    categories={categories}
                    onCategory={changeCategory}
                    onCountsIn={countsIn}
                    setSplitTx={setSplitTx}
                    handleDelete={handleDelete}
                    whenEmpty={
                      onlyThisMonth
                        ? 'month'
                        : filters.needsReview && waiting?.length === 0
                          ? 'sorted'
                          : narrowed
                            ? 'filters'
                            : 'all'
                    }
                    selecting={selecting}
                    picked={picked}
                    marked={marked}
                    shown={shown}
                    onMore={setShown}
                    onPick={togglePick}
                    onClear={clearFilters}
                  />
                )}
              </>
            )}
          </section>
        </div>

        {selecting && pickedRows.length > 0 && (
          <SelectionBar
            rows={pickedRows}
            categories={categories}
            busy={busy}
            problem={bulkProblem}
            onConfirm={bulkConfirm}
            onCategory={bulkCategory}
            onDelete={bulkDelete}
            onClear={clearPicked}
          />
        )}

        {splitTx && (
          <SplitModal
            transaction={splitTx}
            categories={categories}
            onClose={() => setSplitTx(null)}
            onSaved={(answered) => saidOne(splitTx, answered, transactions)}
          />
        )}
      </div>
    </MerchantSheetProvider>
  )
}

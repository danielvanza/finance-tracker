import { memo, useCallback, useEffect, useState, type ReactNode } from 'react'
import { Check, ChevronDown, CircleAlert } from 'lucide-react'
import { formatCents } from '../../money'
import type { Category, Transaction } from '../../types'
import CategorySelect from '../../components/CategorySelect'
import CountsIn from './CountsIn'
import EmptyList, { type WhyEmpty } from './EmptyList'
import { PAGE } from './usePlace'
import { MerchantName, useMerchantSheet } from '../../components/merchants'

interface RowActions {
  categories: Category[]
  /** A person picked a category for this row: on a waiting row that also confirms it. */
  onCategory: (tx: Transaction, categoryId: number) => void
  /** A person chose the financial month ('YYYY-MM') this row counts in; null: its own month. */
  onCountsIn: (tx: Transaction, month: string | null) => void
  setSplitTx: (tx: Transaction) => void
  handleDelete: (tx: Transaction) => void
  /** Select mode: a tick column leads each row. */
  selecting: boolean
  onPick: (id: number) => void
}

interface TransactionsTableProps extends RowActions {
  transactions: Transaction[]
  whenEmpty: WhyEmpty
  picked: ReadonlySet<number>
  /** The row to point out. */
  marked: number | null
  /** How many rows show; `onMore` hears the new number. */
  shown: number
  onMore: (shown: number) => void
  onClear: () => void
}

const COLUMNS = ['Date', 'Description', 'Amount', 'Category', 'Sorted', '']

const SORTED_BY = { rule: 'by a rule', ai: 'by Claude', manual: 'by hand' }

function sortedBy(tx: Transaction): string {
  if (tx.source === 'manual') return 'added by hand'
  if (tx.splits.length > 0 || tx.categorised_by === null) return SORTED_BY.manual
  return SORTED_BY[tx.categorised_by]
}

function MerchantDescription({ text, tag }: { text: string; tag: ReactNode }) {
  return (
    <div className="tx-desc-merchant">
      <MerchantName description={text} />
      {tag}
    </div>
  )
}

function Description({ text, tag }: { text: string; tag: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [el, setEl] = useState<HTMLElement | null>(null)
  const [clipped, setClipped] = useState(false)

  const measure = useCallback(() => {
    if (el) setClipped(el.scrollHeight > el.clientHeight + 1)
  }, [el])

  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [el, measure])

  const content = (
    <>
      {text}
      {tag}
    </>
  )
  if (!clipped && !open)
    return (
      <span ref={setEl} className="tx-desc-text">
        {content}
      </span>
    )
  return (
    <button
      ref={setEl}
      type="button"
      className="tx-desc-text is-button"
      aria-expanded={open}
      onClick={() => setOpen((o) => !o)}
    >
      {content}
    </button>
  )
}

function DescriptionCell({ text, tag }: { text: string; tag: ReactNode }) {
  const { available } = useMerchantSheet()
  return available ? <MerchantDescription text={text} tag={tag} /> : <Description text={text} tag={tag} />
}

type RowProps = RowActions & { tx: Transaction; picked: boolean; marked: boolean }

const Row = memo(function Row({
  tx,
  picked,
  marked,
  categories,
  onCategory,
  onCountsIn,
  setSplitTx,
  handleDelete,
  selecting,
  onPick,
}: RowProps) {
  return (
    <tr id={`tx-${tx.id}`} className={marked ? 'is-marked' : picked ? 'is-picked' : undefined}>
      {selecting && (
        <td className="tx-pick-cell">
          <label className="tx-pick">
            <input
              type="checkbox"
              checked={picked}
              onChange={() => onPick(tx.id)}
              aria-label={`Select ${tx.description}`}
            />
            <span className="tx-box">
              <Check size={13} aria-hidden="true" />
            </span>
          </label>
        </td>
      )}
      <td className="num tx-date">
        <CountsIn tx={tx} onCountsIn={onCountsIn} />
      </td>
      <td className={`tx-desc${tx.confirmed ? ' strong' : ''}`}>
        <DescriptionCell
          text={tx.description}
          tag={
            tx.set_aside_name && (
              <span
                className="tx-tag"
                title={`Paid from the set-aside "${tx.set_aside_name}": counts in no month's spending`}
              >
                set aside
              </span>
            )
          }
        />
      </td>
      <td className={`right num tx-amount${tx.amount_cents < 0 ? '' : ' is-in'}`}>
        {tx.is_refund && (
          <span className="tx-tag" title="Refund: reduces the category's spend instead of counting as income">
            refund
          </span>
        )}
        {tx.amount_cents < 0 ? '-' : '+'}
        {formatCents(Math.abs(tx.amount_cents))}
      </td>
      <td className="tx-cat">
        {tx.splits.length > 0 ? (
          <div className="tx-splits">
            {tx.splits.map((s) => (
              <span key={s.id} className="tx-chip">
                {s.is_refund && (
                  <span className="tx-tag" title="Refund part: nets against its category">
                    R
                  </span>
                )}
                {s.category_name ?? '—'} <span className="num">{formatCents(Math.abs(s.amount_cents))}</span>
              </span>
            ))}
          </div>
        ) : (
          <CategorySelect
            categories={categories}
            value={tx.category_id}
            onChange={(id) => (!tx.confirmed || id !== tx.category_id) && onCategory(tx, id)}
            renderTrigger={({ open, toggle }) => (
              <button
                type="button"
                className="tx-cat-btn"
                aria-haspopup="listbox"
                aria-expanded={open}
                onClick={toggle}
                aria-label={`Change the category of ${tx.description} (now ${tx.category_name ?? 'none'})`}
              >
                {tx.category_name ?? <span className="tx-cat-empty">Pick…</span>}
                <ChevronDown size={13} aria-hidden="true" />
              </button>
            )}
          />
        )}
      </td>
      <td className="tx-sorted-cell">
        <span className={`tx-status ${tx.confirmed ? 'is-done' : 'is-review'}`}>
          {tx.confirmed ? <Check size={12} aria-hidden="true" /> : <CircleAlert size={12} aria-hidden="true" />}
          {tx.confirmed ? sortedBy(tx) : 'to sort'}
        </span>
      </td>
      <td className="right tx-row-actions">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setSplitTx(tx)}
          title={tx.splits.length > 0 ? 'Edit split' : 'Split into multiple categories'}
          aria-label={`Split payment ${tx.description}`}
        >
          {tx.splits.length > 0 ? `Split (${tx.splits.length})` : 'Split'}
        </button>
        {tx.source === 'manual' && (
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() => handleDelete(tx)}
            title="Delete this payment you added by hand"
            aria-label={`Delete payment ${tx.description}`}
          >
            Delete
          </button>
        )}
      </td>
    </tr>
  )
})

export default function TransactionsTable({
  transactions,
  whenEmpty,
  picked,
  marked,
  shown,
  onMore,
  onClear,
  ...row
}: TransactionsTableProps) {
  const { selecting } = row
  const hidden = transactions.length - shown

  return (
    <div className="panel tx-panel">
      <table className={`table card-table tx-table${selecting ? ' has-pick' : ''}`}>
        <thead>
          <tr>
            {selecting && <th className="tx-pick-cell" aria-label="Select" />}
            {COLUMNS.map((h, i) => (
              <th key={i} className={i === 2 ? 'right' : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {transactions.slice(0, shown).map((tx) => (
            <Row key={tx.id} tx={tx} picked={picked.has(tx.id)} marked={marked === tx.id} {...row} />
          ))}
          {transactions.length === 0 && (
            <tr>
              <td colSpan={selecting ? 7 : 6} className="empty">
                <EmptyList why={whenEmpty} onClear={onClear} />
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {hidden > 0 && (
        <button type="button" className="btn btn-wide tx-more" onClick={() => onMore(shown + PAGE)}>
          Show {Math.min(PAGE, hidden)} more{hidden > PAGE && ` of ${hidden}`}
        </button>
      )}
    </div>
  )
}

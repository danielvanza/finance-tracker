import { ChevronDown, X } from 'lucide-react'
import type { Category, Transaction } from '../../types'
import CategorySelect from '../../components/CategorySelect'
import { canConfirm } from './bulk'

interface SelectionBarProps {
  rows: Transaction[]
  categories: Category[]
  busy: boolean
  /** Why the last change left some rows as they were. */
  problem: string
  onConfirm: () => void
  onCategory: (id: number) => void
  onDelete: () => void
  onClear: () => void
}

function CategoryButton({ open, toggle, busy }: { open: boolean; toggle: () => void; busy: boolean }) {
  return (
    <button type="button" className="btn" disabled={busy} aria-haspopup="listbox" aria-expanded={open} onClick={toggle}>
      Category
      <ChevronDown size={13} aria-hidden="true" />
    </button>
  )
}

function WhyLeft({ bare, problem }: { bare: number; problem: string }) {
  return (
    <>
      {bare > 0 && (
        <p className="tx-bar-note">
          {bare} {bare === 1 ? 'needs' : 'need'} a category first.
        </p>
      )}
      {problem && (
        <p className="tx-bar-note is-problem" role="alert">
          {problem}
        </p>
      )}
    </>
  )
}

/** What can be done with the ticked payments, and why some were left. */
export default function SelectionBar({
  rows,
  categories,
  busy,
  problem,
  onConfirm,
  onCategory,
  onDelete,
  onClear,
}: SelectionBarProps) {
  const ready = rows.filter((t) => !t.confirmed && canConfirm(t)).length

  return (
    <div className="tx-bar" role="region" aria-label="Selected payments">
      <span className="lab num tx-bar-count">{rows.length} selected</span>
      <button type="button" className="tx-close" aria-label="Clear selection" onClick={onClear}>
        <X size={18} aria-hidden="true" />
      </button>
      <div className="tx-bar-actions">
        {ready > 0 && (
          <button type="button" className="btn tx-bar-main" disabled={busy} onClick={onConfirm}>
            Confirm {ready}
          </button>
        )}
        <CategorySelect
          categories={categories}
          value={null}
          onChange={onCategory}
          renderTrigger={(picker) => <CategoryButton {...picker} busy={busy} />}
        />
        {rows.every((t) => t.source === 'manual') && (
          <button type="button" className="btn btn-danger" disabled={busy} onClick={onDelete}>
            Delete {rows.length}
          </button>
        )}
      </div>
      <WhyLeft bare={rows.filter((t) => !t.confirmed).length - ready} problem={problem} />
    </div>
  )
}

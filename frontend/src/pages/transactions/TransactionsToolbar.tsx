import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Search, ChevronDown } from 'lucide-react'
import type { Category } from '../../types'
import CategorySelect from '../../components/CategorySelect'
import ChipMenu from './ChipMenu'
import { SOURCE_FILTERS } from './sources'
import { THIS_MONTH, type ListFilters } from './filters'
import { monthName } from './monthName'
import { plural } from '../../plural'

interface TransactionsToolbarProps {
  filters: ListFilters
  categories: Category[]
  /** The unconfirmed total, whatever else is filtered; null until it is known. */
  reviewCount: number | null
  /** The running financial month ('YYYY-MM'); null until it is known. */
  thisMonth: string | null
  /** The months that have payments, newest first. */
  months: string[]
  /** Rows showing, rows loaded, and whether the list is ready to count. */
  shown: number
  total: number
  counted: boolean
  active: boolean
  /** While picking rows of a filtered list: whether all of them are picked, and the switch for that. */
  pickAll: { all: boolean; toggle: () => void } | null
  onSearch: (q: string) => void
  onChange: (patch: Partial<ListFilters>) => void
  onClear: () => void
  /** Quiet buttons at the end of the count line: the shop view, Select, CSV. */
  actions?: ReactNode
}

const SOURCE_LABELS: Record<string, string> = { all: 'All sources', ing: 'ING', manual: 'Added by hand' }
const SOURCE_OPTIONS = SOURCE_FILTERS.map((s) => ({ value: s, label: SOURCE_LABELS[s] }))

function toTop(el: HTMLElement | null) {
  if (window.matchMedia?.('(max-width: 1099px)').matches) el?.scrollIntoView({ block: 'start' })
}

function monthOptions(months: string[], thisMonth: string | null) {
  const year = thisMonth?.slice(0, 4)
  return [
    { value: 'all', label: 'All months' },
    ...(thisMonth === null ? [] : [{ value: THIS_MONTH, label: 'This month' }]),
    ...months
      .filter((m) => m !== thisMonth)
      .map((m) => ({ value: m, label: monthName(m, { year: m.slice(0, 4) !== year }) })),
  ]
}

export default function TransactionsToolbar({
  filters,
  categories,
  reviewCount,
  thisMonth,
  months,
  shown,
  total,
  counted,
  active,
  pickAll,
  onSearch,
  onChange,
  onClear,
  actions,
}: TransactionsToolbarProps) {
  const category = categories.find((c) => c.id === filters.categoryId) ?? null
  const month = filters.month === thisMonth && thisMonth !== null ? THIS_MONTH : (filters.month ?? 'all')
  const controls = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    if (active && document.activeElement === search.current) toTop(controls.current)
  }, [active])

  return (
    <div className="tx-controls" ref={controls}>
      <label className="tx-search">
        <Search size={16} aria-hidden="true" />
        <input
          ref={search}
          className="field"
          type="search"
          placeholder="Search name or amount"
          aria-label="Search payments"
          value={filters.q}
          onChange={(e) => onSearch(e.target.value)}
          onFocus={() => toTop(controls.current)}
        />
      </label>

      <div className="seg tx-chips" role="group" aria-label="Filters">
        <button
          type="button"
          aria-pressed={filters.needsReview}
          onClick={() => onChange({ needsReview: !filters.needsReview })}
        >
          To sort
          {reviewCount != null && (
            <>
              {' '}
              <span className="num">{reviewCount}</span>
            </>
          )}
        </button>
        <ChipMenu
          label="Month"
          options={monthOptions(months, thisMonth)}
          value={month}
          neutral="all"
          onChange={(m) => onChange({ month: m === 'all' ? null : m })}
        />
        <CategorySelect
          categories={categories}
          value={filters.categoryId}
          allLabel="All categories"
          onChange={(id) => onChange({ categoryId: id })}
          renderTrigger={({ open, toggle }) => (
            <button
              type="button"
              aria-pressed={category != null}
              aria-haspopup="listbox"
              aria-expanded={open}
              onClick={toggle}
            >
              {category ? category.name : 'Category'}
              <ChevronDown size={13} aria-hidden="true" />
            </button>
          )}
        />
        <ChipMenu
          label="Source"
          options={SOURCE_OPTIONS}
          value={filters.source}
          neutral="all"
          onChange={(source) => onChange({ source })}
        />
        <button type="button" aria-pressed={filters.over100} onClick={() => onChange({ over100: !filters.over100 })}>
          Over €100
        </button>
      </div>

      <div className="tx-count">
        <p aria-live="polite">
          <span className="num">{counted ? (active ? `${shown} of ${total}` : plural(total, 'payment')) : ' '}</span>
          {pickAll && (
            <button type="button" className="btn btn-sm btn-quiet" onClick={pickAll.toggle}>
              {pickAll.all ? 'Select none' : `Select all ${shown}`}
            </button>
          )}
          {active && (
            <button type="button" className="btn btn-sm btn-quiet" onClick={onClear}>
              Clear
            </button>
          )}
        </p>
        {actions && <div className="tx-count-actions">{actions}</div>}
      </div>
    </div>
  )
}

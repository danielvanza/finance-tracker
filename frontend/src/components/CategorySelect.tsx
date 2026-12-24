import { createElement, useState, useRef, useEffect, useCallback, useId, useMemo, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search } from 'lucide-react'
import type { Category } from '../types'
import { getCategoryIcon } from './categorySelect/icons'
import { TYPE_META, GROUP_ORDER } from './categorySelect/typeMeta'
import { usePanelPos } from './categorySelect/usePanelPos'

export { TYPE_META, GROUP_ORDER } from './categorySelect/typeMeta'

type Choice =
  | {
      /** A first row that clears the choice, as tapping the chosen category again then does: `onChange(null)`. */
      allLabel: string
      onChange: (id: number | null) => void
    }
  | { allLabel?: undefined; onChange: (id: number) => void }

type Props = Choice & {
  categories: Category[]
  value: number | null
  /** The id of the visible label beside the picker. */
  labelledBy?: string
  placeholder?: string
  /** Compact mode for inline/table usage */
  compact?: boolean
  /** Replaces the field-like trigger, for a chip in a row of filters. */
  renderTrigger?: (state: { open: boolean; toggle: () => void }) => ReactNode
}

const optionId = (list: string, idx: number) => `${list}-${idx}`

/** Picks a category from a searchable list, by touch or by keyboard. */
export default function CategorySelect({
  categories,
  value,
  onChange,
  allLabel,
  labelledBy,
  placeholder = 'Select category…',
  compact = false,
  renderTrigger,
}: Props) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [highlightIdx, setHighlightIdx] = useState(-1)
  const containerRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const id = useId()

  const selected = categories.find((c) => c.id === value) ?? null

  const grouped = useMemo(() => {
    const q = search.toLowerCase().trim()
    const filtered = q ? categories.filter((c) => c.name.toLowerCase().includes(q)) : categories
    const groups: { type: string; items: Category[] }[] = []
    for (const t of GROUP_ORDER) {
      const items = filtered.filter((c) => c.type === t)
      if (items.length > 0) groups.push({ type: t, items })
    }
    return groups
  }, [categories, search])

  const showAll = allLabel !== undefined && !search.trim()
  const flatItems = useMemo(() => [...(showAll ? [null] : []), ...grouped.flatMap((g) => g.items)], [grouped, showAll])

  const close = useCallback(() => {
    setOpen(false)
    containerRef.current?.querySelector('button')?.focus()
  }, [])

  const choose = useCallback(
    (cat: Category | null) => {
      close()
      if (allLabel === undefined) {
        if (cat) onChange(cat.id)
      } else onChange(cat === null || cat.id === value ? null : cat.id)
    },
    [close, allLabel, onChange, value],
  )

  useEffect(() => {
    if (!open) return
    const outside = (e: MouseEvent) => {
      const target = e.target as Node
      if (!containerRef.current?.contains(target) && !panelRef.current?.contains(target)) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      close()
    }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', escape, true)
    }
  }, [open, close])

  const openMenu = () => {
    setSearch('')
    setHighlightIdx(-1)
    setOpen(true)
  }
  const toggle = () => (open ? setOpen(false) : openMenu())

  useEffect(() => {
    if (highlightIdx < 0 || !listRef.current) return
    const el = listRef.current.querySelector(`[data-idx="${highlightIdx}"]`) as HTMLElement | null
    el?.scrollIntoView?.({ block: 'nearest' })
  }, [highlightIdx])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (!open) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
          e.preventDefault()
          openMenu()
        }
        return
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) e.stopPropagation()
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault()
          if (flatItems.length > 0) setHighlightIdx((i) => (i + 1) % flatItems.length)
          break
        case 'ArrowUp':
          e.preventDefault()
          if (flatItems.length > 0) setHighlightIdx((i) => (Math.max(i, 0) - 1 + flatItems.length) % flatItems.length)
          break
        case 'Enter':
          e.preventDefault()
          if (highlightIdx >= 0 && flatItems[highlightIdx] !== undefined) choose(flatItems[highlightIdx])
          break
        case 'Tab':
          close()
          break
      }
    },
    [open, highlightIdx, flatItems, choose, close],
  )

  const meta = selected ? TYPE_META[selected.type] : null

  const panelPos = usePanelPos(open, containerRef, compact ? 320 : 400)
  const shown = open && panelPos !== null
  const hasSearch = categories.length > 6
  useEffect(() => {
    if (!shown) return
    const typing = hasSearch && window.matchMedia?.('(pointer: fine)').matches
    ;(typing ? searchRef : listRef).current?.focus({ preventScroll: true })
  }, [shown, hasSearch])

  const listId = `${id}list`
  const active = highlightIdx >= 0 && highlightIdx < flatItems.length ? optionId(listId, highlightIdx) : undefined

  return (
    <div ref={containerRef} className="cs" onKeyDown={handleKeyDown}>
      {renderTrigger ? (
        renderTrigger({ open, toggle })
      ) : (
        <button
          type="button"
          onClick={toggle}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={shown ? listId : undefined}
          aria-labelledby={labelledBy && `${labelledBy} ${id}value`}
          className={`cs-trigger${compact ? ' is-compact' : ''}${selected ? '' : ' is-empty'}`}
        >
          {selected &&
            createElement(getCategoryIcon(selected.name, selected.type), {
              className: 'cs-icon',
              size: compact ? 14 : 16,
              'aria-hidden': true,
            })}
          <span className="cs-label" id={`${id}value`}>
            {selected ? selected.name : placeholder}
          </span>
          {selected && meta && <span className="cs-badge">{meta.label}</span>}
          <ChevronDown className="cs-chevron" size={14} aria-hidden="true" />
        </button>
      )}

      {shown &&
        createPortal(
          <div
            ref={panelRef}
            className="cs-panel"
            style={{ top: panelPos.top, left: panelPos.left, width: panelPos.width }}
          >
            {hasSearch && (
              <div className="cs-search">
                <Search size={14} aria-hidden="true" />
                <input
                  ref={searchRef}
                  className="field"
                  role="combobox"
                  aria-label="Search categories"
                  aria-expanded="true"
                  aria-controls={listId}
                  aria-activedescendant={active}
                  autoComplete="off"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setHighlightIdx(0)
                  }}
                  placeholder="Search categories…"
                />
              </div>
            )}

            <div
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label="Categories"
              aria-activedescendant={active}
              tabIndex={-1}
              className="cs-list"
              style={{ maxHeight: panelPos.maxHeight - 56 }}
            >
              {showAll && (
                <div className="cs-grid">
                  <div
                    id={optionId(listId, 0)}
                    data-idx={0}
                    role="option"
                    aria-selected={value === null}
                    className={`cs-opt${highlightIdx === 0 ? ' is-hi' : ''}${value === null ? ' is-sel' : ''}`}
                    onClick={() => choose(null)}
                    onMouseEnter={() => setHighlightIdx(0)}
                  >
                    <span className="cs-label">{allLabel}</span>
                    {value === null && <Check className="cs-check" size={13} aria-hidden="true" />}
                  </div>
                </div>
              )}
              {grouped.length === 0 && <div className="empty">No categories found</div>}

              {grouped.map((group) => (
                <div key={group.type}>
                  <div className="lab cs-group">{TYPE_META[group.type].label}</div>
                  <div className="cs-grid">
                    {group.items.map((cat) => {
                      const flatIdx = flatItems.indexOf(cat)
                      const isSelected = cat.id === value
                      const Icon = getCategoryIcon(cat.name, cat.type)
                      return (
                        <div
                          key={cat.id}
                          id={optionId(listId, flatIdx)}
                          data-idx={flatIdx}
                          role="option"
                          aria-selected={isSelected}
                          className={`cs-opt${flatIdx === highlightIdx ? ' is-hi' : ''}${isSelected ? ' is-sel' : ''}`}
                          onClick={() => choose(cat)}
                          onMouseEnter={() => setHighlightIdx(flatIdx)}
                        >
                          <Icon className="cs-icon" size={14} aria-hidden="true" />
                          <span className="cs-label">{cat.name}</span>
                          {isSelected && <Check className="cs-check" size={13} aria-hidden="true" />}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

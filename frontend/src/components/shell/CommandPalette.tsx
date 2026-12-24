import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { api } from '../../api'
import { SHORTCUTS } from './keys'
import { findItems, type FindItem } from './findItems'
import Sheet from '../Sheet'

/** Ctrl/Cmd-K: pages and actions, and (as you type) payments and places such as settings, from anywhere. */
export default function CommandPalette({
  onClose,
  onAdd,
  startHelp = false,
}: {
  onClose: () => void
  onAdd: () => void
  startHelp?: boolean
}) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [hi, setHi] = useState(0)
  const [help, setHelp] = useState(startHelp)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)

  const { data: transactions = [], isLoading } = useQuery({
    queryKey: ['transactions', 'all'],
    queryFn: () => api.getTransactions(),
    staleTime: 30_000,
  })
  const { data: pace } = useQuery({ queryKey: ['pace', 'current'], queryFn: () => api.getPace() })

  const items = useMemo(
    () =>
      findItems(query, {
        payments: transactions,
        toSort: pace?.to_review ?? 0,
        go: (to) => void navigate(to, { replace: true }),
        onAdd,
        onHelp: () => setHelp(true),
      }),
    [query, transactions, pace, navigate, onAdd],
  )

  const at = Math.min(hi, Math.max(items.length - 1, 0))

  useEffect(() => {
    list.current?.querySelector(`[data-idx="${at}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }, [at])

  const choose = (item: FindItem | undefined) => {
    if (!item) return
    if (item.id === 'help') return item.run()
    onClose()
    item.run()
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (items.length > 0) setHi((at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (help) setHelp(false)
      else choose(items[at])
    }
  }

  return (
    <Sheet label="Find or do anything" className="pal" onClose={onClose} initialFocus={input}>
      <div className="pal-top">
        <div className="cs-search">
          <Search size={16} aria-hidden="true" />
          <input
            ref={input}
            className="field"
            role="combobox"
            aria-expanded="true"
            aria-controls="pal-list"
            aria-activedescendant={items.length > 0 && !help ? `pal-opt-${at}` : undefined}
            aria-label="Find a page, a setting or a payment"
            placeholder="Page, setting or payment"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setHi(0)
              setHelp(false)
            }}
            onKeyDown={onKeyDown}
          />
        </div>
        <button type="button" className="btn btn-quiet pal-cancel" onClick={onClose}>
          Cancel
        </button>
      </div>
      {help ? (
        <div className="cs-list" id="pal-list">
          <div className="cs-group lab" role="presentation">
            Keyboard shortcuts
          </div>
          <dl className="pal-keys">
            {SHORTCUTS.map((k) => (
              <div key={k.keys}>
                <dt>
                  <kbd className="kbd">{k.keys}</kbd>
                </dt>
                <dd>{k.does}</dd>
              </div>
            ))}
          </dl>
          <p className="sub pal-keys-note">
            Single letters wait while you type or a sheet is open. Type to search again.
          </p>
        </div>
      ) : (
        <div className="cs-list" id="pal-list" role="listbox" aria-label="Results" ref={list}>
          {items.map((item, i) => {
            const header = item.group !== items[i - 1]?.group
            return (
              <Fragment key={item.id}>
                {header && (
                  <div className="cs-group lab" role="presentation">
                    {item.group}
                  </div>
                )}
                <div
                  id={`pal-opt-${i}`}
                  role="option"
                  aria-selected={i === at}
                  data-idx={i}
                  className={`cs-opt${i === at ? ' is-hi' : ''}`}
                  onClick={() => choose(item)}
                  onMouseMove={() => setHi(i)}
                >
                  <span className="grow">
                    {item.sub ? <strong>{item.label}</strong> : item.label}
                    {item.sub && <span className="sub">{item.sub}</span>}
                  </span>
                  {item.amount && <span className="num">{item.amount}</span>}
                  {item.hint && <kbd className="kbd">{item.hint}</kbd>}
                </div>
              </Fragment>
            )
          })}
          {items.length === 0 && (
            <p className="empty" role="status">
              {isLoading
                ? 'Looking…'
                : `Nothing matches “${query.trim()}”. Try a shop, a category, a page or a setting.`}
            </p>
          )}
        </div>
      )}
    </Sheet>
  )
}

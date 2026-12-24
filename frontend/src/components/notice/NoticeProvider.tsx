import { useCallback, useEffect, useRef, useState, type FocusEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CircleAlert, X } from 'lucide-react'
import { describeApiError } from '../apiError'
import { isTyping } from '../shell/keys'
import { NoticeContext, type Notice } from './useNotice'
import './notice.css'

const SHOWN_MS = 4000
const UNDO_MS = 8000

type Shown = Notice & { n: number }

function useGoesAway(shown: Shown | null, held: boolean, clear: () => void) {
  useEffect(() => {
    if (!shown || shown.tone === 'error' || held) return
    const timer = window.setTimeout(clear, shown.undo || shown.action ? UNDO_MS : SHOWN_MS)
    return () => window.clearTimeout(timer)
  }, [shown, held, clear])
}

function useUndoKey(undo: (() => void) | undefined) {
  useEffect(() => {
    if (!undo) return
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z' || isTyping(e.target)) return
      e.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo])
}

interface LineProps {
  shown: Shown | null
  onUndo: (() => void) | undefined
  onClear: () => void
  onHold: (held: boolean) => void
}

function Buttons({
  shown,
  onUndo,
  onClear,
  before,
}: Omit<LineProps, 'shown' | 'onHold'> & { shown: Shown; before: () => void }) {
  const press = (run: () => void) => () => {
    before()
    run()
  }
  const act = press(() => {
    onClear()
    shown.action?.run()
  })
  return (
    <>
      {onUndo && (
        <button type="button" className="btn btn-sm" onClick={press(onUndo)}>
          Undo
        </button>
      )}
      {shown.action && (
        <button type="button" className="btn btn-sm" onClick={act}>
          {shown.action.label}
        </button>
      )}
      {shown.tone === 'error' && (
        <button type="button" className="notices-close" onClick={press(onClear)} aria-label="Dismiss">
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </>
  )
}

function Line({ shown, onUndo, onClear, onHold }: LineProps) {
  const cameFrom = useRef<HTMLElement | null>(null)
  const onFocus = (e: FocusEvent) => {
    onHold(true)
    if (e.relatedTarget instanceof HTMLElement && !e.currentTarget.contains(e.relatedTarget))
      cameFrom.current = e.relatedTarget
  }
  const isError = shown?.tone === 'error'
  const text = shown && <span key={shown.n}>{shown.text}</span>

  return (
    <div
      className={`notices${shown ? ' is-shown' : ''}`}
      onPointerEnter={() => onHold(true)}
      onPointerLeave={() => onHold(false)}
      onFocus={onFocus}
      onBlur={() => onHold(false)}
    >
      {isError && <CircleAlert className="notices-icon" size={18} aria-hidden="true" />}
      <output aria-live="polite">{!isError && text}</output>
      <div role="alert">{isError && text}</div>
      {shown && <Buttons shown={shown} onUndo={onUndo} onClear={onClear} before={() => cameFrom.current?.focus()} />}
    </div>
  )
}

/** Holds the one line that `useNotice` writes to; its status region is always on the page. */
export default function NoticeProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown | null>(null)
  const [held, setHeld] = useState(false)

  const notify = useCallback((notice: Notice) => {
    setHeld(false)
    setShown((prev) => ({ ...notice, n: (prev?.n ?? 0) + 1 }))
  }, [])
  const clear = useCallback(() => setShown(null), [])
  useGoesAway(shown, held, clear)

  const undoing = shown?.undo
  const undo = useCallback(async () => {
    if (!undoing) return
    setShown((now) => now && { ...now, undo: undefined, action: undefined })
    try {
      const said = await undoing()
      notify({ text: typeof said === 'string' ? said : 'Undone.' })
    } catch (e) {
      notify({ text: `Not undone. ${describeApiError(e)}`, tone: 'error' })
    }
  }, [undoing, notify])
  useUndoKey(undoing && undo)

  return (
    <NoticeContext.Provider value={notify}>
      {children}
      {createPortal(<Line shown={shown} onUndo={undoing && undo} onClear={clear} onHold={setHeld} />, document.body)}
    </NoticeContext.Provider>
  )
}

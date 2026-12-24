import { useRef, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useBackCloses } from './useBackCloses'
import { useModalSheet } from './useModalSheet'

interface SheetProps {
  /** The dialog's name when no heading on the sheet gives it; else use `labelledBy`. */
  label?: string
  /** The id of the heading that names the dialog. */
  labelledBy?: string
  onClose: () => void
  /** Something was typed or picked: a tap beside the sheet then does nothing. */
  changed?: boolean
  className?: string
  /** What gets focus first; the sheet itself when left out. */
  initialFocus?: RefObject<HTMLElement | null>
  children: ReactNode
}

/**
 * A modal sheet over the page: from the bottom on a phone, a card in the middle on a desktop. Mounted is open. Escape,
 * Back and a tap beside it call `onClose`; the page behind is inert, and focus returns to the opener.
 */
export default function Sheet({
  label,
  labelledBy,
  onClose,
  changed = false,
  className,
  initialFocus,
  children,
}: SheetProps) {
  const sheet = useRef<HTMLDialogElement>(null)
  useModalSheet(sheet, onClose, initialFocus)
  useBackCloses(true, onClose)

  const beside = (e: MouseEvent) => {
    e.stopPropagation()
    if (e.target === e.currentTarget && !changed) onClose()
  }

  return createPortal(
    <div className="scrim" role="presentation" onClick={beside}>
      <dialog
        ref={sheet}
        open
        className={className ? `sheet ${className}` : 'sheet'}
        aria-modal="true"
        aria-label={label}
        aria-labelledby={labelledBy}
        tabIndex={-1}
      >
        {children}
      </dialog>
    </div>,
    document.body,
  )
}

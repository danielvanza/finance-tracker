import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type SyntheticEvent,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'
import { MessageCircle } from 'lucide-react'
import { Bubble, type CardBody, type Renderer } from 'bot-kit/bubble'
import 'bot-kit/bubble.css'
import { useBackCloses } from '../components/useBackCloses'
import { chatClient } from './client'
import { AllRows, Answer, CardExtras, FileSent, ImportDone, Nudge, Question, Reminder } from './kinds'
import { useDocked } from './useDocked'
import { useThreadPlace } from './useThreadPlace'

const EXPLAIN =
  "Ask anything about the household's money, or say what needs sorting out. Every change is shown on a card first, and nothing changes until it is applied."
const ATTACH = { kind: 'file', accept: '.csv,text/csv', label: 'Attach an ING file' }
const renderers: Record<string, Renderer> = {
  file: FileSent,
  import: ImportDone,
  question: Question,
  nudge: Nudge,
  reminder: Reminder,
  all_rows: AllRows,
  answer: Answer,
}
const cardBody: CardBody = (card, message) => <CardExtras card={card} message={message} />

const threadOf = (dialog: HTMLElement | null) => dialog?.querySelector('.bk-body')

function useDialog(open: boolean, docked: boolean, close: () => void) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (!element || !open) return
    if (docked) {
      element.show()
      document.documentElement.dataset.chatDocked = ''
      element.querySelector('textarea')?.focus()
    } else element.showModal()
    const beside = (e: Event) => {
      if (e.target === element) close()
    }
    element.addEventListener('click', beside)
    return () => {
      element.removeEventListener('click', beside)
      delete document.documentElement.dataset.chatDocked
      element.close()
    }
  }, [open, docked, close])
  return dialog
}

function useFocusBack(open: boolean) {
  const opener = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (wasOpen.current && !open) opener.current?.focus()
    wasOpen.current = open
  }, [open])
  return opener
}

/**
 * The chat: a round button on every page that opens a panel beside the page on a computer and a bottom sheet on a
 * phone, and shows a dot when a reply came in while it was closed. Inside is bot-kit's bubble, inline, with finance's
 * own message kinds and card extras (kinds.tsx) and finance's look (styles/chat.css maps its --bk-* variables).
 */
export default function Chat() {
  const queryClient = useQueryClient()
  const { pathname } = useLocation()
  const docked = useDocked()
  const [open, setOpen] = useState(false)
  const [unread, setUnread] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const dialog = useDialog(open, docked, close)
  const opener = useFocusBack(open)
  const { showLast, onScroll, onGrow } = useThreadPlace()
  const behind = useRef(true)

  useBackCloses(open && !docked, close)

  useEffect(() => {
    const thread = threadOf(dialog.current)
    if (!open || !behind.current || !thread) return
    behind.current = false
    showLast(thread)
  }, [open, dialog, showLast])

  const settled = () => {
    queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'chat' })
    if (open) return
    behind.current = true
    setUnread(true)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (!docked || e.key !== 'Escape' || e.defaultPrevented || e.nativeEvent.isComposing) return
    e.preventDefault()
    close()
  }

  const closeAfterLink = (e: MouseEvent) => {
    if (!docked && (e.target as Element).closest('a[href]:not([download])')) close()
  }

  const onScrollCapture = ({ target }: SyntheticEvent) => {
    if (target === threadOf(dialog.current)) onScroll(target as Element)
  }

  const onLoadCapture = () => {
    const thread = threadOf(dialog.current)
    if (open && thread) onGrow(thread)
  }

  return (
    <>
      {!open && (
        <button
          ref={opener}
          type="button"
          className="chat-fab"
          aria-label={unread ? 'Open chat, new reply' : 'Open chat'}
          data-tour="chat"
          onClick={() => {
            setUnread(false)
            setOpen(true)
          }}
        >
          <MessageCircle size={22} aria-hidden="true" />
          {unread && <span className="chat-unread" aria-hidden="true" />}
        </button>
      )}
      <dialog
        ref={dialog}
        className="chat-dialog"
        aria-label="Chat"
        onCancel={(event) => {
          event.preventDefault()
          close()
        }}
        onScrollCapture={onScrollCapture}
        onLoadCapture={onLoadCapture}
      >
        <div className="chat-sheet" role="presentation" onKeyDown={onKeyDown} onClick={closeAfterLink}>
          <Bubble
            client={chatClient}
            channel="bubble"
            page={pathname}
            mode="inline"
            title="Ask"
            intro={EXPLAIN}
            placeholder="What happened?"
            renderers={renderers}
            cardBody={cardBody}
            attach={ATTACH}
            onClose={close}
            onChange={settled}
            className="hf-chat"
          />
        </div>
      </dialog>
    </>
  )
}

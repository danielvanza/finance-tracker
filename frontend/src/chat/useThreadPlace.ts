import { useMemo, useRef } from 'react'

const NEAR_END = 80

const lastOf = (body: Element) => body.querySelector('.bk-thread')?.lastElementChild ?? null
const isTall = (message: Element | null, body: Element) => !!message && message.clientHeight > body.clientHeight

function showLast(body: Element) {
  const last = lastOf(body)
  body.scrollTop = body.scrollHeight
  if (last && isTall(last, body)) body.scrollTop += last.getBoundingClientRect().top - body.getBoundingClientRect().top
}

/**
 * Where the thread stands. `showLast` scrolls to its end, or to the first line of a last message taller than the panel.
 * `onScroll` does so when a tall message has just come in, `onGrow` when a picture loaded for a reader at the end.
 */
export function useThreadPlace() {
  const seen = useRef<Element | null>(null)
  const atEnd = useRef(true)

  return useMemo(
    () => ({
      showLast,
      onScroll: (body: Element) => {
        const last = lastOf(body)
        if (last !== seen.current && isTall(last, body)) showLast(body)
        seen.current = last
        atEnd.current = body.scrollHeight - body.scrollTop - body.clientHeight < NEAR_END
      },
      onGrow: (body: Element) => {
        if (atEnd.current) showLast(body)
      },
    }),
    [],
  )
}

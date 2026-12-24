import { useLayoutEffect, useRef } from 'react'
import { dialogOpen } from './keys'

const calm = () => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Back to the page title: what tapping the tab you are already on does. */
export function scrollToTop() {
  window.scrollTo({ top: 0, behavior: calm() ? 'smooth' : 'auto' })
}

/** Puts the keyboard at the start of the page, past the menu. */
export function focusMain() {
  document.querySelector<HTMLElement>('#main')?.focus({ preventScroll: true })
}

/** A new page opens at its title and takes focus, unless a sheet, the chat or the page itself has it. */
export function useOpenAtTop(pathname: string) {
  const first = useRef(true)
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    window.scrollTo(0, 0)
    if (!dialogOpen() && !document.activeElement?.closest('dialog, #main')) focusMain()
  }, [pathname])
}

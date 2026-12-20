import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { SCROLL_MS, cardPlace, shownSteps, viewAt } from './tourDom'

const FIRST_CARD_HEIGHT = 300

/** The page behind the tour can neither take focus nor scroll by hand; on the end all of it is put back. */
export function useModalPage() {
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const root = document.querySelector('#root')
    const html = document.documentElement
    const wasInert = root?.hasAttribute('inert') ?? false
    const overflow = html.style.overflow
    root?.setAttribute('inert', '')
    html.style.overflow = 'hidden'
    return () => {
      if (root && !wasInert) root.removeAttribute('inert')
      html.style.overflow = overflow
      before?.focus?.()
    }
  }, [])
}

/** The step on show and the way to move between steps; it measures again where the page comes to rest and on resize. */
export function useTourView() {
  const card = useRef<HTMLDialogElement>(null)
  const [view, setView] = useState(() => viewAt(0, FIRST_CARD_HEIGHT))
  const kept = useRef({ index: 0, height: FIRST_CARD_HEIGHT, until: 0, timer: 0 })

  useLayoutEffect(() => {
    const el = card.current
    if (!el) return
    const moved = kept.current.index !== view.index
    kept.current.index = view.index
    kept.current.height = el.offsetHeight
    const place = cardPlace(view.box, el.offsetHeight)
    el.style.setProperty('left', `${place.left}px`)
    el.style.setProperty('top', `${place.top}px`)
    el.style.setProperty('width', `${place.width}px`)
    if (moved || !el.contains(document.activeElement)) el.focus({ preventScroll: true })
  }, [view.box, view.index])

  useEffect(() => {
    const state = kept.current
    const refresh = () => {
      if (Date.now() >= state.until) setView(viewAt(state.index, state.height))
    }
    window.addEventListener('resize', refresh)
    window.addEventListener('scroll', refresh, { passive: true })
    return () => {
      window.clearTimeout(state.timer)
      window.removeEventListener('resize', refresh)
      window.removeEventListener('scroll', refresh)
    }
  }, [])

  const go = (direction: 1 | -1) => {
    const state = kept.current
    const list = shownSteps()
    const at = Math.max(0, Math.min(list.length - 1, list.indexOf(view.index) + direction))
    const next = viewAt(list[at], state.height)
    setView(next)
    if (!next.moving) return
    state.until = Date.now() + SCROLL_MS
    window.clearTimeout(state.timer)
    state.timer = window.setTimeout(() => setView(viewAt(next.index, state.height)), SCROLL_MS + 50)
  }

  return { card, view, go }
}

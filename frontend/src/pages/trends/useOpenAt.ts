import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

const SETTLE_MS = 3000
const TAKES_OVER = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const

/**
 * Scrolls to the section with this id when the address names it and the page is `ready`, and stays there while the
 * sections above it still load, until the person does something.
 */
export function useOpenAt(id: string, ready: boolean) {
  const { hash, key } = useLocation()
  const arrival = `${key}${hash}`
  useEffect(() => {
    const target = ready && arrival.endsWith(`#${id}`) ? document.querySelector(`#${id}`) : null
    const page = target?.closest('main')
    if (!target || !page) return
    const go = () => target.scrollIntoView({ block: 'start' })
    go()
    const stay = new ResizeObserver(go)
    stay.observe(page)
    const stop = () => stay.disconnect()
    TAKES_OVER.forEach((e) => window.addEventListener(e, stop, { once: true, passive: true }))
    const timer = window.setTimeout(stop, SETTLE_MS)
    return () => {
      stop()
      window.clearTimeout(timer)
      TAKES_OVER.forEach((e) => window.removeEventListener(e, stop))
    }
  }, [arrival, id, ready])
}

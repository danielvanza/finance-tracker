import { useEffect, useRef, type RefObject } from 'react'

const STOPS = ':is(a[href], button, input, select, textarea, [tabindex="0"]):not(:disabled)'

const open: HTMLElement[] = []
const stilled = new Set<Element>()

function stillBehind() {
  for (const el of stilled) el.removeAttribute('inert')
  stilled.clear()
  const top = open.at(-1)
  document.documentElement.style.overflow = top ? 'hidden' : ''
  if (!top) return
  for (const el of document.body.children) {
    if (el === top || el.matches('[inert], .notices')) continue
    el.setAttribute('inert', '')
    stilled.add(el)
  }
}

function wrapTab(e: KeyboardEvent, scrim: HTMLElement, sheet: HTMLElement) {
  const stops = [
    ...document.querySelectorAll<HTMLElement>('.notices button'),
    ...sheet.querySelectorAll<HTMLElement>(STOPS),
  ].filter((el) => el.checkVisibility?.() ?? true)
  const active = document.activeElement as HTMLElement
  const lost = !scrim.contains(active) && !stops.includes(active)
  const atEdge = e.shiftKey ? active === sheet || active === stops[0] : active === stops.at(-1)
  if (!lost && !atEdge) return
  e.preventDefault()
  ;(e.shiftKey ? stops.at(-1) : stops[0])?.focus()
}

function giveBack(opener: Element | null) {
  if (!(opener instanceof HTMLElement) || opener === document.body) return
  if (opener.isConnected) opener.focus()
  else document.querySelector<HTMLElement>('#main')?.focus({ preventScroll: true })
}

/**
 * Makes a sheet modal while it is mounted (ADR 0002 rule 11): the rest of the page is inert and does not scroll, focus
 * moves in, Tab stays in, Escape calls `onClose`, and focus goes back to what opened it.
 */
export function useModalSheet(
  sheet: RefObject<HTMLElement | null>,
  onClose: () => void,
  initialFocus?: RefObject<HTMLElement | null>,
) {
  const latest = useRef(onClose)
  useEffect(() => {
    latest.current = onClose
  })

  useEffect(() => {
    const el = sheet.current
    const scrim = el?.parentElement
    if (!el || !scrim) return
    const opener = document.activeElement
    open.push(scrim)
    stillBehind()
    ;(initialFocus?.current ?? el).focus()
    const onKey = (e: KeyboardEvent) => {
      if (open.at(-1) !== scrim || e.defaultPrevented || e.isComposing) return
      if (e.key === 'Tab') wrapTab(e, scrim, el)
      if (e.key !== 'Escape') return
      e.preventDefault()
      latest.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      open.splice(open.indexOf(scrim), 1)
      stillBehind()
      giveBack(opener)
    }
  }, [sheet, initialFocus])
}

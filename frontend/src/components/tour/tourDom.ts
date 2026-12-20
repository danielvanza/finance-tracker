import { TOUR_STEPS, type TourStep } from './steps'

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** What the overlay shows: the step, its place among the steps that can be shown, and the box it points at. */
export interface View {
  index: number
  n: number
  count: number
  finishAt: number | undefined
  box: Box | null
  moving: boolean
}

export const PAD = 6
export const SCROLL_MS = 800
const GAP = PAD + 14
const EDGE = 16
const PHONE = 720
const SKIM = 8

const calm = () => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))

/** The elements a step points at that are on screen right now (a phone and a desktop each hide some). */
function targets(step: TourStep): HTMLElement[] {
  if (!step.at) return []
  return [...document.querySelectorAll<HTMLElement>(`[data-tour="${step.at}"]`)].filter(
    (el) => el.getClientRects().length > 0,
  )
}

function boxOf(els: HTMLElement[]): Box {
  const rects = els.map((el) => el.getBoundingClientRect())
  return {
    left: Math.min(...rects.map((r) => r.left)),
    top: Math.min(...rects.map((r) => r.top)),
    right: Math.max(...rects.map((r) => r.right)),
    bottom: Math.max(...rects.map((r) => r.bottom)),
  }
}

/** The steps that have something to point at on this screen (the welcome and the last always do), as indexes. */
export const shownSteps = () => TOUR_STEPS.flatMap((step, i) => (!step.at || targets(step).length > 0 ? [i] : []))

/** Scrolls the page when the card would fit neither below nor above the box; the box as it will be once there. */
function revealed(box: Box, cardHeight: number): { box: Box; moving: boolean } {
  const H = window.innerHeight
  const below = box.top >= SKIM && box.bottom + GAP + cardHeight + EDGE <= H
  const above = box.bottom <= H - SKIM && box.top - GAP - cardHeight >= EDGE
  if (below || above) return { box, moving: false }
  const top = clamp(
    window.scrollY + box.top - (window.innerWidth <= PHONE ? 96 : 120),
    0,
    document.documentElement.scrollHeight - H,
  )
  const shift = top - window.scrollY
  if (Math.abs(shift) < 1) return { box, moving: false }
  window.scrollTo({ top, behavior: calm() ? 'smooth' : 'auto' })
  return { box: { ...box, top: box.top - shift, bottom: box.bottom - shift }, moving: true }
}

/** Step `index` as it shows on this screen, scrolling its element into view first when that is needed. */
export function viewAt(index: number, cardHeight: number): View {
  const list = shownSteps()
  const els = targets(TOUR_STEPS[index])
  const shown = els.length > 0 ? revealed(boxOf(els), cardHeight) : { box: null, moving: false }
  return { index, n: list.indexOf(index) + 1, count: list.length, finishAt: list.at(-2), ...shown }
}

/** Where the card goes: below the box, else above it, or centred when a step points at nothing. */
export function cardPlace(box: Box | null, height: number) {
  const W = window.innerWidth
  const H = window.innerHeight
  const width = Math.min(box ? 360 : 400, W - 2 * EDGE)
  if (!box) return { left: (W - width) / 2, top: W <= PHONE ? H - height - 96 : (H - height) / 2, width }
  let top = box.bottom + GAP
  if (top + height > H - EDGE) top = box.top - GAP - height
  if (top < EDGE) top = clamp(box.bottom + GAP, EDGE, H - height - EDGE)
  return { left: clamp((box.left + box.right) / 2 - width / 2, EDGE, W - width - EDGE), top, width }
}

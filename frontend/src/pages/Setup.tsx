import { useEffect, useRef, type ComponentType, type MouseEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import BudgetPlanner from '../components/BudgetPlanner'
import Rules from './Rules'
import Settings from './Settings'
import CategoryManager from '../components/CategoryManager'
import SetAsides from '../components/SetAsides'
import TargetSplit from '../components/TargetSplit'
import OwnNames from '../components/OwnNames'
import YourData from '../components/reports/YourData'
import TourSection from '../components/tour/TourSection'
import { SETUP_SECTIONS } from './setup/sections'

const COLUMNS: [string, ComponentType][][] = [
  [
    ['budget', BudgetPlanner],
    ['rules', Rules],
  ],
  [['categories', CategoryManager]],
  [
    ['set-asides', SetAsides],
    ['target-split', TargetSplit],
    ['own-accounts', OwnNames],
    ['month-start', Settings],
    ['tour', TourSection],
    ['your-data', YourData],
  ],
]

const calm = () => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const SETTLE_MS = 3000
const idOf = (hash: string) => {
  try {
    return decodeURIComponent(hash.slice(1))
  } catch {
    return hash.slice(1)
  }
}

/** The Plan page: what the household sets, a section each, with a row of links to them. */
export default function Setup() {
  const grid = useRef<HTMLDivElement>(null)
  const { hash, key } = useLocation()
  const navigate = useNavigate()
  const first = useRef(true)

  useEffect(() => {
    const arriving = first.current
    first.current = false
    const id = idOf(hash)
    if (!id) return
    const go = (behavior: ScrollBehavior) =>
      document.querySelector(`#${id}`)?.scrollIntoView?.({ block: 'start', behavior })
    go(!arriving && calm() ? 'smooth' : 'auto')
    if (!arriving || !grid.current || typeof ResizeObserver === 'undefined') return
    const stay = new ResizeObserver(() => go('auto'))
    stay.observe(grid.current)
    const stop = () => stay.disconnect()
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const
    events.forEach((e) => window.addEventListener(e, stop, { once: true, passive: true }))
    const timer = window.setTimeout(stop, SETTLE_MS)
    return () => {
      stop()
      window.clearTimeout(timer)
      events.forEach((e) => window.removeEventListener(e, stop))
    }
  }, [hash, key])

  const jump = (e: MouseEvent, id: string) => {
    e.preventDefault()
    navigate({ hash: `#${id}` }, { replace: true })
    const heading = document.querySelector<HTMLElement>(`#${id} h2`)
    if (heading) heading.tabIndex = -1
    heading?.focus({ preventScroll: true })
  }

  return (
    <>
      <div className="page-head">
        <h1>Plan</h1>
      </div>
      <nav className="setup-jump" aria-label="Jump to a section">
        {SETUP_SECTIONS.map((s) => (
          <a key={s.id} className="btn" href={`#${s.id}`} onClick={(e) => jump(e, s.id)}>
            {s.label}
          </a>
        ))}
      </nav>
      <div className="setup-sections" ref={grid}>
        {COLUMNS.map((column) => (
          <div className="setup-col" key={column[0][0]}>
            {column.map(([id, Body]) => (
              <div className="setup-slot" id={id} key={id}>
                <Body />
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  )
}

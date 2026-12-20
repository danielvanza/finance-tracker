import type { KeyboardEvent } from 'react'
import TourCard from './TourCard'
import { PAD } from './tourDom'
import { useModalPage, useTourView } from './useTourView'
import '../../styles/tour.css'

/** Escape skips the tour; Tab stays on the card's own buttons. */
function keysOf(card: HTMLElement | null, skip: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      skip()
    }
    if (e.key !== 'Tab' || !card) return
    const stops = [...card.querySelectorAll<HTMLElement>('button')]
    const edge = e.shiftKey ? [card, stops[0]] : [stops.at(-1)]
    if (!edge.includes(document.activeElement as HTMLElement)) return
    e.preventDefault()
    ;(e.shiftKey ? stops.at(-1) : stops[0])?.focus()
  }
}

/**
 * The spotlight tour: the page dimmed except a cut-out around the element, and a card beside it with the
 * step counter, Back, Next and Skip. `onEnd('done')` after the last step, `onEnd('skipped')` from Skip or Escape.
 */
export default function TourOverlay({ onEnd }: { onEnd: (how: 'done' | 'skipped') => void }) {
  const { card, view, go } = useTourView()
  useModalPage()
  const { box } = view

  return (
    <div className="tour" role="presentation" onKeyDown={(e) => keysOf(card.current, () => onEnd('skipped'))(e)}>
      <div className={`tour-scrim${box ? '' : ' is-on'}`} />
      {box && (
        <div
          className={`tour-spot${view.moving ? ' is-moving' : ''}`}
          style={{
            left: box.left - PAD,
            top: box.top - PAD,
            width: box.right - box.left + 2 * PAD,
            height: box.bottom - box.top + 2 * PAD,
          }}
        />
      )}
      <TourCard
        ref={card}
        view={view}
        onBack={() => go(-1)}
        onNext={() => go(1)}
        onSkip={() => onEnd('skipped')}
        onDone={() => onEnd('done')}
      />
    </div>
  )
}

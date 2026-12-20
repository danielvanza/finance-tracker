import type { Ref } from 'react'
import { Check, PiggyBank } from 'lucide-react'
import { TOUR_STEPS } from './steps'
import type { View } from './tourDom'

const LAST = TOUR_STEPS.length - 1

interface Props {
  view: View
  ref: Ref<HTMLDialogElement>
  onBack: () => void
  onNext: () => void
  onSkip: () => void
  onDone: () => void
}

function Header({ view, first, edge, onSkip }: Pick<Props, 'view' | 'onSkip'> & { first: boolean; edge: boolean }) {
  if (edge) {
    return (
      <div className="tour-mark">
        {first ? <PiggyBank size={26} aria-hidden="true" /> : <Check size={26} strokeWidth={2.4} aria-hidden="true" />}
      </div>
    )
  }
  return (
    <>
      <div className="tour-top">
        <span className="tour-count">
          Step {view.n} of {view.count}
        </span>
        <button type="button" className="btn btn-quiet" onClick={onSkip}>
          Skip tour
        </button>
      </div>
      <div className="tour-track">
        <i style={{ width: `${(view.n / view.count) * 100}%` }} />
      </div>
    </>
  )
}

function nextLabel(view: View, first: boolean, last: boolean) {
  if (first) return 'Show me around'
  if (last) return 'Done'
  return view.index === view.finishAt ? 'Finish' : 'Next'
}

/** The card beside the spotlight: step counter, the step's words, Back, Next and Skip. */
export default function TourCard({ view, ref, onBack, onNext, onSkip, onDone }: Props) {
  const step = TOUR_STEPS[view.index]
  const first = view.index === 0
  const last = view.index === LAST
  const edge = first || last
  return (
    <dialog ref={ref} open className="tour-card" aria-modal="true" aria-labelledby="tour-title" tabIndex={-1}>
      <Header view={view} first={first} edge={edge} onSkip={onSkip} />
      <h2 id="tour-title" className={edge ? 'tour-big' : undefined}>
        {step.title}
      </h2>
      <p>{step.body}</p>
      {first && <p className="tour-meta">{view.count} steps</p>}
      <div className="tour-actions">
        {first ? (
          <button type="button" className="btn btn-quiet" onClick={onSkip}>
            Skip tour
          </button>
        ) : (
          <button type="button" className={last ? 'btn btn-quiet' : 'btn'} onClick={onBack}>
            Back
          </button>
        )}
        <span className="tour-gap" />
        <button type="button" className="btn btn-primary" onClick={last ? onDone : onNext}>
          {nextLabel(view, first, last)}
        </button>
      </div>
    </dialog>
  )
}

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

function Header({ view, onSkip }: Pick<Props, 'view' | 'onSkip'>) {
  if (view.index === 0 || view.index === LAST) {
    return (
      <div className="tour-mark">
        {view.index === 0 ? (
          <PiggyBank size={26} aria-hidden="true" />
        ) : (
          <Check size={26} strokeWidth={2.4} aria-hidden="true" />
        )}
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

function nextLabel(view: View) {
  if (view.index === 0) return 'Show me around'
  if (view.index === LAST) return 'Done'
  return view.index === view.finishAt ? 'Finish' : 'Next'
}

/** The card beside the spotlight: step counter, the step's words, Back, Next and Skip. */
export default function TourCard({ view, ref, onBack, onNext, onSkip, onDone }: Props) {
  const step = TOUR_STEPS[view.index]
  const edge = view.index === 0 || view.index === LAST
  return (
    <dialog ref={ref} open className="tour-card" aria-modal="true" aria-labelledby="tour-title" tabIndex={-1}>
      <Header view={view} onSkip={onSkip} />
      <h2 id="tour-title" className={edge ? 'tour-big' : undefined}>
        {step.title}
      </h2>
      <p>{step.body}</p>
      {view.index === 0 && <p className="tour-meta">{view.count} steps</p>}
      <div className="tour-actions">
        {view.index === 0 ? (
          <button type="button" className="btn btn-quiet" onClick={onSkip}>
            Skip tour
          </button>
        ) : (
          <button type="button" className={view.index === LAST ? 'btn btn-quiet' : 'btn'} onClick={onBack}>
            Back
          </button>
        )}
        <span className="tour-gap" />
        <button type="button" className="btn btn-primary" onClick={view.index === LAST ? onDone : onNext}>
          {nextLabel(view)}
        </button>
      </div>
    </dialog>
  )
}

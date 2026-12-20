import { RotateCcw } from 'lucide-react'
import { useTour } from './TourProvider'

/** The "Tour" section at the end of Plan: plays the first-run tour again from step 1. A section for `.setup-sections`. */
export default function TourSection() {
  const { replay } = useTour()
  return (
    <section className="section">
      <h2>Tour</h2>
      <div className="panel setup-panel">
        <div className="setup-tour">
          <span>
            Tour of Finances<small>The Overview, step by step</small>
          </span>
          <button type="button" className="btn" onClick={replay}>
            <RotateCcw size={16} aria-hidden="true" />
            Replay tour
          </button>
        </div>
      </div>
    </section>
  )
}

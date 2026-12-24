import { Component, type ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'

const STOPPED = 'This part stopped working'
const reload = () => window.location.reload()

interface Props {
  children: ReactNode
  /** Shown instead of the panel with a Reload button. */
  fallback?: ReactNode
}

/** Keeps the rest of the app on screen when what is inside it breaks while drawing. */
export default class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    if (this.props.fallback !== undefined) return this.props.fallback
    return (
      <div role="alert" className="notice notice-error">
        <span className="notice-icon" aria-hidden="true">
          <CircleAlert size={18} />
        </span>
        <div className="notice-body">
          <strong>{STOPPED}</strong>
          Your saved data is safe. Reload the page.
        </div>
        <button type="button" className="btn btn-sm" onClick={reload}>
          Reload
        </button>
      </div>
    )
  }
}

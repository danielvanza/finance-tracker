import { CircleAlert, X } from 'lucide-react'

interface ErrorBannerProps {
  message: string
  /** Default: "Not saved" for a banner that can be dismissed (a failed change), else "This didn't load". */
  title?: string
  onDismiss?: () => void
  /** Shows a "Try again" button that calls this. */
  onRetry?: () => void
}

/** A failure in its place on the page, announced as an alert. */
export default function ErrorBanner({ message, title, onDismiss, onRetry }: ErrorBannerProps) {
  return (
    <div role="alert" className="notice notice-error">
      <span className="notice-icon" aria-hidden="true">
        <CircleAlert size={18} />
      </span>
      <div className="notice-body">
        <strong>{title ?? (onDismiss ? 'Not saved' : "This didn't load")}</strong>
        {message}
      </div>
      {onRetry && (
        <button type="button" className="btn btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
      {onDismiss && (
        <button type="button" className="notice-close" onClick={onDismiss} aria-label="Dismiss error">
          <X size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

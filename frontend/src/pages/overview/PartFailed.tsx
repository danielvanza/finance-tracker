/** What a part of the page shows in its own place when its data did not load. */
export default function PartFailed({
  text = "This part didn't load.",
  busy,
  onRetry,
}: {
  text?: string
  /** It is being asked for again. */
  busy: boolean
  onRetry: () => void
}) {
  return (
    <p className="ov-missing" role="alert">
      <span>{text}</span>
      <button type="button" className="btn btn-sm" onClick={onRetry} disabled={busy}>
        {busy ? 'Trying…' : 'Try again'}
      </button>
    </p>
  )
}

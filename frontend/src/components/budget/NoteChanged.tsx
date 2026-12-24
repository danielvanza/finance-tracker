interface Props {
  /** The note as it is saved now, '' when it was removed. */
  theirs: string
  onKeepMine: () => void
  onUseTheirs: () => void
}

/** Under a note that was changed elsewhere while it was being typed here: which of the two to keep. */
export default function NoteChanged({ theirs, onKeepMine, onUseTheirs }: Props) {
  return (
    <div className="bud-changed" role="alert">
      <p>{theirs ? `This note was changed in the meantime: “${theirs}”` : 'This note was removed in the meantime.'}</p>
      <div className="setup-form-actions">
        <button type="button" className="btn btn-sm" onClick={onKeepMine}>
          Keep mine
        </button>
        <button type="button" className="btn btn-sm" onClick={onUseTheirs}>
          {theirs ? 'Use that one' : 'Leave it out'}
        </button>
      </div>
    </div>
  )
}

import { Link } from 'react-router-dom'
import { Plus, Search, Upload } from 'lucide-react'
import { MOD } from './keys'
import './shell-entries.css'

/** Find: a 44px chip in the phone's top row, a field in the desktop side panel. */
export function FindButtons({ onOpen }: { onOpen: () => void }) {
  return (
    <>
      <button
        type="button"
        className="find-chip"
        aria-label="Find or do anything"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={onOpen}
      >
        <Search size={18} aria-hidden="true" />
      </button>
      <button type="button" className="find-well" aria-keyshortcuts="Control+K Meta+K" onClick={onOpen}>
        <Search size={16} aria-hidden="true" />
        <span>Find anything</span>
        <kbd className="kbd">{MOD} K</kbd>
      </button>
    </>
  )
}

export function AddChip({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      className="add-chip"
      aria-label="Add transaction"
      aria-keyshortcuts="N"
      data-tour="add"
      onClick={onOpen}
    >
      <Plus size={18} aria-hidden="true" />
    </button>
  )
}

export function AddRow({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" className="btn add-row" aria-keyshortcuts="N" data-tour="add" onClick={onOpen}>
      <Plus size={16} aria-hidden="true" />
      <span>Add transaction</span>
      <kbd className="kbd">N</kbd>
    </button>
  )
}

/** Import, from every page: an icon chip in the phone's top row, the primary button in the desktop side panel. */
export function ImportEntries() {
  return (
    <>
      <Link to="/import" className="import-chip" aria-label="Import a bank file" data-tour="import">
        <Upload size={18} aria-hidden="true" />
      </Link>
      <Link to="/import" className="btn btn-primary import-row" data-tour="import">
        <Upload size={16} aria-hidden="true" />
        <span>Import bank file</span>
      </Link>
    </>
  )
}

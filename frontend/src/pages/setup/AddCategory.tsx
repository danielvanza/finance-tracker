import { useState } from 'react'
import { Plus } from 'lucide-react'
import { api } from '../../api'
import { useNotice } from '../../components/notice/useNotice'
import { GROUP_ORDER, TYPE_META } from '../../components/categorySelect/typeMeta'
import { MAX_CATEGORY_NAME } from './sections'
import { useRun } from './useRun'

interface FieldsProps {
  name: string
  kind: string
  onName: (name: string) => void
  onKind: (kind: string) => void
}

function Fields({ name, kind, onName, onKind }: FieldsProps) {
  return (
    <div className="setup-form">
      <div className="form-row">
        <label className="lab" htmlFor="new-category-name">
          Name
        </label>
        <input
          id="new-category-name"
          className="field"
          maxLength={MAX_CATEGORY_NAME}
          value={name}
          onChange={(e) => onName(e.target.value)}
          placeholder="e.g. Pet Care"
        />
      </div>
      <div className="form-row">
        <label className="lab" htmlFor="new-category-type">
          Type
        </label>
        <select id="new-category-type" className="field" value={kind} onChange={(e) => onKind(e.target.value)}>
          {GROUP_ORDER.map((type) => (
            <option key={type} value={type}>
              {TYPE_META[type].label}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}

function AddForm({ onAdded, onClose }: { onAdded: () => void; onClose: () => void }) {
  const notify = useNotice()
  const { busy, error, setError, run } = useRun()
  const [name, setName] = useState('')
  const [kind, setKind] = useState('needs')

  const type = (set: (text: string) => void) => (text: string) => {
    set(text)
    setError('')
  }

  const add = async () => {
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Give the category a name.')
      return
    }
    if (!(await run(() => api.createCategory({ name: trimmed, type: kind })))) return
    notify({ text: `${trimmed} added to ${TYPE_META[kind].label}.` })
    onAdded()
    onClose()
  }

  return (
    <div className="setup-add-form">
      <Fields name={name} kind={kind} onName={type(setName)} onKind={type(setKind)} />
      {error && (
        <p role="alert" className="setup-error">
          {error}
        </p>
      )}
      <div className="setup-form-actions">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void add()}>
          {busy ? 'Adding…' : 'Add category'}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  )
}

/** "Add category" and, once pressed, its form; `onAdded` after one is saved. */
export default function AddCategory({ onAdded }: { onAdded: () => void }) {
  const [open, setOpen] = useState(false)
  if (open) return <AddForm onAdded={onAdded} onClose={() => setOpen(false)} />
  return (
    <button type="button" className="btn" onClick={() => setOpen(true)}>
      <Plus size={15} aria-hidden="true" />
      Add category
    </button>
  )
}

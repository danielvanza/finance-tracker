import { ArrowDown, ArrowUp, GripVertical, Trash2 } from 'lucide-react'
import type { Category } from '../../types'
import { GROUP_ORDER, TYPE_META } from '../../components/categorySelect/typeMeta'
import { MAX_CATEGORY_NAME } from './sections'

const Grip = () => <GripVertical size={16} className="setup-grip" aria-hidden="true" />

interface FieldsProps {
  category: Category
  name: string
  onName: (name: string) => void
  /** The name field was left, or Enter was pressed in it. */
  onNamed: () => void
  onType: (type: string) => void
  onDelete: () => void
}

/** A category's name, what it counts as, and its delete button. */
export function CategoryFields({ category, name, onName, onNamed, onType, onDelete }: FieldsProps) {
  return (
    <>
      <Grip />
      <input
        className="setup-name"
        maxLength={MAX_CATEGORY_NAME}
        value={name}
        onChange={(e) => onName(e.target.value)}
        onBlur={onNamed}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        aria-label={`${category.name} name`}
      />
      <select
        className="field setup-type"
        value={category.type}
        onChange={(e) => onType(e.target.value)}
        aria-label={`${category.name} counts as`}
      >
        {GROUP_ORDER.map((type) => (
          <option key={type} value={type}>
            {TYPE_META[type].label}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="btn btn-sm btn-danger setup-icon"
        onClick={onDelete}
        aria-label={`Delete ${category.name}`}
      >
        <Trash2 size={15} aria-hidden="true" />
      </button>
    </>
  )
}

interface PlaceProps {
  name: string
  isFirst: boolean
  isLast: boolean
  onMove: (by: 1 | -1) => void
}

/** A category while the order is being changed: its name and the arrows that move it. */
export function CategoryPlace({ name, isFirst, isLast, onMove }: PlaceProps) {
  return (
    <>
      <Grip />
      <span className="setup-cat-name">{name}</span>
      <button
        type="button"
        className="btn btn-sm setup-icon"
        aria-disabled={isFirst}
        onClick={() => {
          if (!isFirst) onMove(-1)
        }}
        aria-label={`Move ${name} up`}
      >
        <ArrowUp size={15} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="btn btn-sm setup-icon"
        aria-disabled={isLast}
        onClick={() => {
          if (!isLast) onMove(1)
        }}
        aria-label={`Move ${name} down`}
      >
        <ArrowDown size={15} aria-hidden="true" />
      </button>
    </>
  )
}

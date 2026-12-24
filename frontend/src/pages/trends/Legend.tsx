import { SERIES, type Kind } from './series'

/** Which colour is which kind. */
export default function Legend({ kinds }: { kinds: readonly Kind[] }) {
  return (
    <ul className="trend-legend">
      {kinds.map((kind) => (
        <li key={kind}>
          <i className={`is-${kind}`} aria-hidden="true" />
          {SERIES.find((s) => s.kind === kind)?.label ?? 'Other'}
        </li>
      ))}
    </ul>
  )
}

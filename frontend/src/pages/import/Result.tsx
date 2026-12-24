import { Link } from 'react-router-dom'
import type { ImportConfirmResponse } from '../../types'
import { BANKS } from './bank'
import { plural } from '../../plural'

interface Props {
  data: ImportConfirmResponse
  bank: string
  /** Set while picking up after a gap: the next bank still behind, or null when they are all in. */
  catchup: { next: string | null; toSort: number } | null
  headingRef: React.Ref<HTMLHeadingElement>
  onAgain: (bank?: string) => void
}

/** What was added, what needs a look, then the next step. The full count folds away. */
export default function Result({ data, bank, catchup, headingRef, onAgain }: Props) {
  const toSort = data.doubtful + data.uncategorised
  const sorted = data.categorised_by_rule + data.categorised_by_ai
  const added = `${plural(data.imported, 'payment')}${data.skipped_duplicates ? `, ${data.skipped_duplicates} already in` : ''}`

  const line =
    toSort > 0 ? (
      <>
        {sorted > 0 && (
          <>
            <strong>{plural(sorted, 'payment')}</strong> sorted and counted,{' '}
          </>
        )}
        <strong>{toSort}</strong> {toSort === 1 ? 'needs' : 'need'} your answer.
      </>
    ) : (
      <>
        All <strong>{data.imported}</strong> sorted and counted. Nothing to sort.
      </>
    )

  const backlog = catchup && catchup.toSort > 0 ? catchup.toSort : toSort
  const next = catchup?.next ?? null
  const primary = next ? (
    <button type="button" className="btn btn-primary" onClick={() => onAgain(next)}>
      Next: {BANKS[next]}
    </button>
  ) : backlog > 0 ? (
    <Link to="/transactions?review=1" className="btn btn-primary">
      Sort {plural(backlog, 'payment')}
    </Link>
  ) : (
    <Link to="/" className="btn btn-primary">
      See Overview
    </Link>
  )

  return (
    <section className="panel import-done" aria-labelledby="import-result-title">
      <h2 id="import-result-title" className="import-done-heading" tabIndex={-1} ref={headingRef}>
        {catchup ? `${BANKS[bank]} added` : 'Import finished'}
      </h2>
      <p className="import-done-title num">{catchup ? added : `Added ${added}`}</p>
      <p className="import-done-line num">{line}</p>
      <div className="import-done-actions">
        {primary}
        {next ? (
          toSort > 0 && (
            <Link to="/transactions?review=1" className="btn">
              Sort first
            </Link>
          )
        ) : (
          <button type="button" className="btn" onClick={() => onAgain()}>
            Import another file
          </button>
        )}
      </div>
      <details className="import-more">
        <summary>The full count</summary>
        <dl className="import-tally num">
          <div>
            <dt>Imported</dt>
            <dd>{data.imported}</dd>
          </div>
          <div>
            <dt>Already here</dt>
            <dd>{data.skipped_duplicates}</dd>
          </div>
          <div>
            <dt>Sorted by your rules</dt>
            <dd>{data.categorised_by_rule}</dd>
          </div>
          <div>
            <dt>Sorted automatically (Claude was sure)</dt>
            <dd>{data.categorised_by_ai}</dd>
          </div>
          <div>
            <dt>Waiting for your answer</dt>
            <dd>{data.doubtful}</dd>
          </div>
          <div>
            <dt>Could not be sorted</dt>
            <dd>{data.uncategorised}</dd>
          </div>
          {!!data.notes_added && (
            <div>
              <dt>Already in, bank note added</dt>
              <dd>{data.notes_added}</dd>
            </div>
          )}
        </dl>
      </details>
    </section>
  )
}

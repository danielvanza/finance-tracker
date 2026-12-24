import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, TriangleAlert } from 'lucide-react'
import { dayLabel } from '../../dates'
import { formatCents } from '../../money'
import type { ImportPreviewResponse, ImportPreviewRow, Pace } from '../../types'
import { BANKS, looksLikeIng } from './bank'
import { daysBefore, lastDates } from './freshness'
import { showPanel } from './panel'
import { plural } from '../../plural'

function coverage(rows: ImportPreviewRow[]) {
  const dates = rows.map((r) => r.date).sort()
  const a = dayLabel(dates[0])
  const b = dayLabel(dates.at(-1) ?? dates[0])
  if (a === b) return b
  return a.split(' ')[1] === b.split(' ')[1] ? `${a.split(' ')[0]} – ${b}` : `${a} – ${b}`
}

/** Where the bank data stops when a file with only new payments starts more than a day later, else null. */
function gapBefore(rows: ImportPreviewRow[], reaches: string | null | undefined) {
  const first = rows.map((r) => r.date).sort()[0]
  if (!reaches || !first || rows.some((r) => r.duplicate) || daysBefore(reaches, first) <= 1) return null
  return { reaches: dayLabel(reaches), first: dayLabel(first) }
}

function Rows({ rows }: { rows: ImportPreviewRow[] }) {
  return (
    <table className="table card-table import-table">
      <thead>
        <tr>
          <th>Date</th>
          <th>Description</th>
          <th className="right">Amount</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className={r.duplicate ? 'is-duplicate' : undefined}>
            <td className="num import-date">{dayLabel(r.date)}</td>
            <td className="strong import-desc" title={r.description}>
              {r.description}
            </td>
            <td className={`right strong num import-amount${r.amount_cents < 0 ? '' : ' is-in'}`}>
              {r.amount_cents < 0 ? '-' : '+'}
              {formatCents(Math.abs(r.amount_cents))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

interface Props {
  preview: ImportPreviewResponse
  source: string
  file: File | null
  pace: Pace | undefined
  busy: boolean
  loading: boolean
  onConfirm: () => void
  onAnother: () => void
}

/** Step 3: the head says what to do next; new payments come first and those already in fold away. */
export default function Preview({ preview, source, file, pace, busy, loading, onConfirm, onAnother }: Props) {
  const rows = preview.rows
  const fresh = rows.filter((r) => !r.duplicate)
  const seen = rows.filter((r) => r.duplicate)
  const bank = BANKS[source]

  const [isIng, setIsIng] = useState(true)
  useEffect(() => {
    if (rows.length > 0 || !file) return
    let live = true
    looksLikeIng(file).then((yes) => {
      if (live) setIsIng(yes)
    })
    return () => {
      live = false
    }
  }, [rows.length, file])

  const panel = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    showPanel(panel.current)
    heading.current?.focus({ preventScroll: true })
  }, [])

  const reaches = lastDates(pace)[source]
  const gap = gapBefore(rows, reaches)

  let title: string
  let say: React.ReactNode
  let action: React.ReactNode
  if (rows.length === 0) {
    title = `No ${bank} payments in this file`
    say = isIng ? (
      <>The file has the right columns but no payments in it.</>
    ) : (
      <>This does not look like an ING export. Only ING files can be imported.</>
    )
    action = (
      <button type="button" className="btn" onClick={onAnother}>
        Choose another file
      </button>
    )
  } else if (fresh.length === 0) {
    const end = rows
      .map((r) => r.date)
      .sort()
      .pop() as string
    title = 'Nothing new in this file'
    say = (
      <>
        {rows.length === 1 ? 'The payment is already in.' : `All ${rows.length} payments are already in.`} The file
        covers {coverage(rows)}
        {reaches && reaches >= end ? ` and ${bank} already reaches ${dayLabel(reaches)}.` : '.'}
      </>
    )
    action = (
      <button type="button" className="btn" onClick={onAnother}>
        Choose another file
      </button>
    )
  } else {
    title = `${fresh.length} new to add`
    say = (
      <>
        <span className="import-new">{fresh.length} new</span>
        {seen.length > 0 && `, ${seen.length} already in`}. The file covers {coverage(rows)}.
      </>
    )
    action = (
      <button type="button" className="btn btn-primary" onClick={onConfirm} disabled={loading}>
        {busy ? (
          <>
            <LoaderCircle size={16} className="import-spin" aria-hidden="true" />
            Importing…
          </>
        ) : (
          `Import ${plural(fresh.length, 'new payment')}`
        )}
      </button>
    )
  }

  return (
    <section ref={panel} className="panel import-preview" aria-labelledby="import-step-confirm">
      <div className="import-preview-head">
        <div>
          <h2 id="import-step-confirm" ref={heading} tabIndex={-1}>
            {title}
          </h2>
          <p className="import-say num">{say}</p>
          {gap && (
            <p className="import-gap num">
              <TriangleAlert size={16} aria-hidden="true" />
              <span>
                {bank} data runs to {gap.reaches} and this file starts {gap.first}. If you paid anything in between,
                export from {gap.reaches}.
              </span>
            </p>
          )}
        </div>
        {action}
      </div>
      {fresh.length > 0 && <Rows rows={fresh} />}
      {seen.length > 0 && (
        <details className="import-fold">
          <summary>Show the {plural(seen.length, 'payment')} already in</summary>
          <Rows rows={seen} />
        </details>
      )}
    </section>
  )
}

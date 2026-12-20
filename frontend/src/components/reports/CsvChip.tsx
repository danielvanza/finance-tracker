import { Download } from 'lucide-react'
import type { CsvTransaction } from './types'
import { csvFilename, downloadCsv } from './csv'
import '../../styles/reports.css'

export default function CsvChip({
  rows,
  filename,
  className = 'btn',
}: {
  rows: readonly CsvTransaction[]
  filename?: string
  className?: string
}) {
  return (
    <button
      type="button"
      className={`${className} rep-csv`}
      disabled={rows.length === 0}
      title="The rows listed now, as a file"
      onClick={() => downloadCsv(rows, filename ?? csvFilename('transactions'))}
    >
      <Download size={15} aria-hidden="true" />
      CSV
    </button>
  )
}

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, FileText, LoaderCircle, Upload } from 'lucide-react'
import { ApiError, api } from '../api'
import type { ImportConfirmResponse, ImportPreviewResponse, Pace } from '../types'
import { dayLabel } from '../dates'
import ErrorBanner from '../components/ErrorBanner'
import { describeApiError } from '../components/apiError'
import Catchup from './import/Catchup'
import Preview from './import/Preview'
import Result from './import/Result'
import { showPanel } from './import/panel'
import { catchupPath, catchupProgress } from './import/catchup'

const isRefused = (e: unknown) =>
  e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 403

/** The Import page: pick an ING file, see what is new in it, bring it in. */
export default function Import() {
  const qc = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null)
  const [result, setResult] = useState<{ data: ImportConfirmResponse; bank: string } | null>(null)
  const [imported, setImported] = useState<string[]>([])
  const [busy, setBusy] = useState<'preview' | 'confirm' | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState<{ title: string; text: string } | null>(null)
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const alertBox = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const focusFileNext = useRef(false)

  const paceQuery = useQuery({ queryKey: ['pace', 'current'], queryFn: () => api.getPace() })
  const pace = paceQuery.data
  const isFirstLook = paceQuery.isLoading && paceQuery.failureCount === 0
  const [snapshot, setSnapshot] = useState<Pace | null>(null)
  if (pace && !snapshot) setSnapshot(pace)
  const path = snapshot ? catchupPath(snapshot) : null

  const source = 'ing'
  const loading = busy !== null

  useEffect(() => {
    if (result) resultHeading.current?.focus()
    else if (focusFileNext.current) {
      focusFileNext.current = false
      fileInput.current?.focus()
    }
  }, [result])

  useEffect(() => {
    if (error) showPanel(alertBox.current)
  }, [error])

  const choose = (next: File | null) => {
    if (!next && fileInput.current) fileInput.current.value = ''
    setError(null)
    setFile(next)
    setPreview(null)
    setResult(null)
  }

  const chooseDropped = useRef(choose)
  chooseDropped.current = choose
  useEffect(() => {
    let depth = 0
    const hasFile = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => {
      if (hasFile(e)) {
        depth++
        setDragOver(true)
      }
    }
    const over = (e: DragEvent) => {
      if (hasFile(e)) e.preventDefault()
    }
    const leave = (e: DragEvent) => {
      if (hasFile(e) && --depth <= 0) {
        depth = 0
        setDragOver(false)
      }
    }
    const drop = (e: DragEvent) => {
      if (!hasFile(e)) return
      e.preventDefault()
      depth = 0
      setDragOver(false)
      const dropped = e.dataTransfer?.files[0]
      if (!dropped) return
      if (/\.csv$/i.test(dropped.name)) chooseDropped.current(dropped)
      else
        setError({
          title: `${dropped.name} can't be used`,
          text: 'That is not a CSV file. In ING, choose CSV when you export.',
        })
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [])

  const handlePreview = async () => {
    if (!file) return
    setBusy('preview')
    setError(null)
    try {
      const data = await api.previewImport(file)
      setPreview(data)
      setResult(null)
    } catch (e) {
      if (isRefused(e)) choose(null)
      setError({
        title: isRefused(e) ? `${file.name} can't be used` : 'That file could not be read',
        text: describeApiError(e),
      })
    } finally {
      setBusy(null)
    }
  }

  const handleConfirm = async () => {
    if (!file) return
    setBusy('confirm')
    setError(null)
    try {
      const data = await api.confirmImport(file)
      void qc.invalidateQueries({ queryKey: ['pace'] })
      setImported((list) => [...list, source])
      setResult({ data, bank: source })
      setPreview(null)
      setFile(null)
    } catch (e) {
      setError({
        title: "The import didn't finish",
        text: `${describeApiError(e)} You can press Import again: payments that are already in are skipped.`,
      })
    } finally {
      setBusy(null)
    }
  }

  const another = () => {
    focusFileNext.current = true
    setFile(null)
    setPreview(null)
    setError(null)
    setResult(null)
  }

  const progress = path ? catchupProgress(path, pace ?? null, imported) : null

  return (
    <>
      <Link to="/" className="btn import-back">
        <ChevronLeft size={16} aria-hidden="true" />
        Back to Overview
      </Link>

      <div className="page-head">
        <h1>Bring in an ING file</h1>
      </div>

      {path && <Catchup path={path} pace={pace} imported={imported} />}

      {!result && isFirstLook && <span className="skeleton import-skeleton" aria-busy="true" aria-label="Loading" />}
      {!result && !isFirstLook && (
        <div className="import-steps">
          <section className="panel import-step">
            <h2>
              <label htmlFor="csv-file">Choose the ING file</label>
            </h2>
            <p className="import-hint">
              Export it from ING&apos;s website or app first, as a CSV file. English and Dutch exports both work.
              {pace?.newest_bank_date && (
                <>
                  {' '}
                  Bank data runs to <strong className="num">{dayLabel(pace.newest_bank_date)}</strong>; payments already
                  in are skipped.
                </>
              )}
            </p>

            <div className={`well import-drop${dragOver ? ' is-over' : ''}`}>
              {file ? (
                <>
                  <FileText size={20} aria-hidden="true" />
                  <strong>{file.name}</strong>
                  <span className="muted num">{String(Math.round(file.size / 102.4) / 10)} KB</span>
                </>
              ) : (
                <>
                  <Upload size={20} aria-hidden="true" />
                  <strong>Choose a file</strong>
                  <span className="muted import-or">or drop one here</span>
                </>
              )}
              <input
                id="csv-file"
                ref={fileInput}
                className="import-file"
                type="file"
                accept=".csv"
                onChange={(e) => choose(e.target.files?.[0] ?? null)}
              />
            </div>

            {file && (
              <button
                type="button"
                className={`btn btn-wide${preview ? '' : ' btn-primary'}`}
                onClick={() => handlePreview()}
                disabled={loading}
              >
                {busy === 'preview' ? (
                  <>
                    <LoaderCircle size={16} className="import-spin" aria-hidden="true" />
                    Analysing…
                  </>
                ) : (
                  'Preview import'
                )}
              </button>
            )}
          </section>
        </div>
      )}

      {error && (
        <div ref={alertBox} className="import-alert">
          <ErrorBanner title={error.title} message={error.text} onDismiss={() => setError(null)} />
        </div>
      )}

      {busy === 'preview' && !preview && (
        <span className="skeleton import-skeleton" aria-busy="true" aria-label="Reading the file" />
      )}

      {preview && (
        <Preview
          preview={preview}
          source={source}
          file={file}
          pace={pace}
          busy={busy === 'confirm'}
          loading={loading}
          onConfirm={handleConfirm}
          onAnother={() => {
            choose(null)
            fileInput.current?.focus()
            fileInput.current?.click()
          }}
        />
      )}

      {result && (
        <Result
          data={result.data}
          bank={result.bank}
          catchup={progress && { next: progress.next, toSort: pace?.to_review ?? 0 }}
          headingRef={resultHeading}
          onAgain={another}
        />
      )}
    </>
  )
}

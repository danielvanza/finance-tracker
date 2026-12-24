import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import ErrorBanner from '../components/ErrorBanner'
import { describeApiError } from '../components/apiError'
import MonthStarts from '../components/MonthStarts'

const ORDINALS: Partial<Record<number, string>> = { 1: 'st', 2: 'nd', 3: 'rd', 21: 'st', 22: 'nd', 23: 'rd' }

/** Plan > Start day: the day every financial month begins, and the date a single one begins. */
export default function Settings() {
  const queryClient = useQueryClient()
  const {
    data: settings,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['settings'],
    queryFn: api.getSettings,
  })

  const [typed, setStartDay] = useState<string | null>(null)
  const startDay = typed ?? settings?.financial_month_start_day ?? ''
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState('')

  const [asking, setAsking] = useState(false)
  const day = /^\d{1,2}$/u.test(startDay.trim()) ? Number(startDay) : 0
  const possible = day >= 1 && day <= 28

  const mutation = useMutation({
    mutationFn: () => api.patchSetting('financial_month_start_day', String(day)),
    onSuccess: async () => {
      setAsking(false)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
      await queryClient.invalidateQueries()
      setStartDay(null)
    },
    onError: (e) => {
      setAsking(false)
      setSaved(false)
      setSaveError(describeApiError(e))
    },
  })

  const handleSave = () => {
    setSaveError(possible ? '' : 'Pick a day from 1 to 28.')
    setAsking(possible)
  }

  const now = new Date()
  let exampleText = ''
  if (possible) {
    if (day === 1) {
      exampleText = `1 ${now.toLocaleString('en-GB', { month: 'short' })} – ${new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()} ${now.toLocaleString('en-GB', { month: 'short' })}`
    } else {
      const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, day)
      const endDay = day - 1
      exampleText = `${day} ${prevMonth.toLocaleString('en-GB', { month: 'short' })} – ${endDay} ${now.toLocaleString('en-GB', { month: 'short' })}`
    }
  }

  return (
    <section className="section">
      <h2>Financial month start day</h2>

      {isLoading && <span className="skeleton setup-skeleton" aria-busy="true" aria-label="Loading settings" />}
      {isError && <ErrorBanner message={describeApiError(error)} onRetry={() => void refetch()} />}

      {settings && (
        <div className="panel setup-panel">
          <p className="setup-note">
            The day the salary arrives; each financial month starts here. Between 1 and 28. Changing it redefines every
            past financial month too.
          </p>

          <div className="setup-start">
            <div className="form-row setup-start-day">
              <label className="lab" htmlFor="start-day">
                Day
              </label>
              <input
                id="start-day"
                className="field field-num"
                type="number"
                min={1}
                max={28}
                value={startDay}
                aria-invalid={saveError !== '' || undefined}
                aria-describedby={saveError ? 'start-day-error' : undefined}
                onChange={(e) => {
                  setStartDay(e.target.value)
                  setSaveError('')
                  setAsking(false)
                }}
              />
            </div>
            {asking ? (
              <div className="setup-ask" role="alert">
                <p>
                  Start every month on the {day}
                  {ORDINALS[day] ?? 'th'}? All past months move with it.
                </p>
                <div className="setup-form-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => mutation.mutate()}
                    disabled={mutation.isPending}
                  >
                    {mutation.isPending ? 'Changing…' : 'Change it'}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={mutation.isPending}
                    onClick={() => {
                      setAsking(false)
                      setStartDay(null)
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="btn"
                disabled={startDay === settings.financial_month_start_day}
                onClick={handleSave}
              >
                Save
              </button>
            )}
            <output className="setup-saved">{saved && 'Saved'}</output>
            {saveError && (
              <span role="alert" className="setup-error" id="start-day-error">
                {saveError}
              </span>
            )}
            {exampleText && (
              <p className="setup-example">
                Example period for {now.toLocaleString('en', { month: 'long', year: 'numeric' })}:{' '}
                <strong className="num">{exampleText}</strong>
              </p>
            )}
          </div>

          <MonthStarts startDay={parseInt(settings.financial_month_start_day, 10)} />
        </div>
      )}
    </section>
  )
}

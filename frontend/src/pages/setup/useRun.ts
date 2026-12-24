import { useState } from 'react'
import { describeApiError } from '../../components/apiError'

/**
 * Runs one change at a time: `busy` while it runs, `error` is the sentence for the last one that failed, and `run`
 * answers whether it worked. `setError` is for what is wrong before anything is sent.
 */
export function useRun() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (work: () => Promise<unknown>) => {
    if (busy) return false
    setBusy(true)
    setError('')
    try {
      await work()
      return true
    } catch (e) {
      setError(describeApiError(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, setError, run }
}

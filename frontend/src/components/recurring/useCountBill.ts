import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../../api'
import { describeApiError } from '../apiError'
import { useNotice } from '../notice/useNotice'

interface Bill {
  key: string
  name: string
}

/**
 * `count(bill, false)` takes a repeating payment out of the fixed bills and `count(bill, true)` puts it back; one line
 * says what happened, with Undo. `onDone` runs once it is saved; `busy` is true until the figures are up to date.
 */
export function useCountBill() {
  const [busy, setBusy] = useState(false)
  const qc = useQueryClient()
  const notify = useNotice()

  const refresh = () =>
    Promise.all([qc.invalidateQueries({ queryKey: ['recurring'] }), qc.invalidateQueries({ queryKey: ['pace'] })])

  const count = async ({ key, name }: Bill, counted: boolean, onDone: () => void) => {
    const put = (on: boolean) => (on ? api.countBillAgain(key) : api.ignoreBill(key))
    const undo = async () => {
      await put(!counted)
      await refresh()
    }
    setBusy(true)
    try {
      await put(counted)
      notify({
        text: `${name} ${counted ? 'counts as a fixed bill again' : 'no longer counts as a fixed bill'}.`,
        undo,
      })
      onDone()
      await refresh()
    } catch (e) {
      const still = counted ? 'is still not counted as a fixed bill' : 'still counts as a fixed bill'
      notify({ text: `${name} ${still}. ${describeApiError(e)}`, tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return { count, busy }
}

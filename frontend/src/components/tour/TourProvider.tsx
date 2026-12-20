import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api'
import TourOverlay from './TourOverlay'
import '../shell/shell-add.css'

const TourContext = createContext<{ replay: () => void }>({ replay: () => null })

/** Plan's Replay tour button: starts the tour again from step 1, on the Overview. */
export const useTour = () => useContext(TourContext)

const SETTLE_MS = 150
const TOAST_MS = 6000
const CLOSED = 'Tour closed. Replay it any time from Plan.'

/** True once the Overview is on screen and nothing has been loading for a moment, so every step finds its element. */
function useOverviewReady(waiting: boolean) {
  const queryClient = useQueryClient()
  const { pathname } = useLocation()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!waiting || pathname !== '/') return
    let quiet = 0
    const timer = window.setInterval(() => {
      const loading = queryClient.isFetching({
        predicate: (q) => q.queryKey[0] !== 'chat' && q.queryKey[0] !== 'tour',
      })
      const there = document.querySelector('[data-tour="month"]') !== null
      quiet = loading === 0 && there ? quiet + SETTLE_MS : 0
      if (quiet >= 2 * SETTLE_MS) setReady(true)
    }, SETTLE_MS)
    return () => window.clearInterval(timer)
  }, [waiting, pathname, queryClient])
  const reset = useCallback(() => setReady(false), [])
  return { ready: ready && pathname === '/', reset }
}

function useToast() {
  const [toast, setToast] = useState('')
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), TOAST_MS)
    return () => window.clearTimeout(timer)
  }, [toast])
  return { toast, setToast }
}

/**
 * Runs the first-run tour: on a person's first sign-in (the server remembers who has finished or skipped it,
 * on every device) and when Plan's Replay tour asks. It waits on the Overview until the page has filled in.
 */
export function TourProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { data } = useQuery({ queryKey: ['tour'], queryFn: api.getTour })
  const [replaying, setReplaying] = useState(false)
  const wanted = replaying || data?.seen === false
  const { ready, reset } = useOverviewReady(wanted)
  const { toast, setToast } = useToast()

  useEffect(() => {
    if (data?.seen === false) navigate('/', { replace: true })
  }, [data, navigate])

  const value = useMemo(
    () => ({
      replay: () => {
        setToast('')
        reset()
        setReplaying(true)
        navigate('/')
      },
    }),
    [navigate, reset, setToast],
  )

  const end = (how: 'done' | 'skipped') => {
    setReplaying(false)
    reset()
    if (how === 'skipped') setToast(CLOSED)
    queryClient.setQueryData(['tour'], { seen: true })
    api.markTourSeen().catch(() => null)
  }

  return (
    <TourContext.Provider value={value}>
      {children}
      {wanted && ready && createPortal(<TourOverlay onEnd={end} />, document.body)}
      <output className={toast ? 'qa-saved' : 'sr-only'}>{toast}</output>
    </TourContext.Provider>
  )
}

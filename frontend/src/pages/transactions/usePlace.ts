import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/** How many rows a list opens with, and how many "Show more" adds. */
export const PAGE = 60

interface Place {
  shown: number
  top: number
}

const left = new Map<string, Place>()

/** How many rows the list shows. Going Back to the page puts that and the scroll back, once the list is `ready`. */
export function usePlace(ready: boolean): [number, (shown: number) => void] {
  const { key } = useLocation()
  const how = useNavigationType()
  const [place] = useState(() => (how === 'POP' ? left.get(key) : undefined))
  const [shown, setShown] = useState(place?.shown ?? PAGE)

  const now = useRef({ key, shown })
  useLayoutEffect(() => {
    now.current = { key, shown }
  }, [key, shown])
  useLayoutEffect(
    () => () => {
      left.set(now.current.key, { shown: now.current.shown, top: window.scrollY })
    },
    [],
  )

  useEffect(() => {
    if (place && ready) window.scrollTo(0, place.top)
  }, [place, ready])

  return [shown, setShown]
}

import { useEffect, useState, type RefObject } from 'react'

const MAX_HEIGHT = 420

interface PanelPos {
  top: number
  left: number
  width: number
  maxHeight: number
}

/** Where the picker's panel goes: under its trigger, or above it when there is more room; null until measured. */
export function usePanelPos(open: boolean, trigger: RefObject<HTMLElement | null>, minWidth: number) {
  const [pos, setPos] = useState<PanelPos | null>(null)

  useEffect(() => {
    if (!open) return
    const update = () => {
      if (!trigger.current) return
      const rect = trigger.current.getBoundingClientRect()
      const width = Math.min(Math.max(rect.width, minWidth), window.innerWidth - 16)
      const left = Math.max(8, Math.min(rect.left - (width - rect.width) / 2, window.innerWidth - width - 8))
      const below = window.innerHeight - rect.bottom - 8
      const above = rect.top - 8
      const fits = below >= 200 || below >= above
      const maxHeight = Math.min(MAX_HEIGHT, fits ? below : above)
      setPos({ top: fits ? rect.bottom + 6 : rect.top - 6 - maxHeight, left, width, maxHeight })
    }
    update()
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  }, [open, trigger, minWidth])

  return pos
}

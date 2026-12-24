import { useEffect, useRef } from 'react'

interface Layer {
  close: () => void
}

const layers: Layer[] = []
let going = false
let due = false

const depth = () => Number((window.history.state as { sheet?: number } | null)?.sheet ?? 0)

function settle() {
  due = false
  if (going) return
  const extra = depth() - layers.length
  if (extra > 0) {
    going = true
    window.history.go(-extra)
  }
  for (let n = depth() + 1; n <= layers.length; n += 1)
    window.history.pushState({ ...window.history.state, sheet: n }, '')
}

function settleSoon() {
  if (due) return
  due = true
  queueMicrotask(settle)
}

window.addEventListener('popstate', () => {
  if (!going) for (const layer of layers.splice(depth()).toReversed()) layer.close()
  going = false
  settle()
})
settleSoon()

/**
 * While `open`, the phone's or browser's Back calls `onClose` instead of leaving the page; layers on top of each other
 * close one at a time. Closing any other way takes the extra history entry out again. A link inside should navigate with
 * `replace`, so that Back from the new page returns to the page the layer was on.
 */
export function useBackCloses(open: boolean, onClose: () => void) {
  const latest = useRef(onClose)
  useEffect(() => {
    latest.current = onClose
  })

  useEffect(() => {
    if (!open) return
    const layer: Layer = { close: () => latest.current() }
    layers.push(layer)
    settleSoon()
    return () => {
      const at = layers.indexOf(layer)
      if (at !== -1) layers.splice(at, 1)
      settleSoon()
    }
  }, [open])
}

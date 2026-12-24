import { useSyncExternalStore } from 'react'

const wide = () => window.matchMedia?.('(min-width: 1024px)')

function watch(tell: () => void) {
  const media = wide()
  media?.addEventListener('change', tell)
  return () => media?.removeEventListener('change', tell)
}

/** Whether the screen is wide enough for the chat to stand beside the page; below that it is a sheet over it. */
export const useDocked = () => useSyncExternalStore(watch, () => wide()?.matches ?? false)

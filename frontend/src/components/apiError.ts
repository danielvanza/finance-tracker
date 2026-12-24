import { ApiError } from '../api'

/** The words for an expired sign-in, whatever asked for the data. */
export const SIGNED_OUT = 'You are signed out. Reload the page to sign in.'

const NOT_ANSWERING = 'The app is not answering properly. Try again in a minute.'
const BY_STATUS: Partial<Record<number, string>> = {
  0: "Can't reach the app. Check your connection and try again.",
  404: 'This is no longer there. It may have been removed on the other device.',
  422: 'The app could not use what was filled in. Check it and try again.',
  500: NOT_ANSWERING,
  502: NOT_ANSWERING,
  503: NOT_ANSWERING,
  504: NOT_ANSWERING,
}

/** One plain sentence for a failed call: the server's own when it sent one, else what the status means. */
export function describeApiError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 401 || e.status === 403) return SIGNED_OUT
    // FastAPI answers a bare 404 with the detail "Not Found": https://fastapi.tiangolo.com/tutorial/handling-errors/
    if (e.detail && e.detail !== 'Not Found') return e.detail
    const words = BY_STATUS[e.status]
    if (words) return words
  }
  return "That didn't work. Try again."
}

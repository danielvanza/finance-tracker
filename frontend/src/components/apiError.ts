import { ApiError } from '../api'

export function describeApiError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) {
      return "Couldn't reach the server — check your connection and try again."
    }
    if (e.detail) return e.detail
    const text = e.message.startsWith('Request failed') ? null : e.message
    return text ? `Server error ${e.status}: ${text}` : `Server error ${e.status}.`
  }
  return 'Something went wrong — please try again.'
}

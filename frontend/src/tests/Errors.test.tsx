import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiFetch, onWrite } from '../api'
import { describeApiError } from '../components/apiError'
import ErrorBanner from '../components/ErrorBanner'
import ErrorBoundary from '../components/ErrorBoundary'

const answer = (body: string, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, { status }))),
  )

const said = (path = '/x') => apiFetch(path).then(() => 'fine', describeApiError)

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('What a failed call says', () => {
  it('treats a page instead of data as signed out', async () => {
    answer('<!doctype html><p>Sign in</p>')
    await expect(said()).resolves.toBe('You are signed out. Reload the page to sign in.')
  })

  it.each([
    [401, '{"detail":"Not signed in"}', 'You are signed out. Reload the page to sign in.'],
    [500, 'Internal Server Error', 'The app is not answering properly. Try again in a minute.'],
    [422, '{"detail":[]}', 'The app could not use what was filled in. Check it and try again.'],
    [404, '{"detail":"Not Found"}', 'This is no longer there. It may have been removed on the other device.'],
    [404, '{"detail":"This rule is no longer there."}', 'This rule is no longer there.'],
    [418, 'teapot', "That didn't work. Try again."],
  ])('says for %i with %s its own words', async (status, body, words) => {
    answer(body, status)
    await expect(said()).resolves.toBe(words)
  })

  it('says it cannot reach the app when nothing answers', () => {
    expect(describeApiError(new ApiError(0, 'Network error', null))).toBe(
      "Can't reach the app. Check your connection and try again.",
    )
  })

  it('tells about a change that was made, not about a read or a failed change', async () => {
    const tell = vi.fn<() => void>()
    onWrite(tell)
    answer('{}')
    await apiFetch('/x')
    expect(tell).not.toHaveBeenCalled()
    await apiFetch('/x', { method: 'POST' })
    expect(tell).toHaveBeenCalledTimes(1)
    answer('{}', 500)
    await apiFetch('/x', { method: 'POST' }).catch(() => null)
    expect(tell).toHaveBeenCalledTimes(1)
  })
})

function Broken(): never {
  throw new Error('broken')
}

describe('Where it says it', () => {
  it('names a failed read and offers to try again', () => {
    const again = vi.fn<() => void>()
    render(<ErrorBanner message="Why." onRetry={again} />)
    expect(screen.getByRole('alert')).toHaveTextContent("This didn't load")
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(again).toHaveBeenCalledTimes(1)
  })

  it('names a failed change "Not saved"', () => {
    render(<ErrorBanner message="Why." onDismiss={() => null} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Not saved')
  })

  it('keeps the rest of the app when one part breaks', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => null)
    render(
      <>
        <p>The rest</p>
        <ErrorBoundary>
          <Broken />
        </ErrorBoundary>
      </>,
    )
    expect(screen.getByText('The rest')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Your saved data is safe. Reload the page.')
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    quiet.mockRestore()
  })
})

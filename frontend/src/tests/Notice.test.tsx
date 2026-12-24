import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import NoticeProvider from '../components/notice/NoticeProvider'
import { useNotice, type Notice } from '../components/notice/useNotice'

function Page({ notice }: { notice: Notice }) {
  const notify = useNotice()
  return (
    <button type="button" onClick={() => notify(notice)}>
      Save
    </button>
  )
}

function show(notice: Notice) {
  render(
    <NoticeProvider>
      <Page notice={notice} />
    </NoticeProvider>,
  )
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
  fireEvent.click(screen.getByText('Save'))
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('Notice', () => {
  it('says it in a status region that is always there, then goes', async () => {
    show({ text: 'Saved.' })
    expect(screen.getByRole('status')).toHaveTextContent('Saved.')
    await wait(4100)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('offers Undo for 8 seconds, and waits while it has focus', async () => {
    show({ text: 'Removed.', undo: () => Promise.resolve() })
    await wait(7000)
    fireEvent.focus(screen.getByText('Undo'))
    await wait(9000)
    expect(screen.getByText('Undo')).toBeInTheDocument()
    fireEvent.blur(screen.getByText('Undo'))
    await wait(8100)
    expect(screen.queryByText('Undo')).not.toBeInTheDocument()
  })

  it('undoes once and says so, by button or by Ctrl Z', async () => {
    const undo = vi.fn<() => Promise<unknown>>(() => Promise.resolve())
    show({ text: 'Removed.', undo })
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(screen.queryByText('Undo')).not.toBeInTheDocument()
    await wait(0)
    expect(undo).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent('Undone.')
  })

  it('says in the words of the undo what it did, or that it failed', async () => {
    show({ text: 'Moved.', undo: () => Promise.resolve('One was changed since and stays.') })
    fireEvent.click(screen.getByText('Undo'))
    await wait(0)
    expect(screen.getByRole('status')).toHaveTextContent('One was changed since and stays.')
  })
})

describe('Notice that failed or asks', () => {
  it('announces an error as an alert and keeps it until it is dismissed', async () => {
    show({ text: 'Moved.', undo: () => Promise.reject(new Error('no')) })
    fireEvent.click(screen.getByText('Undo'))
    await wait(0)
    await wait(20_000)
    expect(screen.getByRole('alert')).toHaveTextContent("Not undone. That didn't work. Try again.")
    fireEvent.click(screen.getByLabelText('Dismiss'))
    expect(screen.getByRole('alert')).toBeEmptyDOMElement()
  })

  it('runs its action once and goes', () => {
    const run = vi.fn<() => void>()
    show({ text: 'All sorted.', action: { label: 'To Overview', run } })
    fireEvent.click(screen.getByText('To Overview'))
    expect(run).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
})

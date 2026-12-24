import '@testing-library/jest-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { BubbleProps } from 'bot-kit/bubble'
import Chat from '../chat/Chat'

vi.mock('bot-kit/bubble', () => ({
  Bubble: ({ onChange, onClose }: BubbleProps) => (
    <>
      <textarea aria-label="Message" />
      <button type="button" onClick={onClose}>
        Close
      </button>
      <button type="button" onClick={onChange}>
        A reply finishes
      </button>
    </>
  ),
}))

const screenIs = (wide: boolean) =>
  vi.stubGlobal('matchMedia', () => ({
    matches: wide,
    addEventListener: () => null,
    removeEventListener: () => null,
  }))

function show(wide: boolean) {
  screenIs(wide)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Chat />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Open chat' }))
}

function open(this: HTMLDialogElement) {
  this.open = true
}

beforeEach(() => {
  HTMLDialogElement.prototype.show = vi.fn<() => void>(open)
  HTMLDialogElement.prototype.showModal = vi.fn<() => void>(open)
  HTMLDialogElement.prototype.close = vi.fn<(this: HTMLDialogElement) => void>(function close(this: HTMLDialogElement) {
    this.open = false
  })
})

describe('Chat', () => {
  it('beside the page closes with Escape and gives focus back to its button', () => {
    show(true)
    expect(HTMLDialogElement.prototype.show).toHaveBeenCalledOnce()
    expect(screen.getByLabelText('Message')).toHaveFocus()
    fireEvent.keyDown(screen.getByLabelText('Message'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open chat' })).toHaveFocus()
  })

  it('over the page closes with a tap beside it, not with one inside', () => {
    show(false)
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByLabelText('Message'))
    fireEvent.click(screen.getByRole('dialog'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows on its button that a reply came in while it was closed, until it is opened', () => {
    show(false)
    fireEvent.click(screen.getByText('A reply finishes'))
    fireEvent.click(screen.getByText('Close'))
    expect(screen.getByRole('button', { name: 'Open chat' })).toBeInTheDocument()
    fireEvent.click(screen.getByText('A reply finishes'))
    fireEvent.click(screen.getByRole('button', { name: 'Open chat, new reply' }))
    fireEvent.click(screen.getByText('Close'))
    expect(screen.getByRole('button', { name: 'Open chat' })).toBeInTheDocument()
  })
})

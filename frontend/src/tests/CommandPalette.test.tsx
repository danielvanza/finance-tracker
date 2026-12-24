import '@testing-library/jest-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import CommandPalette from '../components/shell/CommandPalette'
import { PLACES } from '../components/shell/keys'
import { api } from '../api'
import type { Transaction } from '../types'
import { SETUP_SECTIONS } from '../pages/setup/sections'

vi.mock('../api', () => ({
  api: {
    getTransactions: vi.fn(() => Promise.resolve([])),
    getPace: vi.fn(() => Promise.resolve({ to_review: 0 })),
  },
  ApiError: class extends Error {},
}))

function Where() {
  const { pathname, search, hash } = useLocation()
  return <p data-testid="where">{pathname + search + hash}</p>
}

function show() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <CommandPalette onClose={() => {}} onAdd={() => {}} />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return screen.getByRole('combobox')
}

describe('Find places', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists no places until something is typed', () => {
    show()
    expect(screen.queryByText('Places')).not.toBeInTheDocument()
    expect(screen.getByText('Go to')).toBeInTheDocument()
  })

  it.each([
    ['start day', 'Financial month start day', '/setup#month-start'],
    ['target split', 'Target split', '/setup#target-split'],
    ['export', 'Your data', '/setup#your-data'],
    ['report', 'Month report', '/report'],
    ['recurring', 'Fixed bills', '/?open=recurring'],
  ])('finds "%s" and opens it where it lives', (typed, label, to) => {
    const box = show()
    fireEvent.change(box, { target: { value: typed } })
    expect(screen.getByText('Places')).toBeInTheDocument()
    const hit = screen.getByRole('option', { name: new RegExp(label) })
    expect(hit).toHaveTextContent(/Plan|Overview/)
    fireEvent.click(hit)
    expect(screen.getByTestId('where')).toHaveTextContent(to)
  })

  it('still says so when nothing matches, now naming settings', async () => {
    fireEvent.change(show(), { target: { value: 'xyzzy' } })
    expect(await screen.findByText(/a setting/)).toBeInTheDocument()
  })

  it('only links to Setup sections that exist there', () => {
    const ids = new Set(SETUP_SECTIONS.map((s) => s.id))
    for (const place of PLACES.filter((p) => p.to.startsWith('/setup#'))) {
      expect(ids.has(place.to.split('#')[1])).toBe(true)
    }
  })
})

const bought = (id: number, description: string, cents: number) =>
  ({
    id,
    description,
    amount_cents: cents,
    date: '2026-11-04',
    source: 'ing',
    category_name: 'Food - Essential',
    splits: [],
  }) as unknown as Transaction

describe('Find payments, actions and help', () => {
  it('finds a payment by its amount and opens the Money page on that one', async () => {
    vi.mocked(api.getTransactions).mockResolvedValueOnce([bought(1, 'Jumbo', -1000), bought(7, 'Albert Heijn', -7061)])
    fireEvent.change(show(), { target: { value: '70,61' } })
    fireEvent.click(await screen.findByRole('option', { name: /Albert Heijn/ }))
    expect(screen.getByTestId('where')).toHaveTextContent('/transactions?q=Albert%20Heijn&tx=7')
  })

  it.each([
    ['dark', 'Switch to night'],
    ['upload', 'Import'],
    ['refund', 'Add payment'],
    ['payments', 'Money'],
  ])('finds "%s" as %s', (typed, label) => {
    fireEvent.change(show(), { target: { value: typed } })
    expect(screen.getByRole('option', { name: new RegExp(`^${label}`) })).toBeInTheDocument()
  })

  it('opens the chat with its own button', () => {
    const press = vi.fn()
    const button = document.createElement('button')
    button.className = 'chat-fab'
    button.addEventListener('click', press)
    document.body.append(button)
    fireEvent.change(show(), { target: { value: 'chat' } })
    fireEvent.click(screen.getByRole('option', { name: 'Open chat' }))
    expect(press).toHaveBeenCalledOnce()
    button.remove()
  })

  it('goes back to the results on Enter in the shortcuts, and goes nowhere', () => {
    const box = show()
    fireEvent.click(screen.getByRole('option', { name: /Keyboard shortcuts/ }))
    expect(screen.queryByRole('option')).not.toBeInTheDocument()
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(screen.getByRole('option', { name: /^Overview/ })).toBeInTheDocument()
    expect(screen.getByTestId('where').textContent).toBe('/')
  })

  it('leaves the shortcuts out on a touch screen', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(hover: none)' }))
    show()
    expect(screen.queryByRole('option', { name: /Keyboard shortcuts/ })).not.toBeInTheDocument()
    vi.unstubAllGlobals()
  })
})

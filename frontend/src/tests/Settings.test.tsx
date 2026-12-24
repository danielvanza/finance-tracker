import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Settings from '../pages/Settings'

const mockSettings = { financial_month_start_day: '24' }

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api')>()),
  api: {
    getSettings: vi.fn(() => Promise.resolve(mockSettings)),
    patchSetting: vi.fn(() => Promise.resolve({ key: 'financial_month_start_day', value: '15' })),
    getMonthStarts: vi.fn(() => Promise.resolve([])),
    getCategories: vi.fn(() => Promise.resolve([])),
    createCategory: vi.fn(() => Promise.resolve({})),
    deleteCategory: vi.fn(() => Promise.resolve({})),
    reorderCategories: vi.fn(() => Promise.resolve([])),
  },
}))

function renderWithClient(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Settings page', () => {
  it('renders the settings page with start day input', async () => {
    renderWithClient(<Settings />)
    expect(await screen.findByText('Financial month start day')).toBeTruthy()
    const input = await screen.findByRole('spinbutton')
    expect(input).toBeTruthy()
    expect((input as HTMLInputElement).value).toBe('24')
  })
})

describe('changing the start day', () => {
  it('asks before it moves every month, then saves the start day', async () => {
    const { api } = await import('../api')
    renderWithClient(<Settings />)
    const input = await screen.findByRole('spinbutton')
    fireEvent.change(input, { target: { value: '15' } })
    fireEvent.click(screen.getByText('Save'))
    expect(screen.getByRole('alert')).toHaveTextContent('Start every month on the 15th? All past months move with it.')
    expect(api.patchSetting).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Change it' }))
    await waitFor(() => {
      expect(api.patchSetting).toHaveBeenCalledWith('financial_month_start_day', '15')
    })
  })

  it('leaves the start day alone after Cancel', async () => {
    const { api } = await import('../api')
    renderWithClient(<Settings />)
    const input = await screen.findByRole('spinbutton')
    fireEvent.change(input, { target: { value: '15' } })
    fireEvent.click(screen.getByText('Save'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(input).toHaveValue(24)
    expect(api.patchSetting).not.toHaveBeenCalled()
  })

  it('does not save invalid values (0, 29)', async () => {
    const { api } = await import('../api')
    renderWithClient(<Settings />)
    const input = await screen.findByRole('spinbutton')
    fireEvent.change(input, { target: { value: '0' } })
    fireEvent.click(screen.getByText('Save'))
    expect(api.patchSetting).not.toHaveBeenCalled()
    expect(screen.getByText('Pick a day from 1 to 28.')).toBeInTheDocument()

    fireEvent.change(input, { target: { value: '29' } })
    fireEvent.click(screen.getByText('Save'))
    expect(api.patchSetting).not.toHaveBeenCalled()
  })
})

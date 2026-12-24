import { beforeEach, describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Trends from '../pages/Trends'
import { api } from '../api'
import { pace, summary, trendRow } from './trendsData'

vi.mock('../api', () => ({
  api: {
    getDashboard: vi.fn<typeof api.getDashboard>(),
    getPace: vi.fn<typeof api.getPace>(),
    getTrends: vi.fn<typeof api.getTrends>(),
  },
  ApiError: class extends Error {},
}))
vi.mock('../components/goals/GoalsSection', () => ({ default: () => null }))

const months = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']
const wire = (first: string) => {
  vi.mocked(api.getPace).mockImplementation((m) => Promise.resolve(pace({ month: m ?? '2026-11' })))
  vi.mocked(api.getDashboard).mockImplementation((m) => Promise.resolve(summary(m, [[1, 'Food', 20000]])))
  vi.mocked(api.getTrends).mockImplementation((_, end) =>
    Promise.resolve({
      months_requested: 6,
      start_month: months[0],
      end_month: end!,
      series: months.filter((m) => m <= end!).map((m) => trendRow(m, m >= first ? 20000 : 0, 0, 0, 0)),
    }),
  )
}
const Where = () => <output data-testid="where">{useLocation().search}</output>
const show = (path = '/trends') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Trends />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  )
const button = (name: string) => screen.getByRole('button', { name })

describe('Trends', () => {
  beforeEach(() => vi.clearAllMocks())

  it('keeps the month in the address, and leaves it out for this month', async () => {
    wire('2026-06')
    show('/trends?month=2026-09')
    await screen.findByRole('heading', { name: 'By category' })
    expect(screen.getByText('September', { exact: false, selector: '.ov-period' })).toBeInTheDocument()
    fireEvent.click(button('Next month'))
    expect(await screen.findByText('October', { exact: false, selector: '.ov-period' })).toBeInTheDocument()
    expect(screen.getByTestId('where')).toHaveTextContent('?month=2026-10')
    fireEvent.click(button('Next month'))
    expect(await screen.findByText('November', { exact: false, selector: '.ov-period' })).toBeInTheDocument()
    expect(screen.getByTestId('where')).toBeEmptyDOMElement()
    expect(button('Next month')).toBeDisabled()
  })

  it('stops at the first month with payments and says it is the first', async () => {
    wire('2026-09')
    show('/trends?month=2026-09')
    expect(
      await screen.findByText(
        'September is the first month with payments, so there is nothing before it to compare with.',
      ),
    ).toBeInTheDocument()
    expect(button('Previous month')).toBeDisabled()
  })

  it('keeps the arrows when a month fails to load, and tries again', async () => {
    wire('2026-06')
    show()
    await screen.findByRole('heading', { name: 'By category' })
    vi.mocked(api.getTrends).mockRejectedValueOnce(new Error('x'))
    fireEvent.click(button('Previous month'))
    const alert = await screen.findByRole('alert')
    expect(button('Next month')).toBeEnabled()
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'By category' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

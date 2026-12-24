import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Month from '../pages/Month'
import { api } from '../api'
import type { Pace } from '../types'

const okPace: Pace = {
  month: '2026-11',
  current_month: '2026-11',
  status: 'ok',
  start_date: '2026-10-24',
  end_date: '2026-11-23',
  today: '2026-11-09',
  days_total: 31,
  day_number: 17,
  days_left: 14,
  plan_cents: { needs: 240000, wants: 144000, savings: 96000 },
  actual_cents: { needs: 121000, wants: 90500, savings: 48000 },
  spendable_plan_cents: 384000,
  spendable_actual_cents: 211500,
  pace_delta_cents: 13300,
  daily: [
    { date: '2026-10-24', cumulative_cents: 90000 },
    { date: '2026-10-25', cumulative_cents: 211500 },
  ],
  data_through: '2026-11-08',
  last_import_by_bank: [
    { source: 'ing', last_date: '2026-11-08' },
    { source: 'manual', last_date: null },
  ],
  behind_months: ['2026-11'],
  to_review: 14,
  to_review_in_month: 0,
  free: null,
  money_in_cents: 586026,
  ordinary_day: null,
  newest_bank_date: null,
}

vi.mock('../api', () => ({
  api: {
    getPace: vi.fn(),
    getBudget: vi.fn(() => Promise.resolve([])),
    getCategories: vi.fn(() => Promise.resolve([])),
    getTransactions: vi.fn(() => Promise.resolve([])),
    getSettings: vi.fn(() => Promise.resolve({ target_split: '50/30/20' })),
  },
  BASE: '/api',
  apiFetch: vi.fn(() => Promise.resolve({ status: 'none', items: [] })),
  ApiError: class extends Error {},
}))

const show = (pace: Pace) => {
  vi.mocked(api.getPace).mockResolvedValue(pace)
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Month />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Month', () => {
  beforeEach(() => vi.clearAllMocks())

  it('leads with how the month stands against the plan, and lists what needs you', async () => {
    show(okPace)
    expect(await screen.findByRole('heading', { level: 1, name: '€1.725,00' })).toBeInTheDocument()
    expect(screen.getByText('Under the plan')).toBeInTheDocument()
    expect(screen.getByText('Spent €2.115 of €3.840 planned.')).toBeInTheDocument()
    expect(screen.getByText('14 payments to sort').closest('a')).toHaveAttribute('href', '/transactions?review=1')
    expect(screen.queryByRole('link', { name: 'Import a bank file' })).toBeNull()
  })

  it('keeps the month report one tap away', async () => {
    show(okPace)
    const report = await screen.findByRole('link', { name: 'Month report' })
    expect(report).toHaveAttribute('href', '/report?month=2026-11')
  })

  it('offers the month report with no review row and no bank files', async () => {
    show({
      ...okPace,
      status: 'empty',
      daily: [],
      data_through: null,
      pace_delta_cents: null,
      behind_months: [],
      to_review: 0,
      to_review_in_month: 0,
      free: null,
      money_in_cents: 0,
      ordinary_day: null,
      newest_bank_date: null,
    })
    expect(await screen.findByRole('link', { name: 'Month report' })).toBeInTheDocument()
    expect(screen.queryByText(/to review/)).toBeNull()
  })

  it('leaves the whole month to Trends', async () => {
    show(okPace)
    await screen.findByRole('link', { name: 'Month report' })
    expect(screen.queryByText('The whole month')).toBeNull()
  })

  it('says how far the files reach when they stop short of yesterday', async () => {
    show({ ...okPace, daily: okPace.daily.slice(0, 1), data_through: '2026-10-24' })
    expect(await screen.findByText('Bank data runs to 24 Oct.')).toBeInTheDocument()
  })

  it('does not guess after a gap: it names the gap and offers the import', async () => {
    show({
      ...okPace,
      status: 'gap',
      daily: [],
      data_through: null,
      pace_delta_cents: null,
      to_review: 0,
      to_review_in_month: 0,
      free: null,
      money_in_cents: 0,
      ordinary_day: null,
      newest_bank_date: '2026-08-12',
      last_import_by_bank: [
        { source: 'ing', last_date: '2026-08-12' },
        { source: 'manual', last_date: null },
      ],
      behind_months: ['2026-08', '2026-09', '2026-10', '2026-11'],
    })
    expect(await screen.findByRole('heading', { level: 1, name: "Can't tell yet" })).toBeInTheDocument()
    expect(screen.getByText(/stops on 12 Aug/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Import a bank file' })).toHaveAttribute('href', '/import')
    expect(screen.getByText('13 Aug to today')).toBeInTheDocument()
    expect(screen.queryByText(/ left$/)).toBeNull()
  })

  it('starts a new month without calling anything missing, and leads to how the last one ended', async () => {
    show({
      ...okPace,
      status: 'gap',
      day_number: 1,
      daily: [],
      data_through: null,
      pace_delta_cents: null,
      newest_bank_date: '2026-10-23',
      last_import_by_bank: [{ source: 'ing', last_date: '2026-10-23' }],
      behind_months: ['2026-11'],
    })
    expect(
      await screen.findByText('A new month started on 24 Oct. Import a bank file to see what is free to spend.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Missing')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'See how last month ended' }))
    await waitFor(() => expect(api.getPace).toHaveBeenLastCalledWith('2026-10'))
  })

  it('tells a first run it needs a bank file', async () => {
    show({
      ...okPace,
      status: 'empty',
      daily: [],
      data_through: null,
      pace_delta_cents: null,
      behind_months: [],
      to_review: 0,
      to_review_in_month: 0,
      free: null,
      money_in_cents: 0,
      ordinary_day: null,
      newest_bank_date: null,
      last_import_by_bank: okPace.last_import_by_bank.map((b) => ({ ...b, last_date: null })),
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'No bank files yet' })).toBeInTheDocument()
  })

  it('has nowhere to go past the current month', async () => {
    show(okPace)
    expect(await screen.findByRole('button', { name: 'Next month' })).toBeDisabled()
  })
})

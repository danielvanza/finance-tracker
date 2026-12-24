import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Movers from '../pages/trends/Movers'
import { trendFacts } from '../pages/trends/facts'
import { earlierMonths, findMovers, moversHeadline } from '../pages/trends/movers'
import { api } from '../api'
import { summary, trendRow } from './trendsData'

vi.mock('../api', () => ({ api: { getDashboard: vi.fn() }, ApiError: class extends Error {} }))

describe('trendFacts', () => {
  const aug = trendRow('2026-08', 247876, 79309, 30000, 420000)
  const sep = trendRow('2026-09', 260105, 75738, 30000, 420000)
  const oct = trendRow('2026-10', 247767, 65336, 30000, 420000)

  it('says what was kept and saved against the month before', () => {
    expect(trendFacts([aug, sep, oct])).toEqual([
      { label: 'Kept', text: 'After needs and wants, 25% of income was left in October, up from 20% in September.' },
      { label: 'Saved', text: '€300 went into savings, the same as in September.' },
    ])
  })

  it('says how savings moved when they did', () => {
    const facts = trendFacts([sep, trendRow('2026-10', 247767, 65336, 45000, 420000)])
    expect(facts[1].text).toBe('€450 went into savings, up from €300 in September.')
  })

  it('has nothing to say about kept without income, and skips savings that are zero in both months', () => {
    expect(trendFacts([trendRow('2026-09', 100000, 0, 0, 0), trendRow('2026-10', 100000, 0, 0, 0)])).toEqual([])
  })

  it('compares finished months only, and says nothing when none is finished', () => {
    expect(trendFacts([sep, oct, trendRow('2026-11', 1, 1, 1, 540000, false)])[0].text).toContain('in October')
    expect(trendFacts([trendRow('2026-11', 1, 1, 1, 540000, false)])).toEqual([])
  })

  it('states the figure without a comparison when it is the only finished month', () => {
    expect(trendFacts([oct])[0].text).toBe('After needs and wants, 25% of income was left in October.')
  })

  it('names an overspend instead of a negative share', () => {
    expect(trendFacts([trendRow('2026-10', 300000, 200000, 0, 400000)])[0].text).toBe(
      'Needs and wants came to €1.000 more than income in October.',
    )
  })
})

describe('movers', () => {
  const rows = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].map((m) => ({
    month: m,
    hasData: m >= '2026-08',
    finished: m < '2026-11',
  }))

  it('uses up to three finished months with spending before the picked one', () => {
    expect(earlierMonths(rows, '2026-10')).toEqual(['2026-08', '2026-09'])
    expect(earlierMonths(rows, '2026-08')).toEqual([])
  })

  it('says nothing for an unfinished month', () => {
    expect(earlierMonths(rows, '2026-11')).toEqual([])
  })
})

describe('findMovers', () => {
  it('ranks by euro change, ignoring small moves and what is small in both', () => {
    const earlier = [
      summary('2026-08', [
        [1, 'Food', 20000],
        [2, 'Fuel', 9000],
        [3, 'Tiny', 1000],
        [4, 'Steady', 30000],
        [5, 'Coffee', 1500],
      ]),
      summary('2026-09', [
        [1, 'Food', 24000],
        [2, 'Fuel', 9000],
        [3, 'Tiny', 1000],
        [4, 'Steady', 30000],
      ]),
    ]
    const current = summary('2026-10', [
      [1, 'Food', 11000],
      [2, 'Fuel', 15000],
      [3, 'Tiny', 9000],
      [4, 'Steady', 31000],
      [6, 'New roof', 80000],
    ])
    expect(findMovers(current, earlier).map((m) => [m.name, m.delta, m.pct])).toEqual([
      ['New roof', 80000, null],
      ['Food', -11000, 50],
      ['Tiny', 8000, 800],
      ['Fuel', 6000, 67],
    ])
  })

  it('names the biggest change first, then the biggest one the other way', () => {
    const mover = (name: string, delta: number) => ({ id: 1, name, now: 0, avg: 0, delta, pct: null })
    expect(moversHeadline([mover('Roof', 800), mover('Food', -500), mover('Fuel', 90)])).toBe(
      'Roof rose the most, and Food fell the most.',
    )
    expect(moversHeadline([mover('Food', -500), mover('Fuel', 90)])).toBe('Food fell the most, and Fuel rose the most.')
    expect(moversHeadline([mover('Food', -500)])).toBe('Food fell the most.')
  })
})

describe('Movers', () => {
  it('shows the section with sentences and euro changes', async () => {
    vi.mocked(api.getDashboard).mockImplementation((m) =>
      Promise.resolve(
        summary(m, [
          [1, 'Food', m === '2026-08' ? 20000 : 24000],
          [2, 'Fuel', 9000],
        ]),
      ),
    )
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <Movers
          month="2026-10"
          summary={summary('2026-10', [
            [1, 'Food', 11000],
            [2, 'Fuel', 15000],
            [3, 'Dentist', 9000],
          ])}
          rows={['2026-08', '2026-09', '2026-10'].map((m) => ({ month: m, hasData: true, finished: true }))}
        />
      </QueryClientProvider>,
      { wrapper: MemoryRouter },
    )
    expect(await screen.findByRole('heading', { name: 'What moved in October' })).toBeInTheDocument()
    expect(screen.getByText('Food fell the most, and Dentist rose the most.')).toBeInTheDocument()
    expect(screen.getByText('Against the average of August and September.')).toBeInTheDocument()
    expect(screen.getByText('−€110')).toBeInTheDocument()
    expect(screen.getByText('€110 against €220 on average')).toBeInTheDocument()
    expect(screen.getByText('50% below')).toBeInTheDocument()
    expect(screen.getByText('new in October')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Food/ })).toHaveAttribute('href', '/transactions?category=1&month=2026-10')
  })

  it('renders nothing when the picked month is unfinished', () => {
    const qc = new QueryClient()
    const { container } = render(
      <QueryClientProvider client={qc}>
        <Movers
          month="2026-11"
          summary={summary('2026-11', [])}
          rows={[{ month: '2026-11', hasData: true, finished: false }]}
        />
      </QueryClientProvider>,
      { wrapper: MemoryRouter },
    )
    expect(container).toBeEmptyDOMElement()
  })
})

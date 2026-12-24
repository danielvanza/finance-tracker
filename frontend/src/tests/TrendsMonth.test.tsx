import { describe, it, expect } from 'vitest'
import { render as renderPlain, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Categories from '../pages/trends/Categories'
import WholeMonth from '../pages/trends/WholeMonth'
import { isFinished, stopsOn, tooLittle } from '../components/reports/bankData'
import type { DashboardSummary } from '../types'
import { pace, summary } from './trendsData'

const render = (ui: React.ReactElement) => renderPlain(ui, { wrapper: MemoryRouter })

const month = (over: Partial<DashboardSummary> = {}): DashboardSummary => ({
  ...summary('2026-11', []),
  total_income_cents: 586026,
  total_expenses_cents: 342000,
  total_savings_cents: 40000,
  left_over_cents: 204026,
  income_breakdown: [
    { category_id: 1, category_name: 'Salary', amount_cents: 546026 },
    { category_id: 2, category_name: 'Retained Salary', amount_cents: 40000 },
  ],
  ...over,
})

describe('WholeMonth', () => {
  it('says what came in, what was spent and what was saved, with the four figures', () => {
    render(<WholeMonth summary={month()} pace={pace()} />)
    expect(screen.getByText(/^€5\.860 came in: €3\.020 spent and €400 saved\./u)).toBeInTheDocument()
    expect(screen.getByText(/Spending took 52% of what came in\./u)).toBeInTheDocument()
    expect(screen.getByLabelText('€5.860,26')).toBeInTheDocument()
    expect(screen.getByLabelText('€3.020,00')).toBeInTheDocument()
    expect(screen.getByLabelText('€2.040,26')).toBeInTheDocument()
    expect(screen.getByText(/Retained Salary/u)).toBeInTheDocument()
  })
})

describe('WholeMonth of a month that is not finished', () => {
  const running = { month: '2026-11', data_through: '2026-11-08' }

  it('says so far while the month runs, and short when more went out than came in', () => {
    render(<WholeMonth summary={month({ left_over_cents: -5000 })} pace={pace(running)} />)
    expect(screen.getByText(/^So far €5\.860 came in/u)).toBeInTheDocument()
    expect(screen.getByText('Short')).toBeInTheDocument()
  })

  it('names the last day the files hold, and draws no conclusion when that is long ago', () => {
    render(<WholeMonth summary={month()} pace={pace({ ...running, data_through: '2026-10-25' })} />)
    expect(screen.getByText(/^Up to 25 Oct €5\.860 came in/u)).toBeInTheDocument()
    expect(screen.queryByText(/Spending took/u)).toBeNull()
  })

  it('says what came out of savings', () => {
    render(<WholeMonth summary={month({ total_savings_cents: -25000 })} pace={pace()} />)
    expect(screen.getByText(/€250 taken from savings\./u)).toBeInTheDocument()
    expect(screen.getByText('From savings')).toBeInTheDocument()
  })

  it("can't tell without bank files, and asks for one", () => {
    render(<WholeMonth summary={month()} pace={pace({ ...running, status: 'gap' })} />)
    expect(screen.getByText(/^Can't tell yet\./u)).toBeInTheDocument()
    expect(screen.queryByText('Left over')).toBeNull()
    expect(screen.getByRole('link', { name: 'Import a bank file' })).toHaveAttribute('href', '/import')
  })
})

describe('bankData', () => {
  it('calls a month finished when it is over and the files reach its end', () => {
    expect(isFinished(pace())).toBe(true)
    expect(isFinished(pace({ behind_months: ['2026-10', '2026-11'] }))).toBe(false)
    expect(isFinished(pace({ month: '2026-11' }))).toBe(false)
  })

  it('names the last day only when the files stop before yesterday', () => {
    expect(stopsOn(pace({ month: '2026-11', data_through: '2026-11-08' }))).toBeNull()
    expect(stopsOn(pace({ month: '2026-11', data_through: '2026-11-07' }))).toBe('2026-11-07')
    expect(stopsOn(pace({ data_through: '2026-10-25' }))).toBeNull()
  })

  it('knows when the files say too little', () => {
    expect(tooLittle(pace({ month: '2026-11', data_through: '2026-11-07' }))).toBe(false)
    expect(tooLittle(pace({ month: '2026-11', data_through: '2026-10-25' }))).toBe(true)
    expect(tooLittle(pace({ month: '2026-11', status: 'gap' }))).toBe(true)
  })
})

describe('Categories', () => {
  const spending = summary('2026-10', [
    [1, 'Mortgage', 60000],
    [2, 'Food', 39000],
    [3, 'Stamps', 1000],
    [4, 'Holiday pot', -25000],
  ])

  it('shares what went out, names what came back, and opens the payments of the month', () => {
    render(<Categories summary={spending} pace={pace()} />)
    expect(screen.getByText('Mortgage took the most: 60% of what went out.')).toBeInTheDocument()
    expect(screen.getByText('Share of spending and savings · 3 categories')).toBeInTheDocument()
    expect(screen.getByText('Other', { selector: '.trend-cat-name' }).closest('li')).toHaveTextContent('1%')
    expect(screen.getByText('€250 came back in Holiday pot and is not in these shares.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Food' })).toHaveAttribute('href', '/transactions?category=2&month=2026-10')
    expect(screen.queryByRole('link', { name: 'Other' })).toBeNull()
  })

  it('opens this month as this month', () => {
    render(<Categories summary={spending} pace={pace({ month: '2026-11' })} />)
    expect(screen.getByRole('link', { name: 'Food' })).toHaveAttribute('href', '/transactions?category=2&month=1')
  })

  it("can't tell in a month without bank files", () => {
    const { unmount } = render(<Categories summary={summary('2026-11', [])} pace={pace({ status: 'gap' })} />)
    expect(screen.getByText("Can't tell yet.")).toBeInTheDocument()
    unmount()
    render(<Categories summary={summary('2026-10', [])} pace={pace()} />)
    expect(screen.getByText('No spending recorded for this month.')).toBeInTheDocument()
  })
})

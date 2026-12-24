import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import PaceLine from '../pages/month/PaceLine'
import type { Pace } from '../types'

const daily = (days: number, perDay: number) =>
  Array.from({ length: days }, (_, i) => ({
    date: `2026-11-${String(i + 1).padStart(2, '0')}`,
    cumulative_cents: perDay * (i + 1),
  }))

const pace = (over: Partial<Pace>): Pace =>
  ({
    month: '2026-11',
    current_month: '2026-11',
    status: 'ok',
    start_date: '2026-11-01',
    end_date: '2026-11-30',
    today: '2026-11-20',
    days_total: 30,
    day_number: 20,
    days_left: 10,
    plan_cents: { needs: 200000, wants: 100000, savings: 0 },
    actual_cents: { needs: 0, wants: 0, savings: 0 },
    spendable_plan_cents: 300000,
    spendable_actual_cents: 0,
    pace_delta_cents: null,
    daily: [],
    data_through: null,
    last_import_by_bank: [],
    behind_months: [],
    to_review: 0,
    to_review_in_month: 0,
    free: null,
    money_in_cents: 0,
    ordinary_day: null,
    newest_bank_date: null,
    ...over,
  }) as Pace

describe('PaceLine', () => {
  it('says the verdict for the last day the files show when they stop before today', () => {
    render(<PaceLine pace={pace({ daily: daily(10, 12000), data_through: '2026-11-10' })} />)
    expect(screen.getByText('€200 over pace by 10 Nov')).toBeInTheDocument()
    expect(document.querySelector('.pace')!.classList.contains('is-over')).toBe(true)
    expect(screen.getByText('today')).toBeInTheDocument()
  })

  it("uses the app's own delta when the files reach today", () => {
    render(<PaceLine pace={pace({ daily: daily(19, 9000), data_through: '2026-11-19', pace_delta_cents: -21000 })} />)
    expect(screen.getByText('€210 under pace')).toBeInTheDocument()
    expect(document.querySelector('.pace')!.classList.contains('is-over')).toBe(false)
  })

  it('reads day by day with the arrow keys', () => {
    render(<PaceLine pace={pace({ daily: daily(10, 12000), data_through: '2026-11-10' })} />)
    const plot = screen.getByRole('group')
    fireEvent.keyDown(plot, { key: 'Home' })
    expect(plot.querySelector('[aria-live]')!.textContent).toBe('1 Nov: spent €120, plan by then €100')
  })

  it('draws and reads the plan day by day, with bills on their own day', () => {
    const planDaily = [
      ...Array.from({ length: 3 }, (_, i) => 1000 * (i + 1)),
      ...Array.from({ length: 27 }, (_, i) => 203000 + 1000 * i),
    ]
    render(<PaceLine pace={pace({ daily: daily(10, 12000), data_through: '2026-11-10', plan_daily: planDaily })} />)
    const plot = screen.getByRole('group')
    expect(document.querySelector('.pace-plan')!.getAttribute('points')!.split(' ')).toHaveLength(30)
    expect(screen.getByText('€890 under pace by 10 Nov')).toBeInTheDocument()
    fireEvent.keyDown(plot, { key: 'Home' })
    expect(plot.querySelector('[aria-live]')!.textContent).toBe('1 Nov: spent €120, plan by then €10')
  })
})

describe('PaceLine reading on a phone', () => {
  it('keeps the verdict on screen early in the month and off the figures when spending is high', () => {
    const { unmount } = render(<PaceLine pace={pace({ daily: daily(3, 1000), data_through: '2026-11-03' })} />)
    expect(document.querySelector('.pace-pill')).toHaveClass('is-start')
    unmount()
    render(<PaceLine pace={pace({ daily: daily(10, 40000), data_through: '2026-11-10' })} />)
    expect(document.querySelector('.pace-pill')).toHaveClass('is-below')
  })

  it('keeps a tapped reading after the finger lifts, until a tap elsewhere', () => {
    render(<PaceLine pace={pace({ daily: daily(10, 12000), data_through: '2026-11-10' })} />)
    const plot = screen.getByRole('group')
    plot.getBoundingClientRect = () => ({ left: 0, width: 290 }) as DOMRect
    fireEvent.pointerDown(plot, { clientX: 0, pointerType: 'touch' })
    fireEvent.pointerLeave(plot, { pointerType: 'touch' })
    expect(document.querySelector('.pace-tip')).toHaveTextContent('1 Nov')
    fireEvent.pointerDown(document.body)
    expect(document.querySelector('.pace-tip')).toBeNull()
  })
})

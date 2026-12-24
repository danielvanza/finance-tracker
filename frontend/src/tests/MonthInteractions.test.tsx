import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Month from '../pages/Month'
import Categories from '../pages/month/Categories'
import NoticeProvider from '../components/notice/NoticeProvider'
import { api, ApiError } from '../api'
import type { AnsweredTransaction, BudgetRow, FreeToSpend, Pace, SavedPlan, Transaction } from '../types'

const spentPerDay = [
  99.35, 0, 1868.14, 92.5, 212.64, 14.69, 32.37, 40.64, 1217.99, 31.3, 109.67, 82.75, 0, 67.63, 57.86, 35.68,
]
let sum = 0
const daily = spentPerDay.map((a, i) => ({ date: `2026-10-${24 + i}`, cumulative_cents: (sum += Math.round(a * 100)) }))

const pace = (over: Partial<Pace> = {}): Pace => ({
  month: '2026-11',
  current_month: '2026-11',
  status: 'ok',
  start_date: '2026-10-24',
  end_date: '2026-11-23',
  today: '2026-11-09',
  days_total: 31,
  day_number: 17,
  days_left: 14,
  plan_cents: { needs: 325000, wants: 210000, savings: 40000 },
  actual_cents: { needs: 237800, wants: 158500, savings: 30000 },
  spendable_plan_cents: 535000,
  spendable_actual_cents: daily.at(-1)?.cumulative_cents ?? 0,
  pace_delta_cents: 120200,
  daily,
  data_through: '2026-11-08',
  last_import_by_bank: [{ source: 'ing', last_date: '2026-11-08' }],
  behind_months: [],
  to_review: 0,
  to_review_in_month: 0,
  free: null,
  money_in_cents: 0,
  ordinary_day: null,
  newest_bank_date: null,
  ...over,
})

vi.mock('../api', () => ({
  api: {
    getPace: vi.fn(),
    getBudget: vi.fn(() => Promise.resolve([])),
    getCategories: vi.fn(() => Promise.resolve([])),
    getTransactions: vi.fn(() => Promise.resolve([])),
    getSettings: vi.fn(() => Promise.resolve({ target_split: '50/30/20' })),
    patchBudget: vi.fn(),
    patchTransaction: vi.fn(),
    restoreTransactions: vi.fn(() => Promise.resolve({ restored: 1 })),
    ignoreBill: vi.fn(() => Promise.resolve({})),
    countBillAgain: vi.fn(() => Promise.resolve({})),
  },
  BASE: '/api',
  apiFetch: vi.fn(() => Promise.resolve({ status: 'none', items: [] })),
  ApiError: class extends Error {
    status: number
    detail: string | null
    constructor(status: number, message: string, detail: string | null) {
      super(message)
      this.status = status
      this.detail = detail
    }
  },
}))

const wrap = (
  ui: React.ReactElement,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  at = '/',
) => (
  <QueryClientProvider client={client}>
    <MemoryRouter initialEntries={[at]}>
      <NoticeProvider>{ui}</NoticeProvider>
    </MemoryRouter>
  </QueryClientProvider>
)

const free = (over: Partial<FreeToSpend> = {}): FreeToSpend => ({
  free_cents: 303800,
  per_day_cents: 20253,
  plan_free_cents: 168800,
  left_in_plan_cents: 168800,
  bills_cents: 0,
  bills: [],
  set_aside_cents: 0,
  set_asides: [],
  money_in_cents: 550000,
  income_expected_cents: 0,
  income_expected: [],
  spent_cents: 246200,
  saved_cents: 0,
  taken_from_savings_cents: 0,
  to_save_cents: 40000,
  still_to_come_cents: 40000,
  avg_day_cents: 4700,
  avg_day_days: 21,
  avg_day_spent_cents: 98800,
  days_ahead: 9,
  month_end_cents: 221000,
  ...over,
})

describe('Month top block: money left to spend', () => {
  beforeEach(() => vi.clearAllMocks())

  it('leads with what is free until payday, a day at a time', async () => {
    vi.mocked(api.getPace).mockResolvedValue(pace({ free: free() }))
    render(wrap(<Month />))
    expect(await screen.findByRole('heading', { level: 1, name: '€3.038,00' })).toBeInTheDocument()
    expect(screen.getByText('Free to spend', { selector: '.ov-label' })).toBeInTheDocument()
    expect(screen.getByText('About €203 a day')).toBeInTheDocument()
    expect(screen.getByText('15 days to payday, today included.')).toBeInTheDocument()
  })

  it('shows what the headline is made of in a small strip: in, spent, saved, to pay', async () => {
    const bills = [
      { key: 'ziggo', name: 'Ziggo', amount_cents: 6200, next_date: '2026-11-20', category_name: 'Utilities' },
    ]
    vi.mocked(api.getPace).mockResolvedValue(
      pace({ free: free({ bills, bills_cents: 6200, set_aside_cents: 4500, saved_cents: 8000 }) }),
    )
    render(wrap(<Month />))
    const strip = await screen.findByLabelText('What it is made of')
    expect(strip.textContent).toBe('In€5.500Spent€2.462Saved€80To pay€107')
  })

  it('ends the first fold sum on the headline and the second on the plan', async () => {
    vi.mocked(api.getPace).mockResolvedValue(pace({ free: free() }))
    render(wrap(<Month />))
    const fold = (await screen.findByText('How this is worked out')).closest('details')!
    const sums = [...fold.querySelectorAll('.sum')].map((s) => s.textContent)
    expect(sums[0]).toBe('Free to spend€3.038')
    expect(sums[1]).toBe('Free in the plan€1.688')
  })

  it('lists the bills and set-asides still to pay before payday, soonest first', async () => {
    const bills = [
      { key: 'ziggo', name: 'Ziggo', amount_cents: 6200, next_date: '2026-11-20', category_name: 'Utilities' },
      {
        key: 'zilveren kruis',
        name: 'Zilveren Kruis',
        amount_cents: 26800,
        next_date: '2026-11-12',
        category_name: 'Insurance',
      },
    ]
    vi.mocked(api.getPace).mockResolvedValue(
      pace({
        free: free({
          bills,
          bills_cents: 33000,
          set_aside_cents: 4500,
          set_asides: [{ id: 1, name: 'Car insurance', monthly_cents: 4500 }],
        }),
      }),
    )
    render(wrap(<Month />))
    const card = (await screen.findByRole('heading', { name: /To pay or set aside before payday/ })).closest('section')!
    expect(within(card).getByRole('heading').textContent).toContain('€375')
    const names = within(card)
      .getAllByRole('listitem')
      .map((li) => li.textContent)
    expect(names[0]).toContain('Zilveren Kruis')
    expect(names[1]).toContain('Ziggo')
    expect(names[2]).toContain('Car insurance')
  })

  it('keeps every part of the working in one fold, with the bills and the Not a fixed bill buttons', async () => {
    const bills = [
      {
        key: 'zilveren kruis',
        name: 'Zilveren Kruis',
        amount_cents: 26800,
        next_date: '2026-11-20',
        category_name: 'Insurance',
      },
    ]
    vi.mocked(api.getPace).mockResolvedValue(
      pace({
        free: free({
          bills,
          bills_cents: 26800,
          set_aside_cents: 4500,
          set_asides: [{ id: 1, name: 'Car insurance', monthly_cents: 4500 }],
          income_expected_cents: 210000,
          income_expected: [{ key: 'salary', name: 'Salary', amount_cents: 210000, next_date: '2026-11-12' }],
        }),
      }),
    )
    render(wrap(<Month />))
    const fold = (await screen.findByText('How this is worked out')).closest('details')!
    for (const text of [
      'Money in so far',
      'Still expected in',
      'Spent so far',
      'Fixed bills still to come',
      'Set aside this month',
      'Saved so far',
      'Planned to spend this month',
    ]) {
      expect(within(fold).getAllByText(text).length).toBeGreaterThan(0)
    }
    expect(within(fold).getByText(/Salary, 12 Nov/)).toBeInTheDocument()
    expect(within(fold).getByRole('button', { name: 'Zilveren Kruis is not a fixed bill' })).toBeInTheDocument()
    expect(within(fold).getByText('Car insurance')).toBeInTheDocument()
    expect(fold.textContent).toContain('€988 over 21 ordinary days = €47')
    expect(fold.textContent).toContain('over 15 days, today included = €203 a day')
    expect(fold.textContent).toContain('The plan still wants €400 saved this month')
    expect(fold.textContent).toContain('The money leaves €1.350 more than the plan')
  })

  it('shows money taken from savings as its own line in the working', async () => {
    vi.mocked(api.getPace).mockResolvedValue(
      pace({ free: free({ saved_cents: -16000, taken_from_savings_cents: 46000 }) }),
    )
    render(wrap(<Month />))
    const fold = (await screen.findByText('How this is worked out')).closest('details')!
    expect(fold.textContent).toContain('Saved so far- €300')
    expect(fold.textContent).toContain('Taken from savings+ €460')
  })

  it('early in the month the working says when the average day shows', async () => {
    vi.mocked(api.getPace).mockResolvedValue(
      pace({
        day_number: 3,
        days_left: 28,
        free: free({ avg_day_cents: null, avg_day_days: null, avg_day_spent_cents: null, month_end_cents: null }),
      }),
    )
    render(wrap(<Month />))
    const fold = (await screen.findByText('How this is worked out')).closest('details')!
    expect(fold.textContent).toContain('Shows once five days of the month are over')
    expect(screen.getByRole('heading', { level: 1, name: '€3.038,00' })).toBeInTheDocument()
  })

  it('says it is short when more goes out than comes in', async () => {
    vi.mocked(api.getPace).mockResolvedValue(
      pace({
        free: free({ free_cents: -24000, per_day_cents: null, month_end_cents: -54000 }),
      }),
    )
    render(wrap(<Month />))
    expect(await screen.findByText('Short this month')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: '€240,00' })).toBeInTheDocument()
    expect(screen.getByText('More goes out than comes in')).toBeInTheDocument()
    expect(screen.getByText('15 days to payday, today included.')).toBeInTheDocument()
  })

  it('shows a finished month against its plan, with no working to show', async () => {
    vi.mocked(api.getPace).mockResolvedValue(
      pace({
        day_number: null,
        days_left: null,
        money_in_cents: 700000,
        ordinary_day: { avg_cents: 7800, days: 25, spent_cents: 195000 },
        actual_cents: { needs: 300000, wants: 78000, savings: 190000 },
        spendable_actual_cents: 378000,
        spendable_plan_cents: 415000,
      }),
    )
    render(wrap(<Month />))
    expect(await screen.findByRole('heading', { level: 1, name: '€370,00' })).toBeInTheDocument()
    expect(screen.getByText('Under the plan')).toBeInTheDocument()
    expect(screen.getByText('Spent €3.780 of €4.150 planned.')).toBeInTheDocument()
    expect(screen.queryByText('How this is worked out')).toBeNull()
  })
})

describe('Month while another month loads', () => {
  beforeEach(() => vi.clearAllMocks())

  it('keeps the bar, buttons and the month on screen, dimmed, until the next arrives', async () => {
    const user = userEvent.setup()
    let release: (p: Pace) => void = () => {}
    vi.mocked(api.getPace).mockImplementation((month) =>
      month
        ? new Promise<Pace>((resolve) => {
            release = resolve
          })
        : Promise.resolve(pace()),
    )
    const { container } = render(wrap(<Month />))
    const heading = await screen.findByRole('heading', { level: 1 })
    const before = heading.querySelector('.amount')!.getAttribute('aria-label')

    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 }).querySelector('.amount')!.getAttribute('aria-label')).toBe(before)
    const body = container.querySelector('.ov')!
    expect(body).toHaveClass('is-loading')
    expect(body).toHaveAttribute('aria-busy', 'true')

    release(
      pace({
        month: '2026-10',
        day_number: null,
        days_left: null,
        start_date: '2026-09-24',
        end_date: '2026-10-23',
        spendable_actual_cents: 313100,
      }),
    )
    await waitFor(() => expect(container.querySelector('.ov')).not.toHaveClass('is-loading'))
    expect(screen.getByRole('button', { name: 'Next month' })).toBeEnabled()
  })

  it('goes back from the month being asked for when tapped again', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getPace).mockImplementation((month) =>
      month ? new Promise<Pace>(() => {}) : Promise.resolve(pace()),
    )
    render(wrap(<Month />))
    await screen.findByRole('heading', { level: 1 })
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(api.getPace).toHaveBeenLastCalledWith('2026-09')
  })
})

describe('Month links to the payments behind its figures', () => {
  beforeEach(() => vi.clearAllMocks())

  it('puts payments to sort and categories over plan under Needs you, and says All sorted without any', async () => {
    vi.mocked(api.getPace).mockResolvedValue(pace({ free: free(), to_review: 6 }))
    vi.mocked(api.getBudget).mockResolvedValueOnce([
      {
        id: 1,
        category_id: 3,
        category_name: 'Utilities',
        category_type: 'needs',
        month: '2026-11',
        planned_amount_cents: 20000,
        actual_amount_cents: 23900,
      },
    ])
    const { unmount } = render(wrap(<Month />))
    expect((await screen.findByText('6 payments to sort')).closest('a')).toHaveAttribute(
      'href',
      '/transactions?review=1',
    )
    expect((await screen.findByText('Utilities is €39 over')).closest('a')).toHaveAttribute(
      'href',
      '/transactions?category=3&month=1',
    )
    unmount()
    vi.mocked(api.getPace).mockResolvedValue(pace({ free: free(), to_review: 0 }))
    render(wrap(<Month />))
    expect(await screen.findByText('All sorted')).toBeInTheDocument()
    expect(screen.queryByText(/payments? to sort/)).toBeNull()
  })
})

describe('Needs you keeps small overruns quiet', () => {
  beforeEach(() => vi.clearAllMocks())

  it('gives a big overrun its own red row and folds the small ones into one line', async () => {
    vi.mocked(api.getPace).mockResolvedValue(pace({ free: free() }))
    vi.mocked(api.getBudget).mockResolvedValueOnce([
      {
        id: 1,
        category_id: 1,
        category_name: 'Clothing',
        category_type: 'wants',
        month: '2026-11',
        planned_amount_cents: 10000,
        actual_amount_cents: 20800,
      },
      {
        id: 2,
        category_id: 2,
        category_name: 'Takeaway',
        category_type: 'wants',
        month: '2026-11',
        planned_amount_cents: 20000,
        actual_amount_cents: 20600,
      },
      {
        id: 3,
        category_id: 3,
        category_name: 'Cinema',
        category_type: 'wants',
        month: '2026-11',
        planned_amount_cents: 10000,
        actual_amount_cents: 10300,
      },
    ])
    render(wrap(<Month />))
    expect(
      (await screen.findByText('Clothing is €108 over')).closest('.ov-row')!.querySelector('.is-over'),
    ).not.toBeNull()
    const little = screen.getByText('2 categories a little over').closest('.ov-row')!
    expect(little.querySelector('.is-watch')).not.toBeNull()
    expect(little.textContent).toContain('Takeaway €6 · Cinema €3')
  })
})

describe('Categories', () => {
  const row = (
    id: number,
    name: string,
    actual: number,
    planned: number,
    type: BudgetRow['category_type'] = 'needs',
  ): BudgetRow => ({
    id,
    category_id: id,
    category_name: name,
    category_type: type,
    month: '2026-11',
    planned_amount_cents: planned,
    actual_amount_cents: actual,
  })
  const base = [
    row(1, 'Taxes', 185000, 200000),
    row(2, 'Food', 22500, 35000),
    row(3, 'Utilities', 9300, 20000),
    row(4, 'Transportation', 6800, 20000),
    row(5, 'Insurance', 13400, 40000),
  ]
  const props = {
    month: '2026-11',
    isCurrent: true,
    categories: [],
    todayPct: 50,
    payments: null,
    elapsed: null,
    byNow: undefined,
    known: true,
  }

  it('keeps the open row where it is when its plan changes, and sorts when it closes', async () => {
    const user = userEvent.setup()
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const { rerender } = render(wrap(<Categories rows={base} {...props} />, client))
    await user.click(screen.getByRole('button', { name: /Transportation/ }))
    const order = () =>
      screen
        .getAllByRole('button')
        .filter((b) => b.classList.contains('cat-row'))
        .map((b) => b.querySelector('.cat-name')?.textContent)
    const opening = order()
    expect(opening).toEqual(['Taxes', 'Food', 'Utilities', 'Transportation', 'Insurance'])

    const changed = base.map((r) => (r.category_id === 4 ? { ...r, planned_amount_cents: 6000 } : r))
    rerender(wrap(<Categories rows={changed} {...props} />, client))
    expect(order()).toEqual(opening)

    await user.click(screen.getByRole('button', { name: /Transportation/ }))
    expect(order()[0]).toBe('Transportation')
  })

  it('says paid for a bill settled in a payment or two, and how far ahead a busy row is heading', () => {
    const rows = [
      row(10, 'Allowance', 120000, 120000, 'wants'),
      row(11, 'Home & DIY', 7900, 10000, 'wants'),
      row(12, 'Fun', 4400, 10000, 'wants'),
    ]
    render(wrap(<Categories rows={rows} {...props} payments={{ 10: 2, 11: 3, 12: 3 }} elapsed={16 / 31} />))
    const allowance = screen.getByRole('button', { name: /Allowance/ })
    expect(within(allowance).getByText(/of €1\.200 · paid/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Home & DIY/ })).toHaveTextContent('On course for about €150, €50 over')
    expect(screen.getByRole('button', { name: /Fun/ })).not.toHaveTextContent(/On course|paid/)
  })

  it('shows only the plans when the month is not known, and calls nothing untouched', () => {
    const rows = [row(10, 'Allowance', 0, 120000, 'wants'), row(11, 'Fun', 0, 10000, 'wants')]
    render(wrap(<Categories rows={rows} {...props} known={false} todayPct={null} />))
    expect(screen.getByText('2 categories')).toBeInTheDocument()
    expect(screen.queryByText(/untouched/)).toBeNull()
    expect(screen.getByRole('button', { name: /Allowance/, hidden: true })).toHaveTextContent('Allowance€1.200 planned')
  })

  it('compares a row with what its plan had room for by now, so an early bill is not ahead', () => {
    const rows = [row(10, 'Utilities', 16000, 20000), row(11, 'Food', 16000, 20000)]
    render(
      wrap(
        <Categories
          rows={rows}
          {...props}
          payments={{ 10: 3, 11: 3 }}
          elapsed={0.5}
          byNow={{ 10: 17000, 11: 10000 }}
        />,
      ),
    )
    expect(screen.getByRole('button', { name: /Utilities/ })).not.toHaveTextContent('On course')
    expect(screen.getByRole('button', { name: /Food/ })).toHaveTextContent('On course for about €320, €120 over')
  })

  it('ends an opened category with a link to all its payments, only when it has some', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getTransactions).mockImplementation((p) =>
      Promise.resolve(
        p?.category_id === '2'
          ? [
              {
                id: 9,
                date: '2026-11-03',
                amount_cents: -2500,
                description: 'Albert Heijn',
                source: 'ing',
                category_id: 2,
                category_name: 'Food',
                confirmed: true,
                categorised_by: 'rule',
                ai_confidence: null,
                is_refund: false,
                set_aside_id: null,
                set_aside_name: null,
                splits: [],
              },
            ]
          : [],
      ),
    )
    const { rerender } = render(wrap(<Categories rows={base} {...props} />))
    await user.click(screen.getByRole('button', { name: /Taxes/ }))
    await screen.findByText('No sorted payments in this month.')
    expect(screen.queryByRole('link', { name: 'All payments' })).toBeNull()
    await user.click(screen.getByRole('button', { name: /Taxes/ }))
    await user.click(screen.getByRole('button', { name: /Food/ }))
    expect(await screen.findByRole('link', { name: 'All payments' })).toHaveAttribute(
      'href',
      '/transactions?category=2&month=1',
    )
    rerender(wrap(<Categories rows={base} {...props} isCurrent={false} />))
    expect(await screen.findByRole('link', { name: 'All payments' })).toHaveAttribute(
      'href',
      '/transactions?category=2&month=2026-11',
    )
  })

  const openUtilities = async () => {
    const user = userEvent.setup()
    render(wrap(<Categories rows={base} {...props} categories={shops} />))
    await user.click(screen.getByRole('button', { name: /Utilities/ }))
    return { user, field: await screen.findByLabelText('Planned') }
  }
  const shops = [
    { id: 3, name: 'Utilities', type: 'needs' as const, sort_order: 1 },
    { id: 7, name: 'Clothing', type: 'wants' as const, sort_order: 2 },
  ]
  const saved = (months_changed: number) => ({ months_changed }) as SavedPlan

  it('says which months a new plan went to, and Undo puts the old amount back', async () => {
    vi.mocked(api.getTransactions).mockResolvedValue([])
    vi.mocked(api.patchBudget).mockResolvedValue(saved(3))
    const { user, field } = await openUtilities()
    await user.clear(field)
    await user.type(field, '1.250,00{Enter}')
    expect(api.patchBudget).toHaveBeenLastCalledWith(3, 125000)
    expect(await screen.findByText('Plan for Utilities saved, also for the 2 months after it.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('Undone.')).toBeInTheDocument()
    expect(api.patchBudget).toHaveBeenLastCalledWith(3, 20000)
    expect(field).toHaveValue('200')
  })

  it('says under the field why a plan was not saved, and tries again', async () => {
    vi.mocked(api.getTransactions).mockResolvedValue([])
    vi.mocked(api.patchBudget)
      .mockReset()
      .mockRejectedValueOnce(new ApiError(500, '', null))
      .mockResolvedValue(saved(1))
    const { user, field } = await openUtilities()
    await user.clear(field)
    await user.type(field, 'abc{Enter}')
    expect(field).toBeInvalid()
    expect(field).toHaveAccessibleDescription('Type the amount like 12,50 or 1.250,00.')
    expect(api.patchBudget).not.toHaveBeenCalled()
    await user.clear(field)
    await user.type(field, '250{Enter}')
    await waitFor(() => expect(field).toHaveAccessibleDescription(/^Not saved\..*The plan is still €200,00\.$/))
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Plan for Utilities saved.')).toBeInTheDocument()
    expect(field).toBeValid()
  })

  const payment: Transaction = {
    id: 9,
    date: '2026-11-03',
    amount_cents: -2500,
    description: 'Ziggo Services BV',
    source: 'ing',
    category_id: 3,
    category_name: 'Utilities',
    confirmed: true,
    categorised_by: 'rule',
    ai_confidence: null,
    is_refund: false,
    set_aside_id: null,
    set_aside_name: null,
    splits: [],
  }

  it('says where a moved payment went, and Undo puts it back as it was', async () => {
    const moved = { ...payment, category_id: 7, categorised_by: 'manual' as const }
    vi.mocked(api.getTransactions).mockImplementation((p) => Promise.resolve([p ? payment : moved]))
    vi.mocked(api.patchTransaction).mockResolvedValue({ ...moved, settled_ids: [] } as unknown as AnsweredTransaction)
    const { user } = await openUtilities()
    await user.click(await screen.findByRole('button', { name: /Utilities.*Needs/ }))
    await user.click(await screen.findByRole('option', { name: 'Clothing' }))
    expect(await screen.findByText('Ziggo Services BV moved to Clothing.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('Undone.')).toBeInTheDocument()
    expect(api.restoreTransactions).toHaveBeenCalledWith([
      { id: 9, category_id: 3, confirmed: true, categorised_by: 'rule', is_refund: false, splits: [] },
    ])
  })

  it('says so when the payments of a category did not load, and offers no move for a split one', async () => {
    vi.mocked(api.getTransactions)
      .mockReset()
      .mockRejectedValueOnce(new ApiError(500, '', null))
    vi.mocked(api.getTransactions).mockResolvedValue([
      {
        ...payment,
        category_id: null,
        splits: [{ id: 1, category_id: 3, category_name: 'Utilities', amount_cents: -2500, is_refund: false }],
      },
    ])
    const { user } = await openUtilities()
    expect(await screen.findByText("These payments didn't load.")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Split payment')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Select category/ })).toBeNull()
  })
})

describe('Month when something is missing or old', () => {
  beforeEach(() => vi.clearAllMocks())
  const failed = () => Promise.reject(new ApiError(500, '', null))
  const overBudget: BudgetRow = {
    id: 1,
    category_id: 3,
    category_name: 'Utilities',
    category_type: 'needs',
    month: '2026-10',
    planned_amount_cents: 20000,
    actual_amount_cents: 20300,
  }

  it('does not say All sorted while the plan is loading or did not load', async () => {
    vi.mocked(api.getPace).mockResolvedValue(pace({ free: free() }))
    let fail: (e: Error) => void = () => {}
    vi.mocked(api.getBudget).mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject
      }),
    )
    const user = userEvent.setup()
    render(wrap(<Month />))
    await screen.findByRole('heading', { name: 'Needs you' })
    expect(screen.queryByText('All sorted')).toBeNull()
    fail(new ApiError(500, '', null))
    expect(await screen.findByText("Can't tell yet what is over plan.")).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Every category' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Needs, wants and savings' })).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Try again' })[0])
    expect(await screen.findByText('All sorted')).toBeInTheDocument()
  })

  it('keeps the figures it had when a refresh fails', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    vi.mocked(api.getPace)
      .mockResolvedValueOnce(pace({ free: free() }))
      .mockImplementationOnce(failed)
    render(wrap(<Month />, client))
    await screen.findByRole('heading', { level: 1, name: '€3.038,00' })
    await client.refetchQueries({ queryKey: ['pace'] })
    expect(await screen.findByText('These figures are from before')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: '€3.038,00' })).toBeInTheDocument()
  })

  it('keeps the arrows when the month in the address does not load', async () => {
    vi.mocked(api.getPace)
      .mockReset()
      .mockImplementationOnce(failed)
      .mockResolvedValue(pace({ month: '2026-09' }))
    const user = userEvent.setup()
    render(wrap(<Month />, undefined, '/?month=2026-10'))
    expect(await screen.findByText("This didn't load")).toBeInTheDocument()
    expect(screen.getByText('October 2026')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(api.getPace).toHaveBeenLastCalledWith('2026-09')
  })

  it('links a past month to that month, and talks of it as finished', async () => {
    vi.mocked(api.getPace).mockResolvedValue(
      pace({ month: '2026-10', day_number: null, days_left: null, start_date: '2026-09-24', end_date: '2026-10-23' }),
    )
    vi.mocked(api.getBudget).mockResolvedValueOnce([overBudget])
    render(wrap(<Month />, undefined, '/?month=2026-10'))
    expect((await screen.findByText('Utilities is €3 over')).closest('a')).toHaveAttribute(
      'href',
      '/transactions?category=3&month=2026-10',
    )
    expect(api.getPace).toHaveBeenCalledWith('2026-10')
    expect(screen.getByText('€872 under')).toBeInTheDocument()
    expect(screen.getByText('€100 short of the plan')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'This month' })).toBeNull()
  })

  it('dates the headline when the bank data is more than a week old, and calls past bills expected', async () => {
    const bills = [
      {
        key: 'rent',
        name: 'Rent',
        amount_cents: 90000,
        next_date: '2026-11-03',
        category_name: 'Housing',
        state: 'expected' as const,
      },
    ]
    vi.mocked(api.getPace).mockResolvedValue(
      pace({
        newest_bank_date: '2026-10-31',
        data_through: '2026-10-31',
        daily: daily.slice(0, 8),
        free: free({ bills }),
      }),
    )
    render(wrap(<Month />))
    expect(await screen.findByText('Free to spend, as of 31 Oct')).toBeInTheDocument()
    expect(screen.getByText('Payments after 31 Oct are not in here yet.')).toBeInTheDocument()
    expect(screen.queryByText(/Bank data runs to/)).toBeNull()
    expect(screen.getByText('Expected 3 Nov, not in the bank files yet')).toBeInTheDocument()
  })

  it('says payday is tomorrow on the last day', async () => {
    vi.mocked(api.getPace).mockResolvedValue(pace({ day_number: 31, days_left: 0, free: free({ days_ahead: 1 }) }))
    render(wrap(<Month />))
    expect(await screen.findByText('Payday is tomorrow')).toBeInTheDocument()
    expect(screen.queryByText(/a day$/)).toBeNull()
    expect(document.querySelector('.ledger')!.textContent).toContain('for the 1 day')
  })

  it('still leads with free to spend when there is no plan', async () => {
    vi.mocked(api.getPace).mockResolvedValue(pace({ spendable_plan_cents: 0, free: free() }))
    render(wrap(<Month />))
    expect(await screen.findByText('Free to spend', { selector: '.ov-label' })).toBeInTheDocument()
    expect(screen.getByText(/No budget is set for this month yet/)).toBeInTheDocument()
    expect(screen.queryByText('Against the plan')).toBeNull()
  })

  it('takes a bill out of the fixed bills with Undo, and says when that failed', async () => {
    const bills = [
      { key: 'ziggo', name: 'Ziggo', amount_cents: 6200, next_date: '2026-11-20', category_name: 'Utilities' },
    ]
    vi.mocked(api.getPace).mockResolvedValue(pace({ free: free({ bills, plan_free_cents: -16800 }) }))
    const user = userEvent.setup()
    render(wrap(<Month />))
    const leaveOut = await screen.findByRole('button', { name: 'Ziggo is not a fixed bill' })
    expect(screen.getByText('Over the plan')).toBeInTheDocument()
    await user.click(leaveOut)
    expect(await screen.findByText('Ziggo no longer counts as a fixed bill.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('Undone.')).toBeInTheDocument()
    expect(api.countBillAgain).toHaveBeenCalledWith('ziggo')
    vi.mocked(api.ignoreBill).mockImplementationOnce(failed)
    await user.click(leaveOut)
    expect(await screen.findByText(/^Ziggo still counts as a fixed bill\./)).toBeInTheDocument()
  })
})

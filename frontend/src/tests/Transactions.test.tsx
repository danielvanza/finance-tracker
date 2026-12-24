import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import NoticeProvider from '../components/notice/NoticeProvider'
import Transactions from '../pages/Transactions'
import { api } from '../api'
import type { AnsweredTransaction, Category, Pace, Transaction } from '../types'

vi.mock('../api', () => ({
  api: {
    getTransactions: vi.fn(),
    getNextReview: vi.fn(() => Promise.resolve(null)),
    getCategories: vi.fn(),
    getPace: vi.fn(),
    patchTransaction: vi.fn(() => Promise.resolve({})),
    setCountsIn: vi.fn(() => Promise.resolve({})),
    deleteTransaction: vi.fn(() => Promise.resolve({})),
    createRule: vi.fn(() => Promise.resolve({})),
    restoreTransactions: vi.fn((rows: unknown[]) => Promise.resolve({ restored: rows.length })),
    getRules: vi.fn(() => Promise.resolve([])),
    deleteRule: vi.fn(() => Promise.resolve({})),
    alwaysAsk: vi.fn(() => Promise.resolve({ pattern: 'albert heijn amsterdam', removed_rules: ['albert heijn'] })),
  },
  ApiError: class extends Error {},
}))

const tx = (id: number, over: Partial<Transaction> = {}): Transaction => ({
  id,
  date: '2026-11-05',
  amount_cents: -2500,
  description: `Shop ${id}`,
  source: 'ing',
  category_id: 1,
  category_name: 'Food - Essential',
  confirmed: true,
  categorised_by: 'rule',
  ai_confidence: null,
  is_refund: false,
  set_aside_id: null,
  set_aside_name: null,
  splits: [],
  bank_month: '2026-11',
  ...over,
})

const answered = (row: Transaction, over: Partial<AnsweredTransaction> = {}): AnsweredTransaction => ({
  ...row,
  confirmed: true,
  categorised_by: 'manual',
  settled_ids: [],
  rule_made: false,
  can_always_ask: false,
  ...over,
})

const categories: Category[] = [
  { id: 1, name: 'Food - Essential', type: 'needs', sort_order: 1 },
  { id: 2, name: 'Utilities', type: 'needs', sort_order: 2 },
]

const pace = {
  month: '2026-11',
  current_month: '2026-11',
  status: 'ok',
  start_date: '2026-10-24',
  end_date: '2026-11-23',
} as Pace

const list = [
  tx(1, { description: 'Albert Heijn Amsterdam', amount_cents: -2903 }),
  tx(2, { description: 'Jumbo Utrecht', amount_cents: -15000, date: '2026-09-01', bank_month: '2026-09' }),
  tx(3, {
    description: 'Lunch with Sam',
    source: 'manual',
    category_id: 2,
    category_name: 'Utilities',
    amount_cents: -1200,
  }),
  tx(4, {
    description: 'Etsy.com',
    confirmed: false,
    category_id: null,
    category_name: null,
    categorised_by: 'ai',
    ai_confidence: 0.7,
  }),
]
const waiting = Array.from({ length: 115 }, (_, i) => tx(100 + i, { confirmed: false }))

const inUtilities = (row: Transaction) => ({ ...row, category_id: 2, category_name: 'Utilities' })

const asItWas = (id: number) => ({
  id,
  category_id: null,
  confirmed: false,
  categorised_by: null,
  is_refund: false,
  splits: [],
})

function Where() {
  const l = useLocation()
  return <output data-testid="where">{l.pathname + l.search + l.hash}</output>
}

function Go() {
  const go = useNavigate()
  return (
    <button type="button" onClick={() => go('/transactions?q=etsy')}>
      go to etsy
    </button>
  )
}

const show = (url = '/transactions', rowsOnShow: Transaction[] | 'loading' = list, toSort: Transaction[] = waiting) => {
  vi.mocked(api.getTransactions).mockImplementation((p) =>
    p?.confirmed === 'false'
      ? Promise.resolve(toSort)
      : rowsOnShow === 'loading'
        ? new Promise(() => {})
        : Promise.resolve(rowsOnShow),
  )
  vi.mocked(api.getCategories).mockResolvedValue(categories)
  vi.mocked(api.getPace).mockResolvedValue(pace)
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <NoticeProvider>
          <Transactions />
          <Where />
          <Go />
        </NoticeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const rows = () => screen.getAllByRole('row').slice(1)

describe('Transactions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.getNextReview).mockImplementation(() => Promise.resolve(null))
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('counts the review queue on its own, whatever the list is filtered to', async () => {
    show()
    expect(await screen.findByText('115 to sort')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Source' }))
    await userEvent.click(screen.getByRole('option', { name: 'Added by hand' }))
    expect(await screen.findByText('1 of 4')).toBeInTheDocument()
    expect(screen.getByText('115 to sort')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sort now' })).toBeInTheDocument()
    expect(api.getTransactions).toHaveBeenCalledWith({ confirmed: 'false' })
  })

  it('keeps the review count while the list is still loading', async () => {
    show('/transactions', 'loading')
    expect(await screen.findByText('115 to sort')).toBeInTheDocument()
    expect(screen.getByLabelText('Loading payments')).toBeInTheDocument()
  })

  it('opens with the search from the URL applied', async () => {
    show('/transactions?q=albert')
    expect(await screen.findByDisplayValue('albert')).toBeInTheDocument()
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(screen.getByText('1 of 4')).toBeInTheDocument()
    expect(within(rows()[0]).getByTitle('Albert Heijn Amsterdam')).toBeInTheDocument()
  })

  it('takes a new ?q= from a link while already on the page', async () => {
    show()
    await waitFor(() => expect(rows()).toHaveLength(4))
    await userEvent.type(screen.getByLabelText('Search payments'), 'jum')
    await userEvent.click(screen.getByRole('button', { name: 'go to etsy' }))
    expect(await screen.findByDisplayValue('etsy')).toBeInTheDocument()
    await waitFor(() => expect(rows()).toHaveLength(1))
  })

  it('writes what is typed to ?q= and clears it again', async () => {
    show()
    const box = await screen.findByLabelText('Search payments')
    await userEvent.type(box, 'jumbo')
    expect(screen.getByTestId('where')).toHaveTextContent('/transactions?q=jumbo')
    await waitFor(() => expect(rows()).toHaveLength(1))
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/transactions$/)
    await waitFor(() => expect(rows()).toHaveLength(4))
  })

  it('finds an amount as it is shown, and says when nothing matches', async () => {
    show()
    const box = await screen.findByLabelText('Search payments')
    await userEvent.type(box, '29,03')
    await waitFor(() => expect(rows()).toHaveLength(1))
    await userEvent.clear(box)
    await userEvent.type(box, 'zzz')
    expect(await screen.findByText('No payments match these filters.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(rows()).toHaveLength(4))
  })

  it('narrows by financial month, from the months that have payments', async () => {
    show()
    await waitFor(() => expect(rows()).toHaveLength(4))
    await userEvent.click(screen.getByRole('button', { name: 'Month' }))
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['All months', 'This month', 'September'])
    await userEvent.click(screen.getByRole('option', { name: 'September' }))
    expect(rows()).toHaveLength(1)
    expect(screen.getByTestId('where')).toHaveTextContent('month=2026-09')
    await userEvent.click(screen.getByRole('button', { name: /^September/ }))
    await userEvent.click(screen.getByRole('option', { name: 'This month' }))
    expect(rows()).toHaveLength(3)
    await userEvent.click(screen.getByRole('button', { name: /^This month/ }))
    await userEvent.click(screen.getByRole('option', { name: 'All months' }))
    expect(rows()).toHaveLength(4)
  })

  it('narrows with the chips: to sort, over 100, category', async () => {
    show()
    await screen.findByText('115 to sort')
    await waitFor(() => expect(rows()).toHaveLength(4))
    await userEvent.click(screen.getByRole('button', { name: 'Over €100' }))
    expect(rows()).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: 'Over €100' }))
    await userEvent.click(screen.getByRole('button', { name: /^To sort/ }))
    expect(rows()).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: /^To sort/ }))
    await userEvent.click(screen.getByRole('button', { name: /^Category/ }))
    await userEvent.click(await screen.findByRole('option', { name: /Utilities/ }))
    expect(rows()).toHaveLength(1)
    expect(screen.getByText('1 of 4')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^Utilities/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'All categories' }))
    expect(rows()).toHaveLength(4)
  })

  it('says a category change on a row with what followed, and offers to always ask', async () => {
    show('/transactions', [
      ...list,
      tx(7, { description: 'Albert Heijn Utrecht', confirmed: false, category_id: null }),
    ])
    vi.mocked(api.patchTransaction).mockResolvedValue(
      answered(list[0], { category_id: 2, category_name: 'Utilities', settled_ids: [7], can_always_ask: true }),
    )
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Change the category of Albert Heijn Amsterdam/ }))
    await user.click(await screen.findByRole('option', { name: 'Utilities' }))
    expect(api.patchTransaction).toHaveBeenCalledWith(1, { category_id: 2, is_refund: false, confirmed: true })
    expect(
      await screen.findByText('Moved Albert Heijn to Utilities. 1 more followed. Ask about every payment there?'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Always ask' }))
    expect(api.alwaysAsk).toHaveBeenCalledWith(1)
    expect(
      await screen.findByText(/each payment at Albert Heijn\. The rule “albert heijn” is gone/),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'See Rules in Plan' }))
    expect(screen.getByTestId('where')).toHaveTextContent('/setup#rules')
  })

  it('keeps a failed change in view as an alert', async () => {
    show()
    vi.mocked(api.patchTransaction).mockRejectedValue(new Error('no'))
    await userEvent.click(await screen.findByRole('button', { name: /Change the category of Jumbo/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'Utilities' }))
    expect(await screen.findByText("Jumbo didn't change. That didn't work. Try again.")).toBeInTheDocument()
  })

  it('confirms several ticked rows and leaves the failed one ticked', async () => {
    const pending = [
      tx(5, { description: 'Bol.com', confirmed: false }),
      tx(6, { description: 'Etsy shop', confirmed: false }),
      tx(8, { description: 'Bare', confirmed: false, category_id: null, category_name: null }),
    ]
    show('/transactions', [...list, ...pending])
    vi.mocked(api.patchTransaction).mockImplementation((id) =>
      id === 6 ? Promise.reject(new Error('no')) : Promise.resolve(answered(pending[0])),
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Select' }))
    await userEvent.click(await screen.findByLabelText('Select Bol.com'))
    await userEvent.click(screen.getByLabelText('Select Etsy shop'))
    await userEvent.click(screen.getByLabelText('Select Bare'))
    expect(screen.getByText('1 needs a category first.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Delete \d+$/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm 2' }))
    expect(await screen.findByText("1 not saved. That didn't work. Try again.")).toBeInTheDocument()
    expect(screen.getByText('Confirmed Bol.com.')).toBeInTheDocument()
    expect(api.patchTransaction).toHaveBeenCalledWith(5, { category_id: 1, confirmed: true })
    expect(screen.getByLabelText('Select Bol.com')).not.toBeChecked()
    expect(screen.getByLabelText('Select Etsy shop')).toBeChecked()
    expect(screen.getByText('2 selected')).toBeInTheDocument()
  })

  it('picks every row of a filtered list at once, and Undo puts a bulk change back', async () => {
    const shop = [1, 2, 3].map((id) => tx(id, { description: `Lidl ${id}` }))
    show('/transactions?q=lidl', [...shop, tx(4)])
    let moved = false
    vi.mocked(api.getTransactions).mockImplementation((p) =>
      Promise.resolve(
        p?.confirmed === 'false' ? [] : moved ? [...shop.map((t) => inUtilities(t)), tx(4)] : [...shop, tx(4)],
      ),
    )
    vi.mocked(api.patchTransaction).mockImplementation((id) => {
      moved = true
      return Promise.resolve(answered(inUtilities(shop[id - 1])))
    })
    await userEvent.click(await screen.findByRole('button', { name: 'Select' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Select all 3' }))
    expect(screen.queryByRole('button', { name: /^Confirm/ })).toBeNull()
    const bar = screen.getByRole('region', { name: 'Selected payments' })
    await userEvent.click(within(bar).getByRole('button', { name: 'Category' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Utilities' }))
    expect(await screen.findByText('Moved 3 payments to Utilities.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('Put 3 payments back.')).toBeInTheDocument()
    expect(vi.mocked(api.restoreTransactions).mock.calls[0][0].map((r) => [r.id, r.category_id])).toEqual([
      [1, 1],
      [2, 1],
      [3, 1],
    ])
  })

  it('offers Delete only when every ticked row is manual', async () => {
    show()
    await userEvent.click(await screen.findByRole('button', { name: 'Select' }))
    await userEvent.click(await screen.findByLabelText('Select Lunch with Sam'))
    const bar = screen.getByRole('region', { name: 'Selected payments' })
    expect(within(bar).getByRole('button', { name: 'Delete 1' })).toBeInTheDocument()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(within(bar).getByRole('button', { name: 'Delete 1' }))
    await waitFor(() => expect(api.deleteTransaction).toHaveBeenCalledWith(3))
  })

  it('names each row by its shop, keeping the bank text at hand, and opens the merchant sheet', async () => {
    show()
    expect(await screen.findByRole('button', { name: 'Albert Heijn: spend and history' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Jumbo: spend and history' })).toBeInTheDocument()
    expect(screen.getByTitle('Albert Heijn Amsterdam')).toBeInTheDocument()
  })

  it('offers the CSV chip, with the filtered list as its rows', async () => {
    show('/transactions?q=jumbo')
    const chip = await screen.findByRole('button', { name: /CSV/ })
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(chip).toBeEnabled()
  })
  it('holds the chips in the address: restores them on arrival, writes each one, and Clear takes them out', async () => {
    show('/transactions?review=1&over=1&category=999&source=zzz')
    await screen.findByText('115 to sort')
    expect(await screen.findByText('No payments match these filters.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^To sort/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Over €100' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /^Category/ })).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'Over €100' }))
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/transactions\?review=1&category=999&source=zzz$/)
    await userEvent.click(screen.getByRole('button', { name: 'Month' }))
    await userEvent.click(screen.getByRole('option', { name: 'This month' }))
    expect(screen.getByTestId('where')).toHaveTextContent(/review=1&category=999&source=zzz&month=1$/)
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/transactions$/)
    await waitFor(() => expect(rows()).toHaveLength(4))
  })

  it('opens with the category and month chips a link from Month asks for', async () => {
    show('/transactions?category=2&month=1')
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(screen.getByRole('button', { name: /^Utilities/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /^This month/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('1 of 4')).toBeInTheDocument()
  })

  it('sorts a waiting row from its own cell: it says Pick… and picking confirms it', async () => {
    show()
    const user = userEvent.setup()
    const pick = await screen.findByRole('button', { name: 'Change the category of Etsy.com (now none)' })
    expect(pick).toHaveTextContent('Pick…')
    await user.click(pick)
    await user.click(await screen.findByRole('option', { name: 'Utilities' }))
    await waitFor(() =>
      expect(api.patchTransaction).toHaveBeenCalledWith(4, { category_id: 2, is_refund: false, confirmed: true }),
    )
  })

  describe('after an answer on the review card', () => {
    const asked = tx(10, {
      description: 'Etos Apotheek',
      confirmed: false,
      category_id: null,
      category_name: null,
      categorised_by: null,
      can_remember: true,
    } as Partial<Transaction>)
    const later = (over: Partial<Transaction> = {}) =>
      tx(11, {
        description: 'Etos Apotheek',
        confirmed: false,
        category_id: null,
        category_name: null,
        categorised_by: null,
        ...over,
      })

    const review = async (afterwards: Partial<Transaction> = {}, remember = false) => {
      let done = false
      const settled = later({
        confirmed: true,
        category_id: 2,
        category_name: 'Utilities',
        categorised_by: 'rule',
        ...afterwards,
      })
      vi.mocked(api.getTransactions).mockImplementation((p) => {
        if (p?.confirmed === 'false') return Promise.resolve(done ? [] : [asked, later()])
        return Promise.resolve(
          done
            ? [
                ...list,
                { ...asked, confirmed: true, category_id: 2, category_name: 'Utilities', categorised_by: 'manual' },
                settled,
              ]
            : [...list, asked, later()],
        )
      })
      vi.mocked(api.getNextReview).mockImplementation(() => Promise.resolve(done ? null : asked))
      vi.mocked(api.patchTransaction).mockImplementation((_id, body) => {
        if (body.confirmed) done = true
        return Promise.resolve(
          answered(asked, {
            category_id: 2,
            category_name: 'Utilities',
            settled_ids: [11],
            rule_made: body.remember === true,
          }),
        )
      })
      vi.mocked(api.restoreTransactions).mockImplementation((back) => {
        done = false
        return Promise.resolve({ restored: back.length })
      })
      vi.mocked(api.getCategories).mockResolvedValue(categories)
      vi.mocked(api.getPace).mockResolvedValue(pace)
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <NoticeProvider>
              <Transactions />
            </NoticeProvider>
          </MemoryRouter>
        </QueryClientProvider>,
      )
      const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 })
      await screen.findByText('2 left')
      await user.click(await screen.findByRole('button', { name: /Select category/ }))
      await user.click(await screen.findByRole('option', { name: 'Utilities' }))
      if (remember) await user.click(screen.getByRole('switch', { name: 'Remember Etos Apotheek for next time' }))
      await user.click(screen.getByRole('button', { name: 'Confirm category' }))
      const remembered = remember ? ' Remembered for next time.' : ''
      await screen.findByText(`Sorted Etos Apotheek as Utilities.${remembered} 1 more followed.`)
      return user
    }

    it('says what was sorted and what followed, and Undo puts back exactly those, as they were', async () => {
      const user = await review()
      expect(await screen.findByText(/These 2 payments count from now on/)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'See what’s free to spend' })).toHaveAttribute('href', '/')
      expect(screen.getByRole('progressbar', { name: 'Sorted on this visit' })).toHaveAttribute('aria-valuenow', '2')
      await user.click(screen.getByRole('button', { name: 'Undo' }))
      expect(await screen.findByText('Put Etos Apotheek back, with 1 more.')).toBeInTheDocument()
      expect(api.restoreTransactions).toHaveBeenCalledWith([asItWas(10), asItWas(11)])
      expect(await screen.findByText('2 left')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Undo last' })).toBeNull()
      expect(screen.queryByRole('progressbar')).toBeNull()
    })

    it('keeps an Undo for the last answer beside the queue, and takes the rule it made away too', async () => {
      const rule = { id: 5, pattern: 'etos apotheek', category_id: 2, category_name: 'Utilities' }
      vi.mocked(api.getRules).mockResolvedValueOnce([]).mockResolvedValueOnce([rule])
      const user = await review({}, true)
      await user.click(screen.getByRole('button', { name: 'Undo last' }))
      expect(
        await screen.findByText('Put Etos Apotheek back, with 1 more. The shop rule is gone too.'),
      ).toBeInTheDocument()
      expect(api.deleteRule).toHaveBeenCalledWith(5)
    })

    it('leaves a payment alone when it was changed after the answer, and says so', async () => {
      const user = await review({ category_id: 1, category_name: 'Food - Essential', categorised_by: 'manual' })
      await user.click(screen.getByRole('button', { name: 'Undo' }))
      expect(
        await screen.findByText('Put Etos Apotheek back. 1 changed again since, so it stays as it is.'),
      ).toBeInTheDocument()
      expect(api.restoreTransactions).toHaveBeenCalledWith([asItWas(10)])
    })
  })

  it('Skip leaves out every waiting payment of that shop', async () => {
    vi.mocked(api.getNextReview).mockImplementation((skip = []) =>
      Promise.resolve(skip.length > 0 ? waiting[3] : { ...waiting[0], same_shop_ids: [100, 101, 102] }),
    )
    show()
    await userEvent.click(await screen.findByRole('button', { name: 'Skip' }))
    expect(api.getNextReview).toHaveBeenLastCalledWith([100, 101, 102])
    expect(await screen.findByText('112 left · 3 skipped')).toBeInTheDocument()
  })

  it('keeps the queue folded for a link to one category, until Sort now', async () => {
    show('/transactions?category=2')
    expect(await screen.findByText('115 to sort')).toBeInTheDocument()
    expect(api.getNextReview).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Sort now' }))
    expect(api.getNextReview).toHaveBeenCalledTimes(1)
  })

  it('scrolls to the payment a link names, however far down, and marks it', async () => {
    const many = Array.from({ length: 90 }, (_, i) => tx(300 + i))
    show('/transactions?q=shop&tx=385', many)
    await waitFor(() => expect(document.querySelector('#tx-385')).toHaveClass('is-marked'))
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'center' })
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/transactions\?q=shop$/))
  })

  it('opens By shop from the address and keeps it there', async () => {
    show('/transactions?view=shops')
    await userEvent.click(await screen.findByRole('button', { name: 'By shop' }))
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/transactions$/)
    await userEvent.click(await screen.findByRole('button', { name: 'By shop' }))
    expect(screen.getByTestId('where')).toHaveTextContent('view=shops')
  })

  it('guides on when this month has no payments yet', async () => {
    show('/transactions?month=1', [tx(1, { bank_month: '2026-09' })])
    expect(await screen.findByText(/No payments in this month yet/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Import bank file' })).toHaveAttribute('href', '/import')
  })

  it('says nothing is left to sort once the list to sort is empty', async () => {
    show('/transactions?review=1', [tx(1)], [])
    expect(await screen.findByText('Nothing left to sort.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show all payments' }))
    await waitFor(() => expect(rows()).toHaveLength(1))
  })

  it('sorts a waiting payment into the category it was guessed to have', async () => {
    show('/transactions', [tx(1, { confirmed: false, categorised_by: 'ai' })])
    await userEvent.click(await screen.findByRole('button', { name: /^Change the category of/ }))
    await userEvent.click(screen.getByRole('option', { selected: true }))
    await waitFor(() =>
      expect(api.patchTransaction).toHaveBeenCalledWith(1, expect.objectContaining({ confirmed: true })),
    )
  })

  it('says in plain words how each payment was sorted', async () => {
    show('/transactions', [tx(1), tx(2, { categorised_by: 'ai', ai_confidence: 0.95 }), list[2], list[3]])
    await waitFor(() => expect(rows()).toHaveLength(4))
    const words = ['by a rule', 'by Claude', 'added by hand', 'to sort']
    rows().forEach((row, i) => expect(within(row).getByText(words[i])).toBeInTheDocument())
  })

  it('moves a payment to the next month from its date, and shows where it counts', async () => {
    show('/transactions', [
      tx(1, { description: 'Gift', amount_cents: 50000, date: '2026-10-23', bank_month: '2026-10', counts_in: null }),
      tx(2, {
        description: 'Bonus',
        amount_cents: 10000,
        date: '2026-10-22',
        bank_month: '2026-10',
        counts_in: '2026-11',
      }),
    ])
    expect(await screen.findByText('counts in Nov')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Month Gift counts in' }))
    fireEvent.click(screen.getByRole('option', { name: 'Counts in November' }))
    await waitFor(() => expect(api.setCountsIn).toHaveBeenCalledWith(1, '2026-11'))
    expect(await screen.findByText('Gift now counts in November.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(api.setCountsIn).toHaveBeenCalledWith(1, null))
    fireEvent.click(screen.getByRole('button', { name: 'Month Bonus counts in' }))
    fireEvent.click(screen.getByRole('option', { name: 'Counts in October (its date)' }))
    await waitFor(() => expect(api.setCountsIn).toHaveBeenCalledWith(2, null))
  })

  it('this month holds a payment moved into it and leaves out one moved away', async () => {
    show('/transactions?month=1', [
      tx(1, { description: 'Moved in', date: '2026-10-23', bank_month: '2026-10', counts_in: '2026-11' }),
      tx(2, { description: 'Moved out', date: '2026-11-05', bank_month: '2026-11', counts_in: '2026-12' }),
      tx(3, { description: 'Stays', date: '2026-11-05', bank_month: '2026-11', counts_in: null }),
    ])
    await screen.findByText('Stays')
    expect(screen.getByText('Moved in')).toBeInTheDocument()
    expect(screen.queryByText('Moved out')).toBeNull()
  })
})

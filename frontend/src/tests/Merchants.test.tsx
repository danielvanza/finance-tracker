import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import NoticeProvider from '../components/notice/NoticeProvider'
import { MerchantName, MerchantSheetProvider, MerchantsView } from '../components/merchants'
import type { Transaction } from '../types'
import { cats, tx } from './merchantsData'

const store = vi.hoisted(() => ({ txs: [] as unknown[], rules: [] as unknown[], asked: [] as unknown[] }))

vi.mock('../api', () => ({
  ApiError: class extends Error {},
  api: {
    getTransactions: vi.fn(() => Promise.resolve(store.txs)),
    getCategories: vi.fn(() => Promise.resolve(cats)),
    getPace: vi.fn(() =>
      Promise.resolve({
        month: '2026-11',
        current_month: '2026-11',
        status: 'ok',
        start_date: '2026-10-24',
        end_date: '2026-11-23',
        behind_months: ['2026-11'],
      }),
    ),
    getRules: vi.fn(() => Promise.resolve(store.rules)),
    getAskShops: vi.fn(() => Promise.resolve(store.asked)),
    createRule: vi.fn((rule: { pattern: string; category_id: number }) => {
      store.rules = [{ id: 9, category_name: 'Clothing', ...rule }]
      return Promise.resolve(store.rules[0])
    }),
    deleteRule: vi.fn(() => {
      store.rules = []
      return Promise.resolve()
    }),
    patchTransaction: vi.fn((id: number, change: object) => {
      const rows = store.txs as Transaction[]
      const at = rows.findIndex((t) => t.id === id)
      const saved = { ...rows[at], ...change }
      store.txs = rows.with(at, saved)
      return Promise.resolve({ ...saved, settled_ids: [] })
    }),
    restoreTransactions: vi.fn(() => Promise.resolve([])),
  },
}))

const wrap = (ui: React.ReactElement) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <NoticeProvider>
          <MerchantSheetProvider>{ui}</MerchantSheetProvider>
        </NoticeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )

const open = (description: string) => {
  wrap(<MerchantName description={description} />)
  fireEvent.click(screen.getByRole('button', { name: /spend and history/ }))
  return screen.findByRole('dialog')
}

describe('merchant sheet', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    store.rules = []
    store.asked = []
  })

  it('shows the clean name over the bank text in a row, and plain text without a provider', () => {
    store.txs = []
    render(<MerchantName description="Albert Heijn 1403 Amsterdam NLD" />)
    expect(screen.getByText('Albert Heijn 1403 Amsterdam NLD')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
    wrap(<MerchantName description="Albert Heijn 1403 Amsterdam NLD" />)
    expect(screen.getByRole('button', { name: 'Albert Heijn: spend and history' })).toBeInTheDocument()
    expect(screen.getAllByText('Albert Heijn 1403 Amsterdam NLD').length).toBeGreaterThan(0)
  })

  it('opens with total, six bars and history, sets one rule by the cleaned key, and takes it back', async () => {
    store.txs = [
      tx('2026-11-02', -1000, 'Zara 1234 Utrecht', { category_id: 2, category_name: 'Clothing' }),
      tx('2026-11-03', -2000, 'Zara Utrecht', { category_id: 2, category_name: 'Clothing', confirmed: false }),
      tx('2026-10-03', -3000, 'Zara Utrecht', { category_id: 2, category_name: 'Clothing' }),
    ]
    const waiting = store.txs[1] as Transaction
    const dialog = await open('Zara 1234 Utrecht')
    const d = within(dialog)
    expect(
      await d.findByText(/^over 6 months, 2 payments\. 1 payment still to sort is not in here\./),
    ).toBeInTheDocument()
    expect(d.getAllByText('Jun').length).toBe(1)
    expect(d.getByText('Not counted yet')).toBeInTheDocument()
    expect(d.getByText(/Matches “zara” in any description/)).toBeInTheDocument()
    expect(d.getByText(/1 waiting payment is sorted now/)).toBeInTheDocument()

    fireEvent.click(d.getByRole('button', { name: 'Set rule and sort 1' }))
    expect(await screen.findByText('Rule saved. 1 waiting payment sorted.')).toBeInTheDocument()
    const { api } = await import('../api')
    expect(api.createRule).toHaveBeenCalledWith({ pattern: 'zara', category_id: 2 })
    expect(api.patchTransaction).toHaveBeenCalledTimes(1)
    expect(api.patchTransaction).toHaveBeenCalledWith(waiting.id, { category_id: 2, confirmed: true })
    await waitFor(() => expect(d.getByRole('region', { name: 'Rule' })).toHaveFocus())

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(api.deleteRule).toHaveBeenCalledWith(9))
    expect(api.restoreTransactions).toHaveBeenCalledWith([
      expect.objectContaining({ id: waiting.id, category_id: 2, confirmed: false }),
    ])
    expect(await d.findByRole('button', { name: /^Set rule/ })).toBeInTheDocument()
  })

  it('says how many waiting payments could not be sorted', async () => {
    store.txs = [tx('2026-11-02', -1000, 'Zara 1001'), tx('2026-11-03', -2000, 'Zara 1002', { confirmed: false })]
    const { api } = await import('../api')
    vi.mocked(api.patchTransaction).mockRejectedValueOnce(new Error('x'))
    const d = within(await open('Zara 1001'))
    fireEvent.click(await d.findByRole('button', { name: 'Set rule and sort 1' }))
    expect(
      await screen.findByText('Rule saved. 1 waiting payment could not be sorted and still waits.'),
    ).toBeInTheDocument()
  })

  it('offers no rule for a shop that hides who was paid', async () => {
    store.txs = [tx('2026-11-02', -1000, 'Tikkie via ABN', { hides_shop: true })]
    const tikkie = within(await open('Tikkie via ABN'))
    expect(await tikkie.findByText(/hides who was paid, so each payment is asked about\./)).toBeInTheDocument()
    expect(tikkie.queryByRole('button', { name: /Set rule/ })).toBeNull()
  })

  it('says when the shop is always asked about, and where to change that', async () => {
    store.txs = [tx('2026-11-02', -1000, 'Zara 1001')]
    store.asked = [{ id: 1, pattern: 'zara' }]
    const zara = within(await open('Zara 1001'))
    expect(await zara.findByText('This shop is always asked about.')).toBeInTheDocument()
    expect(zara.getByRole('link', { name: 'Change in Plan' })).toHaveAttribute('href', '/setup#rules')
  })

  it('tries again when the shop cannot be loaded', async () => {
    store.txs = [tx('2026-11-02', -1000, 'Zara 1001')]
    const { api } = await import('../api')
    vi.mocked(api.getRules).mockRejectedValueOnce(new Error('x'))
    const d = within(await open('Zara 1001'))
    expect(await d.findByRole('alert')).toHaveTextContent("The shop didn't load")
    fireEvent.click(d.getByRole('button', { name: 'Try again' }))
    expect(await d.findByText(/One payment, 2 Nov/)).toBeInTheDocument()
  })

  it('keeps the rule button plain when the shop is sorted several ways', async () => {
    store.txs = [
      tx('2026-11-02', -1000, 'Zara 1001', { category_id: 2, category_name: 'Clothing' }),
      tx('2026-11-03', -2000, 'Zara 1002'),
    ]
    const d = within(await open('Zara 1001'))
    const btn = await d.findByRole('button', { name: 'Set rule' })
    expect(btn).not.toHaveClass('btn-primary')
    expect(d.getByText('Sorted as')).toBeInTheDocument()
  })

  it('shows the rule that already covers it, and refuses a key under 4 characters', async () => {
    store.txs = [tx('2026-11-02', -1000, 'Zara 1001')]
    store.rules = [{ id: 9, pattern: 'zara', category_id: 2, category_name: 'Clothing' }]
    const d = within(await open('Zara 1001'))
    expect(await d.findByText(/goes to/)).toHaveTextContent('Anything with “zara” goes to Clothing.')
    expect(d.queryByRole('button', { name: 'Set rule' })).toBeNull()
    expect(d.getByRole('link', { name: 'Change in Plan' })).toHaveAttribute('href', '/setup#rules')
  })

  it('does not offer a rule for a short key', async () => {
    store.txs = [tx('2026-11-02', -1000, 'NS 12345')]
    const d = within(await open('NS 12345'))
    expect(await d.findByRole('button', { name: 'Set rule' })).toBeDisabled()
    expect(d.getByText(/too short to match safely/)).toBeInTheDocument()
  })
})

describe('MerchantsView', () => {
  it('ranks this month and opens the sheet from a row', async () => {
    store.rules = []
    store.txs = [
      tx('2026-11-02', -5000, 'Albert Heijn 1403 Amsterdam NLD'),
      tx('2026-11-04', -9000, 'Zara', { category_id: 2, category_name: 'Clothing' }),
      tx('2026-09-04', -7000, 'Gamma'),
      tx('2026-11-05', -7000, 'Hema', { confirmed: false }),
    ]
    const onView = vi.fn()
    wrap(<MerchantsView onView={onView} />)
    const rows = await screen.findAllByRole('button', { name: /€/ })
    expect(rows[0]).toHaveTextContent('Zara')
    expect(screen.getByText(/24 Oct – 23 Nov · 2 shops/)).toBeInTheDocument()

    expect(screen.getByText('1 payment still to sort is not in here.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '6 months' }))
    expect(screen.getByText('June – November · 3 shops')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'All time' }))
    expect(screen.getByText('Every month · 3 shops')).toBeInTheDocument()

    fireEvent.click(rows[0])
    expect(await screen.findByRole('dialog')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'By shop' }))
    expect(onView).toHaveBeenCalledWith('transactions')
  })
})

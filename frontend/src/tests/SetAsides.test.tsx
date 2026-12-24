import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import SetAsides from '../components/SetAsides'
import { payChoices } from '../pages/setup/billWords'
import { ApiError, type api as Api } from '../api'
import type { SetAside, Transaction } from '../types'

const bill: SetAside = {
  id: 4,
  name: 'Car insurance',
  amount_cents: 48000,
  start_month: '2026-05',
  due_month: '2027-04',
  every_months: 12,
  monthly_cents: 9600,
  saved_cents: 19200,
  payment: null,
  over: false,
}

const payment = (id: number, amount_cents: number, date: string, over: Partial<Transaction> = {}) =>
  ({
    id,
    amount_cents,
    date,
    description: `Shop ${id}`,
    set_aside_id: null,
    splits: [],
    ...over,
  }) as unknown as Transaction

const mockApi = vi.hoisted(() => ({
  getSetAsides: vi.fn<typeof Api.getSetAsides>(),
  createSetAside: vi.fn<typeof Api.createSetAside>(),
  patchSetAside: vi.fn<typeof Api.patchSetAside>(),
  getTransactions: vi.fn<typeof Api.getTransactions>(),
  paySetAside: vi.fn<typeof Api.paySetAside>(),
}))
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof import('../api')>()), api: mockApi }))

const answer = (items: SetAside[]) => ({ month: '2026-12', items, set_aside_cents: 0 })

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SetAsides />
    </QueryClientProvider>,
  )

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

beforeEach(() => {
  vi.clearAllMocks()
  mockApi.getSetAsides.mockResolvedValue(answer([bill]))
  mockApi.createSetAside.mockResolvedValue(answer([]))
  mockApi.patchSetAside.mockResolvedValue(answer([]))
})

describe('payChoices', () => {
  it('puts payments of about the amount first, the closest on top, and the rest by date', () => {
    const { near, others } = payChoices(
      [
        payment(1, -1000, '2026-12-01'),
        payment(2, -52000, '2026-12-02'),
        payment(3, -48100, '2026-11-02'),
        payment(4, -90000, '2026-12-03'),
      ],
      48000,
    )
    expect(near.map((t) => t.id)).toEqual([3, 2])
    expect(others.map((t) => t.id)).toEqual([4, 1])
  })

  it('leaves out money coming in, split payments and payments of another set-aside', () => {
    const { near, others } = payChoices(
      [
        payment(1, 48000, '2026-12-01'),
        payment(2, -48000, '2026-12-01', { set_aside_id: 9 }),
        payment(3, -48000, '2026-12-01', { splits: [{}] as Transaction['splits'] }),
      ],
      48000,
    )
    expect([...near, ...others]).toEqual([])
  })
})

describe('adding a set-aside', () => {
  it('adds one once when the button is pressed twice', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Add a set-aside' }))
    type('Name', 'Holiday')
    type('Amount of the bill (€)', '1200')
    type('Month it is next due', '2027-06')
    const add = screen.getByRole('button', { name: 'Add set-aside' })
    fireEvent.click(add)
    fireEvent.click(add)
    expect(await screen.findByRole('button', { name: 'Add a set-aside' })).toBeInTheDocument()
    expect(mockApi.createSetAside).toHaveBeenCalledTimes(1)
    expect(mockApi.createSetAside).toHaveBeenCalledWith({
      name: 'Holiday',
      amount_cents: 120000,
      due_month: '2027-06',
      every_months: 12,
    })
  })

  it('says in the form what is wrong and sends nothing', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Add a set-aside' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add set-aside' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Give the bill a name.')
    type('Name', 'Holiday')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(mockApi.createSetAside).not.toHaveBeenCalled()
  })
})

describe('changing a set-aside', () => {
  it('changes an amount without sending the due month again', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Car insurance' }))
    type('Amount of the bill (€)', '520')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(mockApi.patchSetAside).toHaveBeenCalledWith(4, {
        name: 'Car insurance',
        amount_cents: 52000,
        every_months: 12,
      }),
    )
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument())
  })

  it('keeps the form open with the reason when a change is refused', async () => {
    mockApi.patchSetAside.mockRejectedValueOnce(
      new ApiError(422, 'The due month has passed.', 'The due month has passed.'),
    )
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Car insurance' }))
    type('Month it is next due', '2026-01')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The due month has passed.')
    expect(screen.getByLabelText('Month it is next due')).toHaveValue('2026-01')
  })

  it('marks a bill as paid with a payment of about its amount', async () => {
    mockApi.getTransactions.mockResolvedValue([payment(8, -48000, '2026-12-01'), payment(9, -100, '2026-12-02')])
    mockApi.paySetAside.mockResolvedValue(answer([]))
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as paid' }))
    await screen.findByRole('group', { name: 'About the same amount' })
    type('Which payment was this bill?', '8')
    fireEvent.click(screen.getByRole('button', { name: 'Paid from this set-aside' }))
    await waitFor(() => expect(mockApi.paySetAside).toHaveBeenCalledWith(4, 8))
  })
})

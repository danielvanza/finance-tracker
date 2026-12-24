import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import SplitModal from '../components/SplitModal'
import { api } from '../api'
import type { Category, Transaction } from '../types'

vi.mock('../api', () => ({
  api: { patchTransaction: vi.fn<() => Promise<object>>(() => Promise.resolve({})) },
  ApiError: class extends Error {},
}))

const categories: Category[] = [
  { id: 1, name: 'Food', type: 'needs', sort_order: 1 },
  { id: 3, name: 'Fun', type: 'wants', sort_order: 7 },
]

const waiting: Transaction = {
  id: 9,
  date: '2026-03-01',
  amount_cents: -3145,
  description: 'Hema',
  source: 'ing',
  category_id: 1,
  category_name: 'Food',
  confirmed: false,
  categorised_by: 'ai',
  ai_confidence: 0.4,
  is_refund: false,
  set_aside_id: null,
  set_aside_name: null,
  splits: [],
}

const part = (id: number, cents: number) => ({
  id,
  category_id: id,
  category_name: 'x',
  amount_cents: cents,
  is_refund: false,
})

const open = (tx: Transaction) => {
  const onSaved = vi.fn<() => void>()
  render(<SplitModal transaction={tx} categories={categories} onClose={vi.fn<() => void>()} onSaved={onSaved} />)
  return onSaved
}

const pick = (name: string) => {
  fireEvent.click(screen.getAllByRole('button', { name: /select category/iu })[0])
  fireEvent.click(screen.getByRole('option', { name }))
}

describe('SplitModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('opens on its first category and counts a waiting payment once it is split', async () => {
    const onSaved = open(waiting)
    expect(screen.getByRole('dialog', { name: 'Split payment' })).toBeInTheDocument()
    expect(document.activeElement).toHaveAccessibleName(/Split part 1 category/u)
    pick('Food')
    pick('Fun')
    fireEvent.change(screen.getByLabelText('Split part 1 amount'), { target: { value: '20' } })
    fireEvent.change(screen.getByLabelText('Split part 2 amount'), { target: { value: '11,45' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save split' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(api.patchTransaction).toHaveBeenCalledWith(9, {
      confirmed: true,
      splits: [
        { category_id: 1, amount_cents: -2000 },
        { category_id: 3, amount_cents: -1145 },
      ],
    })
  })

  it('says how to type an amount it cannot read', () => {
    open(waiting)
    const amount = screen.getByLabelText('Split part 1 amount')
    fireEvent.change(amount, { target: { value: '12,5,0' } })
    expect(amount).toBeInvalid()
    expect(amount).toHaveAccessibleDescription('Type the amount like 12,50 or 1.250,00.')
  })

  it('undoes a split into one category', async () => {
    open({ ...waiting, category_id: null, splits: [part(1, -2000), part(3, -1145)] })
    fireEvent.click(screen.getByRole('button', { name: 'Undo split' }))
    expect(screen.getByText('Pick one category for the whole payment')).toBeInTheDocument()
    pick('Fun')
    fireEvent.click(screen.getByRole('button', { name: 'Undo split' }))
    await waitFor(() =>
      expect(api.patchTransaction).toHaveBeenCalledWith(9, { splits: [], category_id: 3, confirmed: true }),
    )
  })
})

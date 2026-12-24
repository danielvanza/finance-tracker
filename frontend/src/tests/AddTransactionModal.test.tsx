import '@testing-library/jest-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import AddTransactionModal from '../components/AddTransactionModal'
import NoticeProvider from '../components/notice/NoticeProvider'
import AddHost from '../components/shell/AddHost'
import ReviewCard from '../components/ReviewCard'
import { api } from '../api'
import type { Category, Transaction } from '../types'

const categories: Category[] = [{ id: 1, name: 'Food - Essential', type: 'needs', sort_order: 1 }]

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(api, 'createTransaction').mockResolvedValue({} as Transaction)
})

describe('Add sheet', () => {
  it('saves with Enter in a field and closes', async () => {
    const onClose = vi.fn()
    render(<AddTransactionModal categories={categories} onClose={onClose} onSaved={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Bread' } })
    fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: '2.5' } })
    fireEvent.click(screen.getByRole('button', { name: /Select category/ }))
    fireEvent.click(await screen.findByRole('option', { name: /Food - Essential/ }))
    fireEvent.keyDown(screen.getByLabelText('Description'), { key: 'Enter' })
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(api.createTransaction).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['12,50', -1250],
    ['1.250', -125000],
  ])('reads %s the way the app writes amounts', async (typed, cents) => {
    render(<AddTransactionModal categories={categories} onClose={vi.fn()} onSaved={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Description'), 'Bread')
    await userEvent.type(screen.getByLabelText(/Amount/), typed)
    fireEvent.click(screen.getByRole('button', { name: /Select category/ }))
    fireEvent.click(await screen.findByRole('option', { name: /Food - Essential/ }))
    fireEvent.click(document.querySelector('.scrim')!)
    fireEvent.keyDown(screen.getByLabelText('Description'), { key: 'Enter' })
    await waitFor(() => expect(api.createTransaction).toHaveBeenCalled())
    expect(vi.mocked(api.createTransaction).mock.calls[0][0].amount_cents).toBe(cents)
  })

  it('says how to type an amount it cannot read', () => {
    render(<AddTransactionModal categories={categories} onClose={vi.fn()} onSaved={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Bread' } })
    fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: '12,505' } })
    fireEvent.keyDown(screen.getByLabelText('Description'), { key: 'Enter' })
    expect(screen.getByRole('alert')).toHaveTextContent('Type the amount like 12,50 or 1.250,00.')
  })
})

describe('Add sheet, again', () => {
  it('Save and add another keeps the sheet, date and clears amount and description', async () => {
    const onClose = vi.fn()
    render(<AddTransactionModal categories={categories} onClose={onClose} onSaved={vi.fn()} />)
    const date = (screen.getByLabelText('Date') as HTMLInputElement).value
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Bread' } })
    fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: '2.5' } })
    fireEvent.click(screen.getByRole('button', { name: /Select category/ }))
    fireEvent.click(await screen.findByRole('option', { name: /Food - Essential/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Save and add another' }))
    await waitFor(() => expect((screen.getByLabelText('Description') as HTMLInputElement).value).toBe(''))
    expect(onClose).not.toHaveBeenCalled()
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe(date)
    expect(document.activeElement).toBe(screen.getByLabelText('Description'))
  })
})

const twoTypes: Category[] = [
  ...categories,
  { id: 2, name: 'Clothing', type: 'wants', sort_order: 2 },
  { id: 3, name: 'Internal Transfer', type: 'exclude', sort_order: 3 },
]
const picked = () => screen.getByRole('button', { name: /^Category/ })

describe('Add sheet, what it fills in and what it asks for', () => {
  it('picks no category when the type changes, keeps one that fits, and fills in the only transfer', async () => {
    render(<AddTransactionModal categories={twoTypes} onClose={vi.fn()} onSaved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Refund' }))
    fireEvent.click(screen.getByRole('button', { name: 'Expense' }))
    expect(picked()).toHaveTextContent('Select category')
    fireEvent.click(picked())
    fireEvent.click(await screen.findByRole('option', { name: /Clothing/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Refund' }))
    expect(picked()).toHaveTextContent('Clothing')
    fireEvent.click(screen.getByRole('button', { name: 'Transfer' }))
    expect(picked()).toHaveTextContent('Internal Transfer')
    fireEvent.click(screen.getByRole('button', { name: 'Income' }))
    expect(picked()).toHaveTextContent('Select category')
  })

  it('marks and focuses the field that is missing something', () => {
    render(<AddTransactionModal categories={twoTypes} onClose={vi.fn()} onSaved={vi.fn()} />)
    const add = screen.getByRole('button', { name: 'Add payment' })
    const description = screen.getByLabelText('Description')
    const amount = screen.getByLabelText(/Amount/)
    fireEvent.click(add)
    expect(description).toHaveFocus()
    expect(description).toHaveAccessibleDescription('Say what it was for.')
    expect(description).toBeInvalid()
    fireEvent.change(description, { target: { value: 'Bread' } })
    fireEvent.change(amount, { target: { value: '1.250' } })
    expect(add).toHaveTextContent('Add €1.250,00')
    fireEvent.change(amount, { target: { value: '0' } })
    fireEvent.click(add)
    expect(amount).toHaveFocus()
    expect(amount).toHaveAccessibleDescription('Enter an amount above zero.')
    expect(description).toBeValid()
    fireEvent.change(amount, { target: { value: '2' } })
    fireEvent.click(add)
    expect(picked()).toHaveFocus()
    expect(screen.getByRole('alert')).toHaveTextContent('Pick a category.')
    expect(api.createTransaction).not.toHaveBeenCalled()
  })
})

describe('Add from any page', () => {
  it('says what was added, also with the sheet still open, and Undo removes it', async () => {
    const remove = vi.spyOn(api, 'deleteTransaction').mockResolvedValue({})
    vi.spyOn(api, 'getCategories').mockResolvedValue(categories)
    vi.mocked(api.createTransaction).mockResolvedValue({
      id: 9,
      description: 'Bread',
      amount_cents: -250,
      category_name: 'Food - Essential',
    } as Transaction)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <NoticeProvider>
          <AddHost open onClose={vi.fn()} />
        </NoticeProvider>
      </QueryClientProvider>,
    )
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Bread' } })
    fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: '2,50' } })
    fireEvent.click(picked())
    fireEvent.click(await screen.findByRole('option', { name: /Food - Essential/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Save and add another' }))
    expect(await screen.findByText('Added · Bread · -€2,50 · Food - Essential')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('Undone.')).toBeInTheDocument()
    expect(remove).toHaveBeenCalledWith(9)
  })
})

test('a review card with no likely answers asked to focus puts focus on its category control', () => {
  const tx: Transaction = {
    id: 1,
    date: '2026-03-12',
    amount_cents: -100,
    description: 'Shop',
    source: 'ing',
    category_id: null,
    category_name: null,
    confirmed: false,
    categorised_by: null,
    ai_confidence: null,
    is_refund: false,
    set_aside_id: null,
    set_aside_name: null,
    splits: [],
  }
  render(<ReviewCard transaction={tx} categories={categories} onConfirm={vi.fn()} onSkip={vi.fn()} focusFirst />)
  expect(document.activeElement).toBe(screen.getByRole('button', { name: /Select category/ }))
})

import '@testing-library/jest-dom'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { Card, Message } from 'bot-kit/client'
import type { RendererProps } from 'bot-kit/bubble'
import { CardExtras, ImportDone, Reminder } from '../chat/kinds'

describe('Reminder message kind', () => {
  it('shows the household\'s words after "Reminder:"', () => {
    const message = {
      id: 5,
      kind: 'reminder',
      role: 'assistant',
      text: 'Move money to savings',
      payload: { reminder_id: 1 },
    } as unknown as Message
    render(<Reminder {...({ message } as unknown as Parameters<typeof Reminder>[0])} />)
    expect(screen.getByText('Reminder: Move money to savings')).toBeTruthy()
  })
})

const imported = (doubtful: number, uncategorised: number) => {
  const payload = { imported: 3, skipped: 0, by_rule: 1, by_ai: 0, doubtful, uncategorised }
  render(<MemoryRouter>{ImportDone({ message: { payload } } as unknown as RendererProps)}</MemoryRouter>)
}

describe('An import in the chat', () => {
  it.each([
    [1, 1, 'Sort 2 payments'],
    [0, 1, 'Sort 1 payment'],
  ])('with %i doubtful and %i unknown ends in "%s"', (doubtful, unknown, words) => {
    imported(doubtful, unknown)
    expect(screen.getByRole('link', { name: words })).toHaveAttribute('href', '/transactions?review=1')
  })

  it('has no link when nothing waits', () => {
    imported(0, 0)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})

const reviewed = (after: string) => ({ label: 'Reviewed', before: after === 'Yes' ? 'No' : 'Yes', after })
const card = (over: object) => over as unknown as Card
const message = (payload: object) => ({ payload }) as unknown as Message

describe('A card in the chat', () => {
  it('lists every payment without the word Reviewed', () => {
    const changes = [
      { title: 'Jumbo', fields: [{ label: 'Category', before: 'None', after: 'Clothing' }, reviewed('Yes')] },
      { title: 'Lidl', fields: [reviewed('Yes')] },
      { title: 'Bol', fields: [reviewed('No')] },
    ]
    const data = { summed_up: true, payments: 3, rows: 3, changes }
    render(<CardExtras card={card({ status: 'open', data })} message={message({})} />)
    expect(screen.getByText('Show all 3 payments')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'JumboCategory: None → Clothing',
      'LidlConfirmed as it stands',
      'BolBack to sort',
    ])
  })

  it('counts changes when they are not payments', () => {
    const changes = [1, 2].map((n) => ({ title: `Rule ${n}`, fields: [] }))
    render(
      <CardExtras
        card={card({ status: 'open', data: { summed_up: true, payments: 0, changes } })}
        message={message({})}
      />,
    )
    expect(screen.getByText('Show all 2 changes')).toBeInTheDocument()
  })

  it('says when it was undone since', () => {
    const applied = card({ status: 'applied', result: {} })
    const { rerender } = render(<CardExtras card={applied} message={message({})} />)
    expect(screen.queryByText('Undone since.')).not.toBeInTheDocument()
    rerender(<CardExtras card={applied} message={message({ undone: true })} />)
    expect(screen.getByText('Undone since.')).toBeInTheDocument()
  })
})

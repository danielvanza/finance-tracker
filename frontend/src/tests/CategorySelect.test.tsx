import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CategorySelect from '../components/CategorySelect'
import type { Category } from '../types'

const NAMES = ['Utilities', 'Insurance', 'Transport', 'Groceries', 'Eating out', 'Clothing', 'Holiday']
const categories: Category[] = NAMES.map((name, i) => ({ id: i + 1, name, type: 'needs', sort_order: i }))

function Picker({ all, start = null, few }: { all?: string; start?: number | null; few?: boolean }) {
  const [value, setValue] = useState<number | null>(start)
  const list = few ? categories.slice(0, 3) : categories
  return (
    <>
      <span id="lab">Category</span>
      <CategorySelect categories={list} value={value} onChange={setValue} allLabel={all} labelledBy="lab" />
    </>
  )
}

const trigger = () => screen.getByRole('button', { name: /^Category/u })
const fine = (matches: boolean) => {
  window.matchMedia = ((media: string) => ({ matches, media })) as typeof window.matchMedia
}
const old = window.matchMedia

beforeEach(() => fine(true))
afterEach(() => {
  window.matchMedia = old
})

describe('CategorySelect', () => {
  it('takes typing the first time it opens, picks with Enter and gives focus back', async () => {
    const letters = vi.fn<(e: KeyboardEvent) => void>()
    window.addEventListener('keydown', letters)
    render(<Picker />)
    await userEvent.click(trigger())
    const search = screen.getByRole('combobox', { name: 'Search categories' })
    expect(search).toHaveFocus()
    await userEvent.keyboard('in')
    expect(letters).not.toHaveBeenCalled()
    expect(search.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'Insurance' }).id)
    await userEvent.keyboard('{Enter}')
    expect(trigger()).toHaveAccessibleName('Category Insurance')
    expect(trigger()).toHaveFocus()
    window.removeEventListener('keydown', letters)
  })

  it('gives focus back on Escape, and stops there so a sheet around it stays open', async () => {
    const escape = vi.fn<(e: KeyboardEvent) => void>()
    document.addEventListener('keydown', escape)
    render(<Picker few />)
    await userEvent.click(trigger())
    expect(screen.getByRole('listbox', { name: 'Categories' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(trigger()).toHaveFocus()
    expect(escape.mock.calls.at(-1)?.[0].defaultPrevented).toBe(true)
    document.removeEventListener('keydown', escape)
  })

  it('leaves the search field alone on a phone, so its keyboard stays down', async () => {
    fine(false)
    render(<Picker />)
    await userEvent.click(trigger())
    expect(screen.getByRole('listbox')).toHaveFocus()
  })

  it('clears with the first row, and by picking the chosen one again', async () => {
    render(<Picker all="All categories" start={2} />)
    await userEvent.click(trigger())
    await userEvent.click(screen.getByRole('option', { name: 'All categories' }))
    expect(trigger()).toHaveAccessibleName('Category Select category…')
    await userEvent.click(trigger())
    await userEvent.click(screen.getByRole('option', { name: 'Insurance' }))
    await userEvent.click(trigger())
    await userEvent.click(screen.getByRole('option', { name: 'Insurance' }))
    expect(trigger()).toHaveAccessibleName('Category Select category…')
  })
})

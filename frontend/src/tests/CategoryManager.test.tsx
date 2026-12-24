import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import CategoryManager from '../components/CategoryManager'
import { ApiError } from '../api'

const mockCategories = [
  { id: 1, name: 'Food - Essential', type: 'needs', sort_order: 1 },
  { id: 2, name: 'Utilities', type: 'needs', sort_order: 2 },
  { id: 3, name: 'Recreation & Entertainment', type: 'wants', sort_order: 8 },
]

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>()
  return {
    ...actual,
    api: {
      ...actual.api,
      getCategories: vi.fn(() => Promise.resolve(mockCategories)),
      createCategory: vi.fn(() => Promise.resolve({ id: 4, name: 'Pet Care', type: 'needs', sort_order: 3 })),
      patchCategory: vi.fn(() => Promise.resolve({ id: 1, name: 'Groceries', type: 'needs', sort_order: 1 })),
      deleteCategory: vi.fn(() => Promise.resolve({ deleted: 1 })),
      reorderCategories: vi.fn(() => Promise.resolve([])),
    },
  }
})

function renderWithClient(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const names = () => screen.getAllByRole('button', { name: /^Move .* up$/ }).map((b) => b.getAttribute('aria-label'))

describe('CategoryManager', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders categories grouped by type with correct labels', async () => {
    renderWithClient(<CategoryManager />)
    expect(await screen.findByRole('heading', { name: 'Needs' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Wants' })).toBeTruthy()
    expect(screen.getByDisplayValue('Food - Essential')).toBeTruthy()
    expect(screen.getByDisplayValue('Utilities')).toBeTruthy()
    expect(screen.getByDisplayValue('Recreation & Entertainment')).toBeTruthy()
  })

  it('adds a category: fills form, submits, calls api and resets', async () => {
    const { api } = await import('../api')
    renderWithClient(<CategoryManager />)
    await screen.findByRole('heading', { name: 'Needs' })

    fireEvent.click(screen.getByText('Add category'))
    fireEvent.change(screen.getByPlaceholderText('e.g. Pet Care'), { target: { value: 'Pet Care' } })
    fireEvent.click(screen.getByText('Add category'))

    await waitFor(() => {
      expect(api.createCategory).toHaveBeenCalledWith({ name: 'Pet Care', type: 'needs' })
    })
    await waitFor(() => {
      expect(screen.queryByPlaceholderText('e.g. Pet Care')).not.toBeInTheDocument()
    })
  })

  it('shows an inline error and does not call the API when name is blank', async () => {
    const { api } = await import('../api')
    renderWithClient(<CategoryManager />)
    await screen.findByRole('heading', { name: 'Needs' })

    fireEvent.click(screen.getByText('Add category'))
    fireEvent.click(screen.getByText('Add category'))

    expect(await screen.findByText('Give the category a name.')).toBeTruthy()
    expect(api.createCategory).not.toHaveBeenCalled()
  })

  it('renames a category: edits the name input, blurs, calls patchCategory with {name}', async () => {
    const { api } = await import('../api')
    renderWithClient(<CategoryManager />)
    const input = await screen.findByDisplayValue('Food - Essential')
    fireEvent.change(input, { target: { value: 'Groceries' } })
    fireEvent.blur(input)

    await waitFor(() => {
      expect(api.patchCategory).toHaveBeenCalledWith(1, { name: 'Groceries' })
    })
  })

  it('shows the server duplicate-name error inline when patchCategory rejects', async () => {
    const { api } = await import('../api')
    vi.mocked(api.patchCategory).mockRejectedValueOnce(
      new ApiError(409, "'Utilities' already exists", "'Utilities' already exists"),
    )
    renderWithClient(<CategoryManager />)
    const input = await screen.findByDisplayValue('Food - Essential')
    fireEvent.change(input, { target: { value: 'Utilities' } })
    fireEvent.blur(input)

    expect(await screen.findByText(/'Utilities' already exists/)).toBeTruthy()
    expect(input).toHaveValue('Food - Essential')
  })

  it('shows the server duplicate-name error inline when createCategory rejects', async () => {
    const { api } = await import('../api')
    vi.mocked(api.createCategory).mockRejectedValueOnce(
      new ApiError(409, "'Utilities' already exists", "'Utilities' already exists"),
    )
    renderWithClient(<CategoryManager />)
    await screen.findByRole('heading', { name: 'Needs' })

    fireEvent.click(screen.getByText('Add category'))
    fireEvent.change(screen.getByPlaceholderText('e.g. Pet Care'), { target: { value: 'Utilities' } })
    fireEvent.click(screen.getByText('Add category'))

    expect(await screen.findByText(/'Utilities' already exists/)).toBeTruthy()
  })

  it('deletes a category when confirm is accepted', async () => {
    const { api } = await import('../api')
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderWithClient(<CategoryManager />)
    await screen.findByDisplayValue('Food - Essential')

    fireEvent.click(screen.getByLabelText('Delete Food - Essential'))

    await waitFor(() => {
      expect(api.deleteCategory).toHaveBeenCalledWith(1)
    })
  })

  it('does not call deleteCategory when confirm is declined', async () => {
    const { api } = await import('../api')
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderWithClient(<CategoryManager />)
    await screen.findByDisplayValue('Food - Essential')

    fireEvent.click(screen.getByLabelText('Delete Food - Essential'))

    expect(api.deleteCategory).not.toHaveBeenCalled()
  })

  it('shows the server in-use error inline when deleteCategory rejects', async () => {
    const { api } = await import('../api')
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(api.deleteCategory).mockRejectedValueOnce(
      new ApiError(
        422,
        "Cannot delete 'Food - Essential': in use by 3 transaction(s).",
        "Cannot delete 'Food - Essential': in use by 3 transaction(s).",
      ),
    )
    renderWithClient(<CategoryManager />)
    await screen.findByDisplayValue('Food - Essential')

    fireEvent.click(screen.getByLabelText('Delete Food - Essential'))

    expect(await screen.findByText(/Cannot delete 'Food - Essential'/)).toBeTruthy()
  })

  it('reorders within a group via drag-and-drop', async () => {
    const { api } = await import('../api')
    renderWithClient(<CategoryManager />)
    const draggedInput = await screen.findByDisplayValue('Utilities')
    const targetInput = screen.getByDisplayValue('Food - Essential')

    const dataTransfer = {}
    fireEvent.dragStart(draggedInput.closest('div')!, { dataTransfer })
    fireEvent.dragOver(targetInput.closest('div')!, { dataTransfer })
    fireEvent.drop(targetInput.closest('div')!, { dataTransfer })

    await waitFor(() => {
      expect(api.reorderCategories).toHaveBeenCalledWith([2, 1])
    })
  })

  it('moves a category with the arrows, and keeps the order that was there when saving fails', async () => {
    const { api } = await import('../api')
    renderWithClient(<CategoryManager />)
    fireEvent.click(await screen.findByRole('button', { name: 'Change the order' }))
    fireEvent.click(screen.getByRole('button', { name: 'Move Food - Essential up' }))
    expect(api.reorderCategories).not.toHaveBeenCalled()
    vi.mocked(api.reorderCategories).mockRejectedValueOnce(new ApiError(500, 'Broken', null))
    fireEvent.click(screen.getByRole('button', { name: 'Move Food - Essential down' }))
    await waitFor(() => expect(api.reorderCategories).toHaveBeenCalledWith([2, 1]))
    await waitFor(() => expect(names()[0]).toBe('Move Food - Essential up'))
  })

  it('changes what a used category counts as only after a yes', async () => {
    const { api } = await import('../api')
    const inUse = new ApiError(409, 'In use', null)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    vi.mocked(api.patchCategory).mockRejectedValueOnce(inUse).mockRejectedValueOnce(inUse)
    renderWithClient(<CategoryManager />)
    const kind = await screen.findByLabelText('Utilities counts as')
    fireEvent.change(kind, { target: { value: 'wants' } })
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))
    expect(api.patchCategory).toHaveBeenCalledTimes(1)
    confirm.mockReturnValue(true)
    fireEvent.change(kind, { target: { value: 'wants' } })
    await waitFor(() => expect(api.patchCategory).toHaveBeenLastCalledWith(2, { type: 'wants', force: true }))
  })

  it('adds a category once when the button is pressed twice', async () => {
    const { api } = await import('../api')
    renderWithClient(<CategoryManager />)
    fireEvent.click(await screen.findByText('Add category'))
    fireEvent.change(screen.getByPlaceholderText('e.g. Pet Care'), { target: { value: 'Pet Care' } })
    const add = screen.getByText('Add category')
    fireEvent.click(add)
    fireEvent.click(add)
    await waitFor(() => expect(screen.queryByPlaceholderText('e.g. Pet Care')).not.toBeInTheDocument())
    expect(api.createCategory).toHaveBeenCalledTimes(1)
  })
})

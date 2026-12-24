import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Import from '../pages/Import'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ApiError, api } from '../api'
import { vi } from 'vitest'

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>()
  return {
    ...actual,
    api: {
      ...actual.api,
      previewImport: vi.fn(),
      confirmImport: vi.fn(),
      getPace: vi.fn(() => Promise.resolve({ last_import_by_bank: [] })),
    },
  }
})

const wrap = (ui: React.ReactElement) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )

test('asks for an ING file and offers no choice of bank', async () => {
  wrap(<Import />)
  expect(await screen.findByLabelText(/ING file/i)).toBeInTheDocument()
  expect(screen.queryByText(/Choose the bank/)).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^ING/ })).not.toBeInTheDocument()
})

test('shows preview button after file selected', async () => {
  wrap(<Import />)
  const input = await screen.findByLabelText(/ING file/i)
  const file = new File(['test'], 'test.csv', { type: 'text/csv' })
  fireEvent.change(input, { target: { files: [file] } })
  expect(screen.getByRole('button', { name: /preview/i })).toBeInTheDocument()
})

describe('failed preview', () => {
  it('renders an inline error banner with the detail in plain words', async () => {
    vi.mocked(api.previewImport).mockRejectedValueOnce(
      new ApiError(500, 'Unrecognised date column', 'Unrecognised date column'),
    )
    const user = userEvent.setup()
    wrap(<Import />)
    fireEvent.change(await screen.findByLabelText(/ING file/i), {
      target: { files: [new File(['x'], 'bad.csv', { type: 'text/csv' })] },
    })
    await user.click(screen.getByRole('button', { name: /preview/i }))
    const banner = await screen.findByRole('alert')
    expect(banner).not.toHaveTextContent(/Server error/)
    expect(banner).toHaveTextContent(/Unrecognised date column/)
    expect(screen.queryByRole('button', { name: /preview/i })).toBeEnabled()
    vi.mocked(api.previewImport).mockReset()
  })

  it('renders friendly text for network failure (status 0)', async () => {
    vi.mocked(api.previewImport).mockRejectedValueOnce(new ApiError(0, 'Network error', null))
    const user = userEvent.setup()
    wrap(<Import />)
    fireEvent.change(await screen.findByLabelText(/ING file/i), {
      target: { files: [new File(['x'], 'bad.csv', { type: 'text/csv' })] },
    })
    await user.click(screen.getByRole('button', { name: /preview/i }))
    const banner = await screen.findByRole('alert')
    expect(banner).toHaveTextContent(/can't reach the app/i)
    vi.mocked(api.previewImport).mockReset()
  })
})

describe('a file that cannot be used', () => {
  it('is let go when the app refuses it, with its name and the reason', async () => {
    vi.mocked(api.previewImport).mockRejectedValueOnce(
      new ApiError(422, 'It has no columns of an ING export.', 'It has no columns of an ING export.'),
    )
    const user = userEvent.setup()
    wrap(<Import />)
    fireEvent.change(await screen.findByLabelText(/ING file/i), {
      target: { files: [new File(['x'], 'photos.csv', { type: 'text/csv' })] },
    })
    await user.click(screen.getByRole('button', { name: /preview/i }))
    const banner = await screen.findByRole('alert')
    expect(banner).toHaveTextContent("photos.csv can't be used")
    expect(banner).toHaveTextContent('It has no columns of an ING export.')
    expect(screen.getByText('Choose a file')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /preview/i })).not.toBeInTheDocument()
  })

  it('says a dropped file is not a CSV file', async () => {
    wrap(<Import />)
    await screen.findByLabelText(/ING file/i)
    fireEvent.drop(window, { dataTransfer: { types: ['Files'], files: [new File(['x'], 'statement.pdf')] } })
    expect(await screen.findByRole('alert')).toHaveTextContent("statement.pdf can't be used")
  })
})

const importFile = async (result: Partial<import('../types').ImportConfirmResponse>) => {
  vi.mocked(api.previewImport).mockResolvedValueOnce({
    rows: [
      {
        date: '2026-11-09',
        amount_cents: -2340,
        description: 'Albert Heijn',
        source: 'ing',
        import_hash: 'h1',
        duplicate: false,
      },
    ],
    total: 1,
    duplicates: 0,
  })
  vi.mocked(api.confirmImport).mockResolvedValueOnce({
    imported: 1,
    skipped_duplicates: 0,
    categorised_by_rule: 0,
    categorised_by_ai: 0,
    doubtful: 0,
    uncategorised: 0,
    ...result,
  })
  const user = userEvent.setup()
  wrap(<Import />)
  fireEvent.change(await screen.findByLabelText(/ING file/i), {
    target: { files: [new File(['x'], 'ok.csv', { type: 'text/csv' })] },
  })
  await user.click(screen.getByRole('button', { name: /preview/i }))
  await user.click(await screen.findByRole('button', { name: /import 1 new payment/i }))
}

describe('after a successful import', () => {
  it('links to transactions when some wait for an answer', async () => {
    await importFile({ doubtful: 2, uncategorised: 1 })
    expect(await screen.findByRole('link', { name: 'Sort 3 payments' })).toHaveAttribute(
      'href',
      '/transactions?review=1',
    )
  })

  it('links to the month when everything was sorted, by rules or because Claude was sure', async () => {
    await importFile({ categorised_by_ai: 1 })
    expect(await screen.findByRole('link', { name: 'See Overview' })).toHaveAttribute('href', '/')
  })

  it('keeps the file and the payments when the import does not finish', async () => {
    vi.mocked(api.confirmImport).mockRejectedValueOnce(new ApiError(0, 'Network error', null))
    await importFile({})
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /The import didn't finish.*You can press Import again: payments that are already in are skipped\./,
    )
    expect(screen.getByRole('button', { name: 'Import 1 new payment' })).toBeEnabled()
    vi.mocked(api.confirmImport).mockReset()
  })
})

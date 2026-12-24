import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import NoticeProvider from '../components/notice/NoticeProvider'
import GoalsSection from '../components/goals/GoalsSection'
import type { goalsApi } from '../components/goals/api'
import { goal, response } from './goalsData'

const mocks = vi.hoisted(() => ({
  getGoals: vi.fn<typeof goalsApi.getGoals>(),
  putGoals: vi.fn<typeof goalsApi.putGoals>(),
}))
vi.mock('../components/goals/api', () => ({ goalsApi: mocks }))

const sentNames = (call: number) => mocks.putGoals.mock.calls[call][0].map((g) => g.name)

function renderSection() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <NoticeProvider>
          <GoalsSection />
        </NoticeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const HOLIDAY = { name: /Holiday, Portugal/u }

beforeEach(() => {
  vi.resetAllMocks()
  mocks.putGoals.mockResolvedValue(response([]))
})

describe('removing a goal', () => {
  it('removes a goal, says so, and Undo puts it back in its place with its start', async () => {
    const buffer = goal({ name: 'Buffer', category_id: 14 })
    mocks.getGoals.mockResolvedValue(response([goal(), buffer]))
    mocks.putGoals.mockImplementationOnce(() => {
      mocks.getGoals.mockResolvedValue(response([buffer]))
      return Promise.resolve(response([buffer]))
    })
    mocks.putGoals.mockImplementationOnce(() => Promise.resolve(response([goal(), buffer])))
    renderSection()
    fireEvent.click(await screen.findByRole('button', HOLIDAY))
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('Holiday, Portugal removed.')).toBeInTheDocument()
    expect(sentNames(0)).toEqual(['Buffer'])
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Add a goal' })).toHaveFocus()

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('button', HOLIDAY)).toBeInTheDocument()
    expect(sentNames(1)).toEqual(['Holiday, Portugal', 'Buffer'])
    expect(mocks.putGoals.mock.calls[1][0][0]).toMatchObject({ started: '2026-08-01', start_cents: 40000 })
  })
})

describe('a goal that the other person changed', () => {
  it('keeps what the other person changed since the page loaded', async () => {
    mocks.getGoals.mockResolvedValueOnce(response([goal()]))
    mocks.getGoals.mockResolvedValue(response([goal(), goal({ name: 'New roof', category_id: 14 })]))
    renderSection()
    fireEvent.click(await screen.findByRole('button', HOLIDAY))
    fireEvent.change(screen.getByLabelText('Target (€)'), { target: { value: '3500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(mocks.putGoals).toHaveBeenCalled())
    expect(sentNames(0)).toEqual(['Holiday, Portugal', 'New roof'])
  })

  it('says so when the goal being edited was removed in the meantime', async () => {
    mocks.getGoals.mockResolvedValueOnce(response([goal()]))
    mocks.getGoals.mockResolvedValue(response([]))
    renderSection()
    fireEvent.click(await screen.findByRole('button', HOLIDAY))
    fireEvent.change(screen.getByLabelText('Target (€)'), { target: { value: '3500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent(
      'This goal was removed in the meantime.',
    )
    expect(mocks.putGoals).not.toHaveBeenCalled()
  })
})

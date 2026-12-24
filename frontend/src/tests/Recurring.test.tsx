import '@testing-library/jest-dom'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import NoticeProvider from '../components/notice/NoticeProvider'
import RecurringLink from '../components/recurring/RecurringLink'
import RecurringSheet from '../components/recurring/RecurringSheet'
import type { Recurring, RecurringItem } from '../components/recurring/types'

const item = (
  over: Partial<RecurringItem> & Pick<RecurringItem, 'key' | 'name' | 'amount_cents' | 'last_date' | 'state'>,
): RecurringItem => ({
  category_name: 'Utilities',
  category_type: 'needs',
  cadence: 'monthly',
  next_date: null,
  remaining: 0,
  price_change: null,
  history: over.last_date ? [{ date: over.last_date, amount_cents: over.amount_cents }] : [],
  ...over,
})

const mortgage = item({
  key: 'hypotheek ing',
  name: 'Hypotheek ING',
  amount_cents: 185000,
  last_date: '2026-10-26',
  next_date: '2026-11-26',
  state: 'paid',
})
const energy = item({
  key: 'vattenfall energie',
  name: 'Vattenfall energie',
  amount_cents: 9250,
  last_date: '2026-10-27',
  next_date: '2026-11-27',
  state: 'paid',
})
const insurance = item({
  key: 'zilveren kruis',
  name: 'Zilveren Kruis zorgverzekering',
  amount_cents: 13400,
  last_date: '2026-10-28',
  next_date: '2026-11-28',
  state: 'paid',
})
const netflix = item({
  key: 'netflix',
  name: 'Netflix',
  amount_cents: 1999,
  last_date: '2026-11-01',
  next_date: '2026-12-01',
  state: 'paid',
  price_change: { from_cents: 1799, to_cents: 1999 },
  history: [
    { date: '2026-11-01', amount_cents: 1999 },
    { date: '2026-10-01', amount_cents: 1799 },
    { date: '2026-09-01', amount_cents: 1799 },
    { date: '2026-08-01', amount_cents: 1799 },
  ],
})
const ziggo = item({
  key: 'ziggo internet',
  name: 'Ziggo internet',
  amount_cents: 4500,
  last_date: '2026-10-12',
  next_date: '2026-11-12',
  state: 'due',
  remaining: 1,
})
const basicFit = item({
  key: 'basic-fit abonnement',
  name: 'Basic-Fit abonnement',
  amount_cents: 2999,
  last_date: '2026-10-15',
  next_date: '2026-11-15',
  state: 'due',
  remaining: 1,
})
const disney = item({
  key: 'disney plus',
  name: 'Disney Plus',
  amount_cents: 1199,
  last_date: '2026-08-28',
  state: 'stopped',
  category_type: 'wants',
})

const base: Recurring = {
  month: '2026-11',
  start_date: '2026-10-24',
  end_date: '2026-11-23',
  today: '2026-11-09',
  data_through: '2026-11-08',
  status: 'ok',
  due_cents: 0,
  expected_cents: 0,
  items: [],
}

const normal: Recurring = {
  ...base,
  due_cents: 7499,
  items: [ziggo, basicFit, mortgage, energy, insurance, netflix, disney],
}
const quiet: Recurring = { ...base, items: [mortgage, energy, insurance, netflix] }
const gap: Recurring = {
  ...base,
  status: 'gap',
  data_through: '2026-10-28',
  expected_cents: 4500,
  items: [{ ...ziggo, state: 'expected' }, mortgage, disney],
}
const none: Recurring = { ...base, status: 'none', items: [] }

const show = (data = normal, onClose = vi.fn()) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RecurringSheet data={data} onClose={onClose} />
    </QueryClientProvider>,
  )
  return onClose
}

describe('RecurringSheet', () => {
  it('says what is still to pay, then the groups', () => {
    show()
    const dialog = screen.getByRole('dialog', { name: 'Fixed bills' })
    expect(within(dialog).getByText('€75 in fixed bills to pay')).toBeInTheDocument()
    expect(
      within(dialog).getByText('Two payments before 23 Nov. Every other fixed bill this month is already paid.'),
    ).toBeInTheDocument()
    expect(
      within(dialog)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(['Still to pay', 'Paid this month', 'Stopped?'])
    expect(within(dialog).getByRole('button', { name: /Ziggo internet/ })).toHaveTextContent(
      '12 Nov · in 3 days · monthly',
    )
    expect(within(dialog).getByRole('button', { name: /Ziggo internet/ })).toHaveTextContent('€45,00')
  })

  it('flags a price rise and opens a row to the last payments', async () => {
    show()
    const row = screen.getByRole('button', { name: /Netflix/ })
    expect(row).toHaveTextContent('Paid 1 Nov')
    expect(row).toHaveTextContent('Up €2,00')
    expect(row).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(row)
    expect(row).toHaveAttribute('aria-expanded', 'true')
    const history = screen.getByRole('region', { name: 'Last payments, Netflix' })
    expect(
      within(history)
        .getAllByText(/€/)
        .map((e) => e.textContent),
    ).toEqual(['€19,99', '€17,99', '€17,99', '€17,99'])
    await userEvent.click(row)
    expect(screen.queryByRole('region', { name: 'Last payments, Netflix' })).toBeNull()
  })

  it('names the first payments of next month and what has stopped', () => {
    show()
    expect(
      screen.getByText(
        /From 24 Nov: Hypotheek ING, Vattenfall energie and Zilveren Kruis zorgverzekering, €2\.077 in three days\./,
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Disney Plus/ })).toHaveTextContent('Last paid 28 Aug')
  })

  it('says so when nothing more is to pay', () => {
    show(quiet)
    expect(screen.getByText('Nothing more to pay')).toBeInTheDocument()
    expect(screen.getByText('Every fixed bill due before 23 Nov is already paid.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Still to pay' })).toBeNull()
  })

  it('never says missed when bank files stop short', () => {
    show(gap)
    expect(screen.getByText("Can't tell yet")).toBeInTheDocument()
    expect(screen.getByText(/Bank files stop on 28 Oct/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Ziggo internet/ })).toHaveTextContent('Expected 12 Nov')
    expect(screen.getByRole('heading', { name: 'Paid up to 28 Oct' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Stopped?' })).toBeNull()
    expect(screen.queryByText(/bills to pay/)).toBeNull()
    expect(document.body.textContent).not.toMatch(/missed|late|overdue/i)
  })

  it('explains an empty answer', () => {
    show(none)
    expect(screen.getByText('Nothing repeating yet')).toBeInTheDocument()
    expect(screen.getByText(/once the same one has come in three times/)).toBeInTheDocument()
    expect(screen.queryAllByRole('heading', { level: 3 })).toHaveLength(0)
  })

  it('says when a payment was due and has not been seen', () => {
    const late = { ...normal, items: [{ ...normal.items[0], next_date: '2026-11-05' }] }
    show(late)
    expect(screen.getByRole('button', { name: /Ziggo internet/ })).toHaveTextContent('Was due 5 Nov')
  })

  it('marks a bill added by hand, also one with no payment yet', () => {
    const gym = item({
      key: 'added-1',
      name: 'Sportschool',
      amount_cents: 4000,
      last_date: null,
      next_date: '2026-11-15',
      state: 'due',
      remaining: 1,
      added: true,
    })
    show({ ...base, due_cents: 4000, items: [gym, { ...gym, key: 'added-2', name: 'Bike lease', state: 'ignored' }] })
    expect(screen.getByRole('button', { name: /Sportschool/ })).toHaveTextContent(
      '15 Nov · in 6 days · monthly · added by hand',
    )
    expect(screen.getByRole('button', { name: /Bike lease/ })).toHaveTextContent(
      'Added by hand · monthly · not counted',
    )
  })

  it('lists a bill that is due in a later month', () => {
    const boiler = item({
      key: 'added-3',
      name: 'Boiler service',
      amount_cents: 12000,
      last_date: null,
      next_date: '2027-03-05',
      state: 'later',
      cadence: 'yearly',
      added: true,
    })
    show({ ...base, items: [mortgage, boiler] })
    expect(screen.getByRole('heading', { name: 'Later' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Boiler service/ })).toHaveTextContent('5 Mar · yearly · added by hand')
  })

  it('closes with the button, the scrim and Escape, and starts on the close button', async () => {
    const onClose = show()
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await userEvent.keyboard('{Escape}')
    await userEvent.click(document.querySelector('.scrim')!)
    expect(onClose).toHaveBeenCalledTimes(3)
    await userEvent.click(screen.getByRole('dialog'))
    expect(onClose).toHaveBeenCalledTimes(3)
  })
})

const respond = (body: Recurring | number) => {
  const fetchMock = vi.fn(() =>
    Promise.resolve(
      typeof body === 'number'
        ? new Response('{}', { status: body })
        : new Response(JSON.stringify(body), { status: 200 }),
    ),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function Address() {
  return <output data-testid="address">{useLocation().search}</output>
}

const showLink = (at = '/') => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[at]}>
        <NoticeProvider>
          <RecurringLink month="2026-11" />
          <Address />
        </NoticeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('RecurringLink', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => vi.unstubAllGlobals())

  it('asks for its own month and counts the bills, without a second amount', async () => {
    const fetchMock = respond(normal)
    showLink()
    const link = await screen.findByRole('button', { name: /Fixed bills/ })
    expect(link).toHaveTextContent('2 to come, 4 paid this month')
    expect(link).not.toHaveTextContent('€')
    expect(link).toHaveClass('link-row')
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/api\/recurring\?month=2026-11$/), expect.anything())
  })

  it('opens the sheet when the address asks for it, also with the bank files behind', async () => {
    respond(gap)
    showLink('/?open=recurring')
    expect(await screen.findByRole('dialog', { name: 'Fixed bills' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('address')).toBeEmptyDOMElement())
  })

  it('leaves a bill out with a line and Undo, and says when that failed', async () => {
    const fetchMock = respond(normal)
    showLink('/?open=recurring')
    await userEvent.click(await screen.findByRole('button', { name: /Ziggo internet/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Not a fixed bill' }))
    expect(await screen.findByText('Ziggo internet no longer counts as a fixed bill.')).toBeInTheDocument()
    expect(screen.getByText('€75 in fixed bills to pay')).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/ignored\/ziggo%20internet$/),
      expect.objectContaining({ method: 'DELETE' }),
    )
    respond(500)
    await userEvent.click(screen.getByRole('button', { name: 'Not a fixed bill' }))
    expect(await screen.findByText(/^Ziggo internet still counts as a fixed bill\./)).toBeInTheDocument()
  })

  it('opens the sheet and gives focus back on close', async () => {
    respond(normal)
    showLink()
    const link = await screen.findByRole('button', { name: /Fixed bills/ })
    await userEvent.click(link)
    expect(screen.getByRole('dialog', { name: 'Fixed bills' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(link).toHaveFocus())
  })

  it('still opens the bills when the bank files are behind, as expected ones', async () => {
    respond(gap)
    showLink()
    const link = await screen.findByRole('button', { name: /Fixed bills/ })
    expect(link).toHaveTextContent('Expected, not confirmed')
    await userEvent.click(link)
    expect(screen.getByText("Can't tell yet")).toBeInTheDocument()
  })

  it('goes quiet when everything is paid', async () => {
    respond(quiet)
    showLink()
    const link = await screen.findByRole('button', { name: /Fixed bills/ })
    expect(link).toHaveTextContent('All 4 paid this month')
  })

  it.each([
    ['bank files behind and no bills', { ...gap, items: [] }],
    ['nothing repeating', none],
  ])('is hidden when %s', async (_n, data) => {
    const fetchMock = respond(data)
    showLink()
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('says so when the request fails, and tries again', async () => {
    respond(500)
    showLink()
    expect(await screen.findByText("Fixed bills didn't load.")).toBeInTheDocument()
    respond(normal)
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('2 to come, 4 paid this month')).toBeInTheDocument()
  })
})

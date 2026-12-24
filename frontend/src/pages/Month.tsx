import { useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { dayLabel } from '../dates'
import { formatEuros } from '../money'
import type { FreeToSpend, Pace } from '../types'
import { Amount } from './overview/Amount'
import { staleSince } from './overview/figures'
import MonthBar from './overview/MonthBar'
import NeedsYou from './overview/NeedsYou'
import PartFailed from './overview/PartFailed'
import StillToPay, { notSeen } from './overview/StillToPay'
import Groups from './overview/Groups'
import { aimsOf, shiftMonth } from '../components/budget/plan'
import ErrorBanner from '../components/ErrorBanner'
import { describeApiError } from '../components/apiError'
import RecurringLink from '../components/recurring/RecurringLink'
import { useCountBill } from '../components/recurring/useCountBill'
import ReportLink from '../components/reports/ReportLink'
import PaceLine from './month/PaceLine'
import Categories, { type KindFigures } from './month/Categories'
import { elapsedShare, paymentsByCategory, todayMark } from './month/projection'
import { plural } from '../plural'

const monthName = (label: string) =>
  new Date(`${label}-15T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

const eurosOrShort = (cents: number) => (cents < 0 ? `${formatEuros(-cents)} short` : formatEuros(cents))

function Sum({ lines, total }: { lines: Array<[string, string, string?]>; total: [string, string] }) {
  return (
    <dl>
      {lines.map(([name, amount, note]) => (
        <div key={name}>
          <dt>
            {name}
            {note && <small>{note}</small>}
          </dt>
          <dd>{amount}</dd>
        </div>
      ))}
      <div className="sum">
        <dt>{total[0]}</dt>
        <dd>{total[1]}</dd>
      </div>
    </dl>
  )
}

const nextDay = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`)
  d.setDate(d.getDate() + 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function Ledger({ p, free, daysToPayday }: { p: Pace; free: FreeToSpend; daysToPayday: number }) {
  const top = useRef<HTMLHeadingElement>(null)
  const { count, busy } = useCountBill()
  const e = formatEuros
  const end = p.end_date
  const moneyLines: Array<[string, string, string?]> = [['Money in so far', e(free.money_in_cents)]]
  if (free.income_expected_cents > 0) {
    moneyLines.push([
      'Still expected in',
      `+ ${e(free.income_expected_cents)}`,
      free.income_expected.map((i) => `${i.name}${i.next_date ? `, ${dayLabel(i.next_date)}` : ''}`).join(' · ') ||
        undefined,
    ])
  }
  moneyLines.push(
    ['Spent so far', `- ${e(free.spent_cents)}`],
    ['Saved so far', `- ${e(free.saved_cents + free.taken_from_savings_cents)}`],
  )
  if (free.taken_from_savings_cents > 0) {
    moneyLines.push(['Taken from savings', `+ ${e(free.taken_from_savings_cents)}`])
  }
  moneyLines.push(
    ['Fixed bills still to come', `- ${e(free.bills_cents)}`],
    ['Set aside this month', `- ${e(free.set_aside_cents)}`],
  )
  const planLines: Array<[string, string, string?]> = [
    ['Planned to spend this month', e(p.spendable_plan_cents)],
    ['Spent so far', `- ${e(free.spent_cents)}`],
    ['Fixed bills still to come', `- ${e(free.bills_cents)}`],
    ['Set aside this month', `- ${e(free.set_aside_cents)}`],
  ]
  const gap = free.free_cents - free.plan_free_cents
  const days = free.days_ahead
  const from = p.data_through ? nextDay(p.data_through) : null
  return (
    <details className="ov-how">
      <summary>How this is worked out</summary>
      <div className="ledger">
        <h2 ref={top} tabIndex={-1}>
          Free to spend
        </h2>
        <Sum lines={moneyLines} total={['Free to spend', eurosOrShort(free.free_cents)]} />
        {free.per_day_cents === null && <p>Nothing is free to spend this month.</p>}
        {free.per_day_cents !== null && daysToPayday > 1 && (
          <p>
            {e(free.free_cents)} over {plural(daysToPayday, 'day')}, today included = <b>{e(free.per_day_cents)}</b> a
            day.
          </p>
        )}
        {free.to_save_cents > 0 && (
          <p className="muted">
            The plan still wants {e(free.to_save_cents)} saved this month. That is not held back here.
          </p>
        )}
        {free.bills.length === 0 && free.set_asides.length === 0 && (
          <p className="muted">
            No fixed bills are still to come before {dayLabel(end)}, and nothing is set aside this month.
          </p>
        )}
        {free.bills.length > 0 && (
          <ul className="free-list" aria-label="Fixed bills still to come">
            {free.bills.map((bill) => (
              <li key={bill.key}>
                <span>
                  {bill.name}
                  <small>
                    {notSeen(bill, p.today) ?? (bill.next_date ? `Due ${dayLabel(bill.next_date)}` : 'No day known')} ·{' '}
                    {bill.category_name}
                    {bill.added ? ' · added by hand' : ''}
                  </small>
                </span>
                <span className="num">{e(bill.amount_cents)}</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => void count(bill, false, () => top.current?.focus({ preventScroll: true }))}
                  aria-label={`${bill.name} is not a fixed bill`}
                >
                  Not a fixed bill
                </button>
              </li>
            ))}
          </ul>
        )}
        {free.set_asides.length > 0 && (
          <ul className="free-list" aria-label="Set aside this month">
            {free.set_asides.map((bill) => (
              <li key={bill.id}>
                <span>
                  {bill.name}
                  <small>set aside this month</small>
                </span>
                <span className="num">{e(bill.monthly_cents)}</span>
              </li>
            ))}
          </ul>
        )}
        {p.spendable_plan_cents > 0 && (
          <>
            <h2>Against the plan</h2>
            <Sum
              lines={planLines}
              total={[
                free.plan_free_cents < 0 ? 'Over the plan' : 'Free in the plan',
                e(Math.abs(free.plan_free_cents)),
              ]}
            />
            {gap !== 0 && (
              <p>
                {gap > 0 ? (
                  <>The money leaves {e(gap)} more than the plan does: more comes in than the plan spends and saves.</>
                ) : (
                  <>The money leaves {e(-gap)} less than the plan does: the plan spends and saves more than comes in.</>
                )}
              </p>
            )}
            <h2>Average day</h2>
            {free.avg_day_cents === null ? (
              <p>Shows once five days of the month are over and have an ordinary day in them.</p>
            ) : (
              <p>
                {e(free.avg_day_spent_cents!)} over {free.avg_day_days} ordinary days = <b>{e(free.avg_day_cents)}</b>.
                Only finished days count, and days with a payment of a tenth of the plan or more, like rent, are left
                out.
              </p>
            )}
            <h2>If it goes on</h2>
            {free.month_end_cents !== null && free.avg_day_cents !== null ? (
              <p>
                {eurosOrShort(free.free_cents)} free to spend, less {e(free.avg_day_cents)} for{' '}
                {days === 1 ? 'the 1 day' : `each of the ${days} days`}
                {from && days > 0 ? (
                  <>
                    {' '}
                    the bank files don&apos;t show yet (
                    {from === end ? dayLabel(end) : `${dayLabel(from)} – ${dayLabel(end)}`})
                  </>
                ) : null}{' '}
                = <b>{eurosOrShort(free.month_end_cents)}</b>
                {free.month_end_cents < 0 ? ' on' : ' free on'} {dayLabel(end)}.
              </p>
            ) : (
              <p>Needs the average day.</p>
            )}
          </>
        )}
      </div>
    </details>
  )
}

const isNewMonth = (p: Pace) =>
  p.status === 'gap' && p.day_number !== null && p.day_number <= 3 && p.behind_months.length === 1

function Hero({ p }: { p: Pace }) {
  if (p.status === 'empty') {
    return (
      <div className="ov-hero-text">
        <h1 className="ov-unknown">No bank files yet</h1>
        <p className="ov-sub">Import a file from ING to see what is free to spend until payday.</p>
      </div>
    )
  }
  if (p.status === 'gap') {
    const last = p.last_import_by_bank
      .map((b) => b.last_date)
      .filter(Boolean)
      .sort()
      .pop()
    const current = p.month === p.current_month
    return (
      <div className="ov-hero-text">
        <h1 className="ov-unknown">Can&apos;t tell yet</h1>
        <p className="ov-sub">
          {isNewMonth(p)
            ? `A new month started on ${dayLabel(p.start_date)}. Import a bank file to see what is free to spend.`
            : current
              ? `The last bank file stops on ${dayLabel(last!)}, so this month has no payments in it yet.`
              : 'No bank files reach this month.'}
        </p>
      </div>
    )
  }
  if (p.free) {
    const f = p.free
    const days = p.days_left! + 1
    const short = f.free_cents < 0
    const stale = staleSince(p)
    const strip = [
      { name: 'In', cents: f.money_in_cents + f.income_expected_cents },
      { name: 'Spent', cents: f.spent_cents },
      { name: 'Saved', cents: f.saved_cents },
      { name: 'To pay', cents: f.bills_cents + f.set_aside_cents },
    ]
    const sub = short
      ? 'More goes out than comes in'
      : f.per_day_cents === null
        ? 'Nothing is left to spend'
        : days === 1
          ? null
          : `About ${formatEuros(f.per_day_cents)} a day`
    return (
      <div className="ov-hero-text">
        <p className="ov-label" data-tour="free">
          {short ? 'Short this month' : 'Free to spend'}
          {stale && `, as of ${dayLabel(stale)}`}
        </p>
        <h1 className={`ov-figure${short ? ' is-over' : ''}`} data-tour="free">
          <Amount cents={f.free_cents} count />
        </h1>
        {stale && (
          <p className="ov-note is-stale" data-tour="free">
            Payments after {dayLabel(stale)} are not in here yet.
          </p>
        )}
        {sub && (
          <p className="ov-sub" data-tour="free">
            {sub}
          </p>
        )}
        <p className={days === 1 && !sub ? 'ov-sub' : 'ov-note'} data-tour="free">
          {days === 1 ? 'Payday is tomorrow' : `${plural(days, 'day')} to payday, today included.`}
        </p>
        {p.spendable_plan_cents === 0 && (
          <p className="ov-note">
            No budget is set for this month yet. <Link to="/setup#budget">Set one in Plan</Link>
          </p>
        )}
        <dl
          className={`ov-strip${strip.some(({ cents }) => formatEuros(cents).length > 9) ? ' is-long' : ''}`}
          aria-label="What it is made of"
          data-tour="strip"
        >
          {strip.map(({ name, cents }) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{formatEuros(cents)}</dd>
            </div>
          ))}
        </dl>
      </div>
    )
  }
  if (p.spendable_plan_cents === 0) {
    return (
      <div className="ov-hero-text">
        <p className="ov-label">Spent</p>
        <h1 className="ov-figure">
          <Amount cents={p.spendable_actual_cents} count />
        </h1>
        <p className="ov-sub">No budget was set for this month.</p>
      </div>
    )
  }
  const over = p.spendable_actual_cents - p.spendable_plan_cents
  return (
    <div className="ov-hero-text">
      <p className="ov-label">{over > 0 ? 'Over the plan' : 'Under the plan'}</p>
      <h1 className={`ov-figure${over > 0 ? ' is-over' : ''}`}>
        <Amount cents={over} count />
      </h1>
      <p className="ov-sub">
        Spent {formatEuros(p.spendable_actual_cents)} of {formatEuros(p.spendable_plan_cents)} planned.
      </p>
    </div>
  )
}

function GapToFill({ p }: { p: Pace }) {
  const missing = p.newest_bank_date !== null && !isNewMonth(p)
  return (
    <div className="ov-card gap-list">
      <h2>{missing ? 'Gap to fill' : 'Bank data'}</h2>
      {missing && (
        <div>
          <span>Missing</span>
          <small>{dayLabel(nextDay(p.newest_bank_date!))} to today</small>
        </div>
      )}
      {p.last_import_by_bank.map((b) => (
        <div key={b.source}>
          <span>{b.source.toUpperCase()} bank data</span>
          <small>{b.last_date ? dayLabel(b.last_date) : 'no file yet'}</small>
        </div>
      ))}
    </div>
  )
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/u

export default function Month() {
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const asked = params.get('month') ?? ''
  const picked = MONTH.test(asked) ? asked : undefined

  const paceQuery = useQuery({
    queryKey: ['pace', picked ?? 'current'],
    queryFn: () => api.getPace(picked),
    placeholderData: keepPreviousData,
  })
  const p = paceQuery.data
  const month = p?.month
  const budgetQuery = useQuery({
    queryKey: ['budget', month],
    queryFn: () => api.getBudget(month!),
    enabled: !!month,
    placeholderData: keepPreviousData,
  })
  const rows = budgetQuery.data
  const categoriesQuery = useQuery({ queryKey: ['categories'], queryFn: api.getCategories })
  const categories = categoriesQuery.data
  const settingsQuery = useQuery({ queryKey: ['settings'], queryFn: api.getSettings })
  const aims = settingsQuery.data && aimsOf(settingsQuery.data.target_split)
  const paymentsQuery = useQuery({
    queryKey: ['transactions', { month, confirmed: 'true' }],
    queryFn: () => api.getTransactions({ month: month!, confirmed: 'true' }),
    enabled: p?.status === 'ok',
    placeholderData: keepPreviousData,
  })
  const ofMonth = [paceQuery, budgetQuery, paymentsQuery]
  const loadingMonth = ofMonth.some((q) => q.isPlaceholderData)
  const offline = ofMonth.some((q) => q.fetchStatus === 'paused' && (q.isPlaceholderData || !q.data)) && (
    <output className="ov-offline">No connection. This month loads when you are online again.</output>
  )

  const current = p?.current_month ?? qc.getQueryData<Pace>(['pace', 'current'])?.current_month
  const go = (to: string) => setParams(to === current ? {} : { month: to }, { replace: true })

  if (!p || !month) {
    return (
      <>
        {picked && <MonthBar period={monthName(picked)} month={picked} current={current} onGo={go} />}
        {offline}
        {paceQuery.isError ? (
          <ErrorBanner message={describeApiError(paceQuery.error)} onRetry={() => void paceQuery.refetch()} />
        ) : (
          <div aria-busy="true" aria-label="Loading the month">
            <span className="skeleton month-skel-head" />
            <span className="skeleton month-skel-plot" />
          </div>
        )}
      </>
    )
  }

  const known = p.status === 'ok'
  const isCurrent = month === p.current_month
  const period = `${dayLabel(p.start_date)} – ${dayLabel(p.end_date)}`
  const payments = known && paymentsQuery.data ? paymentsByCategory(paymentsQuery.data) : null
  const elapsed = elapsedShare(p)
  const shownMonth = picked ?? month

  const ofKind = (kind: keyof KindFigures) => ({
    actual: p.actual_cents[kind],
    plan: p.plan_cents[kind],
    incomePct: p.money_in_cents > 0 ? Math.round((p.actual_cents[kind] / p.money_in_cents) * 100) : null,
    aim: aims?.[kind] ?? null,
  })
  const free = known && isCurrent ? p.free : null

  const failing = [paceQuery, budgetQuery, categoriesQuery, settingsQuery, paymentsQuery].filter((q) => q.isError)
  const retry = {
    busy: failing.some((q) => q.isFetching),
    onRetry: () => {
      for (const q of failing) void q.refetch()
    },
  }
  const old = failing.find((q) => q.data !== undefined)
  const noPlan = budgetQuery.isError && !rows
  const noCategories = noPlan || (categoriesQuery.isError && !categories)

  return (
    <>
      {old && (
        <ErrorBanner
          title="These figures are from before"
          message={describeApiError(old.error)}
          onRetry={retry.onRetry}
        />
      )}

      <MonthBar
        period={period}
        day={p.day_number === null ? undefined : `day ${p.day_number} of ${p.days_total}`}
        month={shownMonth}
        current={current}
        onGo={go}
      />
      {offline}

      <div className="ov-room">
        <div className={`ov${loadingMonth ? ' is-loading' : ''}`} aria-busy={loadingMonth}>
          <section className={`ov-hero${known ? '' : ' is-open'}`} aria-label={isCurrent ? 'This month' : period}>
            <Hero p={p} />
            {known &&
              !staleSince(p) &&
              p.day_number !== null &&
              p.daily.length < p.day_number - 1 &&
              p.data_through && <p className="ov-note">Bank data runs to {dayLabel(p.data_through)}.</p>}
            {known && <PaceLine key={month} pace={p} />}
            {!known && (
              <div className="ov-cta">
                <Link to="/import" className="btn btn-primary">
                  Import a bank file
                </Link>
                {isNewMonth(p) && (
                  <button type="button" className="btn" onClick={() => go(shiftMonth(month, -1))}>
                    See how last month ended
                  </button>
                )}
              </div>
            )}
            {free && <Ledger p={p} free={free} daysToPayday={p.days_left! + 1} />}
          </section>

          <div className="ov-side">
            {!known && isCurrent && <GapToFill p={p} />}
            {known && <NeedsYou pace={p} rows={rows} failed={noPlan ? retry : undefined} />}
            {free && <StillToPay free={free} today={p.today} />}
          </div>

          {known && rows?.length !== 0 && (
            <div className="ov-main">
              <Groups
                pace={p}
                rows={rows ?? []}
                payments={payments}
                elapsed={elapsed}
                failed={elapsed !== null && paymentsQuery.isError && !payments ? retry : undefined}
              />
            </div>
          )}

          <div className="ov-more">
            {noCategories && (
              <section className="ov-card" aria-labelledby="every-category">
                <h2 id="every-category">Every category</h2>
                <PartFailed {...retry} />
              </section>
            )}
            {!noCategories && rows?.length !== 0 && (
              <details className="ov-fold" data-tour="every">
                <summary>Every category</summary>
                {rows && categories ? (
                  <Categories
                    key={month}
                    rows={rows}
                    month={month}
                    isCurrent={isCurrent}
                    known={known}
                    categories={categories}
                    todayPct={todayMark(p)}
                    kinds={
                      known ? { needs: ofKind('needs'), wants: ofKind('wants'), savings: ofKind('savings') } : null
                    }
                    payments={payments}
                    elapsed={elapsed}
                    byNow={p.plan_by_now_by_category}
                  />
                ) : (
                  <span className="skeleton cat-skel" />
                )}
              </details>
            )}
            <ReportLink month={month}>{isCurrent && <RecurringLink month={month} />}</ReportLink>
          </div>
        </div>
      </div>
    </>
  )
}

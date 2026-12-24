import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Rectangle,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { api } from '../api'
import { dayLabel } from '../dates'
import { formatCents, formatEuros } from '../money'
import type { Pace, TrendMonth } from '../types'
import ErrorBanner from '../components/ErrorBanner'
import { describeApiError } from '../components/apiError'
import GoalsSection from '../components/goals/GoalsSection'
import Categories from './trends/Categories'
import Legend from './trends/Legend'
import Movers from './trends/Movers'
import WholeMonth from './trends/WholeMonth'
import { trendFacts } from './trends/facts'
import { monthIn, monthName } from './trends/months'
import { SERIES, type Kind, type SeriesKey } from './trends/series'
import { useOpenAt } from './trends/useOpenAt'
import { useRem } from './trends/useRem'

const MONTHS_SHOWN = 6

const seriesColour = (kind: Kind) => `var(--series-${kind})`

function shiftMonth(label: string, by: number) {
  const [y, m] = label.split('-').map(Number)
  const d = new Date(y, m - 1 + by, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

interface Row extends TrendMonth {
  label: string
  hasData: boolean
  /** false while the month runs or the bank files don't reach its end yet */
  finished: boolean
}

function toRows(series: TrendMonth[], pace: Pace): Row[] {
  return series.map((m) => ({
    ...m,
    label: monthName(m.month, 'short').slice(0, 3),
    hasData: m.total_expenses_cents !== 0 || m.total_income_cents !== 0,
    finished: m.month < pace.current_month && !pace.behind_months.includes(m.month),
  }))
}

function trendFinding(rows: Row[], pace: Pace) {
  const finished = rows.filter((r) => r.hasData && r.finished)
  const last = finished.at(-1)
  if (last === undefined) return 'There is no finished month to compare yet.'
  const lastName = monthName(last.month, 'long')
  const before = finished.at(-2)
  if (before === undefined)
    return shiftMonth(last.month, 1) < (pace.behind_months[0] ?? pace.current_month)
      ? `${lastName} is the first month with payments, so there is nothing before it to compare with.`
      : `${lastName} is the only finished month so far, so there is nothing to compare it with yet.`
  const beforeName = monthName(before.month, 'long')
  const spendable = (r: Row) => r.needs_cents + r.wants_cents
  const delta = spendable(last) - spendable(before)
  if (Math.abs(delta) < spendable(before) / 100)
    return `Needs and wants were about the same in ${lastName} as in ${beforeName}.`
  return `Needs and wants came to ${formatEuros(Math.abs(delta))} ${delta < 0 ? 'less' : 'more'} in ${lastName} than in ${beforeName}.`
}

interface TipProps {
  active?: boolean
  payload?: ReadonlyArray<{ payload?: Row }>
}

function TrendTip({ active, payload }: TipProps) {
  const row = payload?.[0]?.payload
  if (!active || !row) return null
  return (
    <div className="trend-tip">
      <span className="lab">{monthName(row.month, 'long')}</span>
      {row.hasData ? (
        <>
          {SERIES.map((s) => (
            <div key={s.key}>
              <i className={`is-${s.kind}`} aria-hidden="true" />
              <strong>{formatCents(row[s.key])}</strong>
              <span>{s.label}</span>
            </div>
          ))}
          <div className="trend-tip-total">
            <strong>{formatCents(row.total_expenses_cents)}</strong>
            <span>All, with savings</span>
          </div>
        </>
      ) : (
        <div>
          <span>No spending recorded</span>
        </div>
      )}
    </div>
  )
}

interface LabelArgs {
  x?: number | string
  y?: number | string
  width?: number | string
  height?: number | string
  index?: number
}

const COMPACT_BELOW_REM = 14
const MIN_PART_PX = 4

function SpendingChart({
  rows,
  compact,
  onResize,
}: {
  rows: Row[]
  compact: boolean
  onResize: (width: number) => void
}) {
  const lastIndex = rows.reduce((found, r, i) => (r.hasData ? i : found), -1)
  const plotRef = useRef<HTMLDivElement>(null)
  const [showNames, setShowNames] = useState(true)
  const [tip, setTip] = useState<'mouse' | 'touch' | null>(null)
  useEffect(() => {
    if (tip !== 'touch') return
    const beside = (e: PointerEvent) => {
      if (!plotRef.current?.contains(e.target as Node)) setTip(null)
    }
    document.addEventListener('pointerdown', beside)
    return () => document.removeEventListener('pointerdown', beside)
  }, [tip])
  useEffect(() => {
    const plot = plotRef.current
    if (!plot) return
    const look = () => setShowNames(plot.querySelector('.trend-name') !== null)
    look()
    const watch = new MutationObserver(look)
    watch.observe(plot, { childList: true, subtree: true })
    return () => watch.disconnect()
  }, [])
  const topKey = (r: Row): SeriesKey | undefined => SERIES.findLast((s) => r[s.key] > 0)?.key

  const nameLabel =
    (label: string) =>
    ({ x, y, width, height, index }: LabelArgs) => {
      if (compact || index !== lastIndex || Number(height) < 12) return null
      return (
        <text
          className="trend-name"
          x={Number(x) + Number(width) + 6}
          y={Number(y) + Number(height) / 2}
          dominantBaseline="central"
        >
          {label}
        </text>
      )
    }
  const highest = Math.max(0, ...rows.map((r) => r.total_expenses_cents))
  const totalLabel = ({ x, y, width, index }: LabelArgs) => {
    if (index !== lastIndex) return null
    return (
      <text className="trend-total" x={Number(x) + Number(width) / 2} y={Number(y) - 7} textAnchor="middle">
        {formatEuros(rows[index].total_expenses_cents)}
      </text>
    )
  }

  return (
    <div
      className={tip === 'touch' ? 'trend-plot is-touched' : 'trend-plot'}
      ref={plotRef}
      aria-hidden="true"
      onPointerEnter={(e) => setTip(e.pointerType === 'mouse' ? 'mouse' : 'touch')}
    >
      <ResponsiveContainer
        width="100%"
        height="100%"
        initialDimension={{ width: 320, height: 256 }}
        onResize={(width) => onResize(width)}
      >
        <BarChart
          accessibilityLayer={false}
          data={rows}
          margin={{ top: 22, right: compact ? 20 : showNames ? 56 : 8, bottom: 0, left: 0 }}
          barCategoryGap="30%"
        >
          <defs>
            {SERIES.map((s) => (
              <pattern
                key={s.kind}
                id={`trend-running-${s.kind}`}
                width="6"
                height="6"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <rect width="6" height="6" fill={seriesColour(s.kind)} />
                <rect width="2.5" height="6" fill="var(--card)" fillOpacity="0.55" />
              </pattern>
            ))}
          </defs>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="label" interval={0} axisLine={false} tickLine={false} />
          {compact ? (
            <YAxis hide />
          ) : (
            <YAxis
              width={Math.max(48, formatEuros(Math.round(highest * 1.5)).length * 7 + 6)}
              tickCount={4}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v: number) => formatEuros(v)}
            />
          )}
          <Tooltip
            content={(at) => <TrendTip active={!!tip && at.active} payload={at.payload as TipProps['payload']} />}
            cursor={tip ? { fill: 'var(--press-tint)' } : false}
            position={tip === 'touch' ? { y: 0 } : undefined}
            isAnimationActive={false}
          />
          {SERIES.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              stackId="spending"
              maxBarSize={24}
              fill={seriesColour(s.kind)}
              stroke="var(--card)"
              strokeWidth={2}
              isAnimationActive={false}
              shape={(bar: unknown) => {
                const props = bar as ComponentProps<typeof Rectangle> & { payload: Row }
                if (!props.height) return <g />
                const top = topKey(props.payload) === s.key
                const missing = top ? Math.max(0, MIN_PART_PX - Number(props.height)) : 0
                return (
                  <Rectangle
                    {...props}
                    y={Number(props.y) - missing}
                    height={Number(props.height) + missing}
                    strokeWidth={missing > 0 ? 0 : props.strokeWidth}
                    radius={top ? [4, 4, 0, 0] : 0}
                    fill={props.payload.finished ? props.fill : `url(#trend-running-${s.kind})`}
                  />
                )
              }}
            >
              <LabelList content={nameLabel(s.label)} />
              {s.key === 'savings_cents' && <LabelList content={totalLabel} />}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

function LastMonths({ rows, pace }: { rows: Row[]; pace: Pace }) {
  const rem = useRem()
  const [plotWidth, setPlotWidth] = useState<number>()
  const compact = plotWidth !== undefined && plotWidth / rem < COMPACT_BELOW_REM
  const firstWithData = rows.findIndex((r) => r.hasData)
  const shown = compact ? rows.slice(firstWithData) : rows
  const facts = trendFacts(rows)
  return (
    <section className="section">
      <h2>
        {compact && shown.length !== rows.length
          ? shown.length > 1
            ? `Last ${shown.length} months`
            : 'Latest month'
          : `Last ${MONTHS_SHOWN} months`}
      </h2>
      <div className="panel">
        <p className="trend-finding">{trendFinding(rows, pace)}</p>
        {facts.length > 0 && (
          <ul className="trend-facts">
            {facts.map((f) => (
              <li key={f.label}>
                <span className="lab">{f.label}</span>
                <span>{f.text}</span>
              </li>
            ))}
          </ul>
        )}
        <SpendingChart key={pace.month} rows={shown} compact={compact} onResize={setPlotWidth} />
        <Legend kinds={SERIES.map((s) => s.kind)} />
        {rows.some((r) => r.hasData && !r.finished) && (
          <p className="trend-note">
            <i className="trend-running-swatch" aria-hidden="true" />
            Striped months are not finished yet.
          </p>
        )}
        <Figures rows={rows} />
      </div>
    </section>
  )
}

function Figures({ rows }: { rows: Row[] }) {
  return (
    <details className="trend-figures">
      <summary>
        Figures
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <table className="table trend-table">
        <thead>
          <tr>
            <th scope="col">Month</th>
            {SERIES.map((s) => (
              <th scope="col" className="right" key={s.key}>
                {s.label}
              </th>
            ))}
            <th scope="col" className="right">
              All
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.month}>
              <td>{r.label}</td>
              {r.hasData ? (
                <>
                  {SERIES.map((s) => (
                    <td className="right num" key={s.key}>
                      {formatEuros(r[s.key])}
                    </td>
                  ))}
                  <td className="right num strong">{formatEuros(r.total_expenses_cents)}</td>
                </>
              ) : (
                <td className="right muted" colSpan={4}>
                  No spending recorded
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

function MonthBar({
  month,
  days,
  previous,
  next,
  onGo,
}: {
  month: string
  days: string
  previous: boolean
  next: boolean
  onGo: (month: string) => void
}) {
  return (
    <div className="ov-bar trend-bar">
      <span className="ov-period">
        {monthName(month, 'long')}
        {days && <span className="ov-day"> · {days}</span>}
      </span>
      <div className="ov-nav">
        <button
          type="button"
          className="btn btn-icon"
          aria-label="Previous month"
          disabled={!previous}
          onClick={() => onGo(shiftMonth(month, -1))}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="btn btn-icon"
          aria-label="Next month"
          disabled={!next}
          onClick={() => onGo(shiftMonth(month, 1))}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

function Nothing({ pace }: { pace: Pace }) {
  return (
    <div className="panel trend-empty">
      <p>
        {pace.status === 'empty'
          ? 'No months of spending yet. Bring in a file from the bank and the months line up here.'
          : `No payments in the ${MONTHS_SHOWN} months up to ${monthName(pace.month, 'long')}.`}
      </p>
      <Link to="/import" className="btn btn-primary">
        Import a bank file
      </Link>
    </div>
  )
}

export default function Trends() {
  const [params, setParams] = useSearchParams()
  const picked = monthIn(params)

  const current = useQuery({ queryKey: ['pace', 'current'], queryFn: () => api.getPace() })
  const paceQuery = useQuery({
    queryKey: ['pace', picked ?? 'current'],
    queryFn: () => api.getPace(picked),
    placeholderData: keepPreviousData,
  })
  const p = paceQuery.data
  const loadedMonth = p?.month
  const trendsQuery = useQuery({
    queryKey: ['trends', loadedMonth],
    queryFn: () => api.getTrends(MONTHS_SHOWN, loadedMonth!),
    enabled: !!loadedMonth,
    placeholderData: keepPreviousData,
  })
  const summaryQuery = useQuery({
    queryKey: ['dashboard', loadedMonth],
    queryFn: () => api.getDashboard(loadedMonth!),
    enabled: !!loadedMonth,
    placeholderData: keepPreviousData,
  })
  const queries = [paceQuery, trendsQuery, summaryQuery]
  const failing = queries.filter((q) => q.error)
  const summary = summaryQuery.data
  const rows = p && trendsQuery.data ? toRows(trendsQuery.data.series, p) : undefined
  const loaded = !!p && !!rows && !!summary
  useOpenAt('goals', loaded)

  const month = loadedMonth ?? picked
  const anyData = !!rows?.some((r) => r.hasData)

  return (
    <>
      <h1 className="sr-only">Trends</h1>
      {month && (
        <MonthBar
          month={month}
          days={p ? `${dayLabel(p.start_date)} – ${dayLabel(p.end_date)}` : ''}
          previous={!anyData || rows!.some((r) => r.hasData && r.month < month)}
          next={!!current.data && month < current.data.current_month}
          onGo={(to) => setParams(to === current.data?.current_month ? {} : { month: to }, { replace: true })}
        />
      )}
      {failing.length > 0 && (
        <ErrorBanner
          title={loaded ? 'These figures are from before' : undefined}
          message={describeApiError(failing[0].error)}
          onRetry={() => failing.forEach((q) => void q.refetch())}
        />
      )}
      {!loaded && failing.length === 0 && (
        <div aria-busy="true" aria-label="Loading trends">
          <span className="skeleton trend-skeleton-head" />
          <span className="skeleton trend-skeleton-chart" />
        </div>
      )}
      {loaded && !anyData && <Nothing pace={p} />}
      {loaded && anyData && (
        <div className={`trends-grid${queries.some((q) => q.isPlaceholderData) ? ' is-refreshing' : ''}`}>
          <WholeMonth summary={summary} pace={p} />
          <div className="trends-col">
            <LastMonths rows={rows} pace={p} />
            <Movers month={p.month} summary={summary} rows={rows} />
          </div>

          <div className="trends-col">
            <section className="section">
              <h2>By category</h2>
              <div className="panel">
                <Categories summary={summary} pace={p} />
              </div>
            </section>
            <GoalsSection />
          </div>
        </div>
      )}
    </>
  )
}

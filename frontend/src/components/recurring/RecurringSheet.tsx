import { useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { dayLabel } from '../../dates'
import { formatCents, formatEuros } from '../../money'
import Sheet from '../Sheet'
import { useCountBill } from './useCountBill'
import type { Recurring, RecurringItem } from './types'
import '../../styles/recurring.css'

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const words = (n: number) => WORDS[n] ?? String(n)
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const plural = (n: number, one: string, many: string) => `${words(n)} ${n === 1 ? one : many}`

const dayNumber = (iso: string) => Date.parse(`${iso}T12:00:00Z`) / 86_400_000
const daysBetween = (from: string, to: string) => Math.round(dayNumber(to) - dayNumber(from))
const addDays = (iso: string, n: number) => new Date((dayNumber(iso) + n) * 86_400_000).toISOString().slice(0, 10)

const list = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`

function dueWhen(item: RecurringItem, today: string) {
  const next = item.next_date!
  const away = daysBetween(today, next)
  if (away < 0) return `Was due ${dayLabel(next)}`
  const when = away === 0 ? 'today' : away === 1 ? 'tomorrow' : `in ${away} days`
  return `${dayLabel(next)} · ${when}`
}

function Row({
  item,
  kind,
  data,
  open,
  busy,
  onToggle,
  onCount,
}: {
  item: RecurringItem
  kind: RecurringItem['state']
  data: Recurring
  open: boolean
  busy: boolean
  onToggle: () => void
  onCount: (item: RecurringItem, counted: boolean) => void
}) {
  const id = `rc-hist-${item.key.replaceAll(/\W+/g, '-')}`
  const more = item.remaining > 1 ? ` · ${item.remaining} to go` : ''
  const rise = item.price_change ? item.price_change.to_cents - item.price_change.from_cents : 0
  const lastPaid = item.last_date ? `Last paid ${dayLabel(item.last_date)}` : 'Added by hand'
  const added = item.added ? ' · added by hand' : ''
  return (
    <li>
      <button
        type="button"
        className={`rc-row${kind === 'paid' ? ' is-paid' : ''}`}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={onToggle}
      >
        <span className="rc-name">{item.name}</span>
        <span className="rc-amt">{formatCents(item.amount_cents)}</span>
        <span className="rc-when">
          {kind === 'due' && `${dueWhen(item, data.today)} · ${item.cadence}${more}${added}`}
          {kind === 'expected' && `Expected ${dayLabel(item.next_date!)} · ${item.cadence}${more}${added}`}
          {kind === 'paid' && (
            <>
              <Check className="rc-tick" size={14} strokeWidth={2.4} aria-hidden="true" />
              Paid {item.last_date && dayLabel(item.last_date)}
            </>
          )}
          {kind === 'later' && `${dayLabel(item.next_date!)} · ${item.cadence}${added}`}
          {kind === 'stopped' && lastPaid}
          {kind === 'ignored' && `${lastPaid} · ${item.cadence} · not counted`}
          {rise > 0 && <span className="rc-flag">Up {formatCents(rise)}</span>}
        </span>
      </button>
      {open && (
        <div className="well rc-hist" id={id} role="region" aria-label={`Last payments, ${item.name}`}>
          <dl>
            {item.history.map((h) => (
              <div key={h.date}>
                <dt>{dayLabel(h.date)}</dt>
                <dd>{formatCents(h.amount_cents)}</dd>
              </div>
            ))}
          </dl>
          {kind !== 'stopped' && (
            <button
              type="button"
              className="btn btn-sm rc-count"
              disabled={busy}
              onClick={() => onCount(item, kind === 'ignored')}
            >
              {kind === 'ignored' ? 'Count as a fixed bill again' : 'Not a fixed bill'}
            </button>
          )}
        </div>
      )}
    </li>
  )
}

function lead(data: Recurring, due: RecurringItem[], expected: RecurringItem[]) {
  const end = dayLabel(data.end_date)
  if (data.status === 'none') {
    return {
      head: 'Nothing repeating yet',
      sub: 'A payment shows up here once the same one has come in three times, on a regular day.',
    }
  }
  if (data.status === 'gap') {
    return {
      head: "Can't tell yet",
      sub: data.data_through
        ? `Bank files stop on ${dayLabel(data.data_through)}, so payments since then can't be matched. These are expected.`
        : 'There are no bank files to match payments against, so these are expected.',
    }
  }
  const comingDue = due.reduce((n, i) => n + i.remaining, 0)
  const comingExpected = expected.reduce((n, i) => n + i.remaining, 0)
  if (comingDue > 0) {
    return {
      head: `${formatEuros(data.due_cents)} in fixed bills to pay`,
      sub:
        `${sentence(plural(comingDue, 'payment', 'payments'))} before ${end}.` +
        (comingExpected > 0
          ? ` ${sentence(words(comingExpected))} more expected, as a bank file stops short of the date.`
          : data.items.some((i) => i.state === 'paid')
            ? ' Every other fixed bill this month is already paid.'
            : ''),
    }
  }
  if (comingExpected > 0) {
    return { head: "Can't tell yet", sub: 'A bank file stops before these dates, so they are expected, not confirmed.' }
  }
  return { head: 'Nothing more to pay', sub: `Every fixed bill due before ${end} is already paid.` }
}

function nextMonth(data: Recurring) {
  const edge = addDays(data.end_date, 7)
  const soon = data.items
    .filter(
      (i) =>
        (i.state === 'paid' || i.state === 'later') &&
        i.next_date &&
        i.next_date > data.end_date &&
        i.next_date <= edge,
    )
    .sort((a, b) => a.next_date!.localeCompare(b.next_date!))
  if (soon.length === 0) return null
  const first = soon[0].next_date!
  const last = (soon.at(-1) ?? soon[0]).next_date!
  const span = daysBetween(first, last) + 1
  const total = soon.reduce((sum, i) => sum + i.amount_cents, 0)
  return `From ${dayLabel(addDays(data.end_date, 1))}: ${list(soon.map((i) => i.name))}, ${formatEuros(total)} ${
    span > 1 ? `in ${words(span)} days` : `on ${dayLabel(first)}`
  }.`
}

/** The fixed bills of one financial month, as a bottom sheet on a phone and a card on a desktop. */
export default function RecurringSheet({ data, onClose }: { data: Recurring; onClose: () => void }) {
  const [openKey, setOpenKey] = useState<string | null>(null)
  const first = useRef<HTMLButtonElement>(null)
  const toggle = (key: string) => setOpenKey((k) => (k === key ? null : key))
  const headline = useRef<HTMLParagraphElement>(null)
  const { count, busy } = useCountBill()
  const onCount = (item: RecurringItem, counted: boolean) =>
    count(item, counted, () => headline.current?.focus({ preventScroll: true }))

  const of = (state: RecurringItem['state']) => data.items.filter((i) => i.state === state)
  const due = of('due')
  const expected = of('expected')
  const paid = of('paid')
  const stopped = data.status === 'ok' ? of('stopped') : []
  const { head, sub } = lead(data, due, expected)
  const later = data.status === 'ok' ? nextMonth(data) : null

  const group = (title: string, items: RecurringItem[], kind: RecurringItem['state']) =>
    items.length > 0 && (
      <div className="rc-group">
        <h3 className="lab">{title}</h3>
        <ul className="rc-list">
          {items.map((item) => (
            <Row
              key={item.key}
              item={item}
              kind={kind}
              data={data}
              open={openKey === item.key}
              busy={busy}
              onToggle={() => toggle(item.key)}
              onCount={onCount}
            />
          ))}
        </ul>
      </div>
    )

  return (
    <Sheet labelledBy="fixed-bills" className="rc-sheet" onClose={onClose} initialFocus={first}>
      <div className="tx-sheet-head">
        <h2 id="fixed-bills">Fixed bills</h2>
        <button ref={first} type="button" className="tx-close" onClick={onClose} aria-label="Close">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <p className="rc-lead" ref={headline} tabIndex={-1}>
        {head}
      </p>
      <p className="rc-sub">{sub}</p>
      {group('Still to pay', due, 'due')}
      {group('Expected', expected, 'expected')}
      {group(
        data.status === 'gap' && data.data_through ? `Paid up to ${dayLabel(data.data_through)}` : 'Paid this month',
        paid,
        'paid',
      )}
      {group('Later', of('later'), 'later')}
      {later && <p className="rc-next">{later}</p>}
      {group('Stopped?', stopped, 'stopped')}
      {group('Not counted as fixed bills', of('ignored'), 'ignored')}
      <p className="rc-next">Is a bill missing or wrong? Tell the chat, for example: gym, €35 on the 28th.</p>
    </Sheet>
  )
}

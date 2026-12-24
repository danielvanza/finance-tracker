import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { api } from '../../api'
import { dayLabel } from '../../dates'
import { formatCents, formatEuros } from '../../money'
import type { Transaction } from '../../types'
import ErrorBanner from '../ErrorBanner'
import Sheet from '../Sheet'
import { describeApiError } from '../apiError'
import MerchantRule from './MerchantRule'
import { buildMerchantModel, coveringRule, isAsked, monthName, monthOf, notInHere } from './merchantData'
import '../../styles/merchants.css'
import { plural } from '../../plural'

const FIRST = 6
const STEP = 20

const money = (tx: Transaction) => `${tx.amount_cents > 0 ? '+' : ''}${formatCents(Math.abs(tx.amount_cents))}`

/** What this shop costs, its payments and its rule. Open it through MerchantSheetProvider. */
export default function MerchantSheet({
  merchantKey,
  name,
  onClose,
}: {
  merchantKey: string
  name?: string
  onClose: () => void
}) {
  const transactions = useQuery({ queryKey: ['transactions', 'all'], queryFn: () => api.getTransactions() })
  const categories = useQuery({ queryKey: ['categories'], queryFn: api.getCategories })
  const pace = useQuery({ queryKey: ['pace', 'current'], queryFn: () => api.getPace() })
  const rules = useQuery({ queryKey: ['rules'], queryFn: api.getRules })
  const askShops = useQuery({ queryKey: ['ask-shops'], queryFn: api.getAskShops })

  const [shown, setShown] = useState(FIRST)

  const queries = [transactions, categories, pace, rules, askShops]
  const failing = queries.filter((q) => q.error)
  const ready = queries.every((q) => q.data)
  const model = ready
    ? buildMerchantModel({
        key: merchantKey,
        transactions: transactions.data!,
        categories: categories.data!,
        currentMonth: pace.data!.current_month,
        behindMonths: pace.data!.behind_months,
      })
    : null

  const head = (title: string) => (
    <div className="tx-sheet-head">
      <h2 id="mer-title">{title}</h2>
      <button type="button" className="tx-close" aria-label="Close" onClick={onClose}>
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  )

  const body = () => {
    if (!model)
      return failing.length === 0 && <span className="skeleton mer-skel" aria-busy="true" aria-label="Loading" />
    if (model.history.length === 0) return <p className="mer-sentence">No payments found under this name.</p>

    const mixed = model.categories.length > 1
    const maxCents = Math.max(...model.months.map((m) => m.cents), 1)
    const one = model.history.length === 1
    const raws = model.raws
    const monthRow = (label: string) => {
      const m = model.byMonth[label] ?? { cents: 0, purchases: 0 }
      return (
        <div className="mer-month" key={`m-${label}`}>
          <h3 className="lab">{monthName(label, true, !model.months.some((w) => w.label === label))}</h3>
          {(m.purchases > 0 || m.cents !== 0) && (
            <span className="lab num">
              {plural(m.purchases, 'payment')} · {formatEuros(Math.max(m.cents, 0))}
            </span>
          )}
        </div>
      )
    }

    const list = model.history.slice(0, shown)
    let current = ''
    const history = list.flatMap((tx) => {
      const label = monthOf(tx)
      const out = []
      if (label !== current) {
        current = label
        out.push(monthRow(label))
      }
      out.push(
        <div className="mer-tx" key={tx.id}>
          <time dateTime={tx.date}>{dayLabel(tx.date)}</time>
          <div>
            <span className="mer-tx-raw">{tx.description}</span>
            {!tx.confirmed && <span className="mer-tx-cat">Not counted yet</span>}
            {tx.confirmed && mixed && tx.category_name && tx.splits.length === 0 && (
              <span className="mer-tx-cat">{tx.category_name}</span>
            )}
            {tx.splits.length > 0 && (
              <span className="mer-tx-cat">Split: {tx.splits.map((s) => s.category_name ?? '—').join(', ')}</span>
            )}
          </div>
          <span className="num">{money(tx)}</span>
        </div>,
      )
      return out
    })

    return (
      <>
        {(raws.length > 1 || raws[0] !== model.name) && (
          <p className="mer-seen">
            Bank writes it as <span>{raws[0]}</span>
            {raws.length > 1 && (
              <>
                {' '}
                and {raws.length - 1} other {raws.length === 2 ? 'way' : 'ways'}
              </>
            )}
          </p>
        )}

        {one ? (
          <div className="mer-figures">
            <strong className="num">{formatCents(Math.abs(model.history[0].amount_cents))}</strong>
            <span>
              One payment, {dayLabel(model.history[0].date)}
              {model.uncounted > 0 && ', not counted yet'}
            </span>
          </div>
        ) : model.windowPurchases === 0 ? (
          <div className="mer-figures">
            <span>
              {model.uncounted > 0
                ? `Nothing counted in the last 6 months: ${plural(model.uncounted, 'payment')} still to sort.`
                : `Nothing spent in the last 6 months. ${plural(model.history.length, 'earlier payment')}.`}
            </span>
          </div>
        ) : (
          <div className="mer-figures">
            <strong className="num">{formatEuros(model.windowCents)}</strong>
            <span>
              over 6 months, {plural(model.windowPurchases, 'payment')}.
              {model.uncounted > 0 && ` ${notInHere(model.uncounted)}`}
              {model.months.some((m) => m.partial && m.cents > 0) && ' Striped months are not finished yet.'}
            </span>
          </div>
        )}

        {!one && (
          <div className="mer-bars" role="group" aria-label="Spend by financial month">
            {model.months.map((m) => (
              <div className={`mer-col${m.partial ? ' is-partial' : ''}`} key={m.label}>
                <span className="mer-amt num">{m.cents > 0 ? formatEuros(m.cents) : '–'}</span>
                <span className="mer-track">
                  {m.cents > 0 && !m.noData && (
                    <i style={{ height: `${Math.max(4, Math.round((m.cents / maxCents) * 100))}%` }} />
                  )}
                </span>
                <span className="lab">{m.short}</span>
                {m.cents === 0 && <span className="mer-sr">{m.noData ? 'no bank data yet' : 'nothing counted'}</span>}
              </div>
            ))}
          </div>
        )}

        {mixed && (
          <div className="mer-cats">
            <span className="lab">Sorted as</span>
            <div className="tx-splits">
              {model.categories.map((c) => (
                <span className="tx-chip" key={c.id}>
                  {c.name} <span className="num">{c.count}</span>
                </span>
              ))}
            </div>
          </div>
        )}

        <MerchantRule
          model={model}
          rule={coveringRule(model.key, rules.data!)}
          asked={isAsked(model.key, askShops.data!)}
          categories={categories.data!}
          transactions={transactions.data!}
        />

        <section className="mer-hist" aria-label="History">
          {history}
          {model.history.length > shown && (
            <button type="button" className="btn btn-wide tx-more" onClick={() => setShown((n) => n + STEP)}>
              Show {Math.min(STEP, model.history.length - shown)} more
              {model.history.length - shown > STEP && ` of ${model.history.length - shown}`}
            </button>
          )}
        </section>
      </>
    )
  }

  return (
    <Sheet labelledBy="mer-title" className="mer" onClose={onClose}>
      {head(model?.name ?? name ?? merchantKey)}
      {failing.length > 0 && (
        <ErrorBanner
          title={ready ? 'These figures are from before' : "The shop didn't load"}
          message={describeApiError(failing[0].error)}
          onRetry={() => failing.forEach((q) => void q.refetch())}
        />
      )}
      {body()}
    </Sheet>
  )
}

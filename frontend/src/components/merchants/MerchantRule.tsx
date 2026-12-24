import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { Link } from 'react-router-dom'
import type { Category, Rule, Transaction } from '../../types'
import RuleForm from './RuleForm'
import type { MerchantModel } from './types'

function Well({ children, plan, ref }: { children: ReactNode; plan: boolean; ref?: Ref<HTMLElement> }) {
  return (
    <section className="well mer-rule is-set" aria-label="Rule" tabIndex={-1} ref={ref}>
      <span className="lab">Rule</span>
      <p className="mer-rule-text">{children}</p>
      {plan && (
        <div className="mer-rule-row">
          <Link className="btn" to="/setup#rules" replace>
            Change in Plan
          </Link>
        </div>
      )}
    </section>
  )
}

/** The shop's rule: the one it has, a form to set one, or why it cannot have one. */
export default function MerchantRule({
  model,
  rule,
  asked,
  categories,
  transactions,
}: {
  model: MerchantModel
  rule: Rule | null
  /** The household always sorts this shop's payments itself. */
  asked: boolean
  categories: Category[]
  transactions: Transaction[]
}) {
  const [made, setMade] = useState(false)
  const well = useRef<HTMLElement>(null)
  const isNew = made && rule !== null
  useEffect(() => {
    if (isNew) well.current?.focus()
  }, [isNew])

  if (rule)
    return (
      <Well plan ref={well}>
        Anything with “{rule.pattern}” goes to <strong>{rule.category_name}</strong>.
      </Well>
    )
  if (model.history[0]?.hides_shop)
    return <Well plan={false}>{model.name} hides who was paid, so each payment is asked about.</Well>
  if (asked) return <Well plan>This shop is always asked about.</Well>
  return (
    <RuleForm
      model={model}
      categories={categories.filter((c) => c.type !== 'income')}
      transactions={transactions}
      onMade={() => setMade(true)}
    />
  )
}

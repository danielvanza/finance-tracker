import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Category, Transaction } from '../../types'
import { plural } from '../../plural'
import CategorySelect from '../CategorySelect'
import { describeApiError } from '../apiError'
import { useNotice } from '../notice/useNotice'
import { createMerchantRule, type MadeRule } from './api'
import { ruleKeyOk } from './merchantKey'
import type { MerchantModel } from './types'

const sortedNow = (n: number) => `${plural(n, 'waiting payment')} ${n === 1 ? 'is' : 'are'} sorted now.`

function madeText({ sorted, failed }: MadeRule) {
  const still = `${plural(failed, 'waiting payment')} could not be sorted and still ${failed === 1 ? 'waits' : 'wait'}.`
  return ['Rule saved.', sorted > 0 && `${plural(sorted, 'waiting payment')} sorted.`, failed > 0 && still]
    .filter(Boolean)
    .join(' ')
}

function hint(model: MerchantModel) {
  const { key, name, categories, waiting, history } = model
  if (!ruleKeyOk(key)) return `“${key}” is too short to match safely: it would catch other shops.`
  const now = waiting.length > 0 ? ` ${sortedNow(waiting.length)}` : ''
  if (categories.length > 1) {
    const [top] = categories
    const all = categories.reduce((n, c) => n + c.count, 0)
    return `Sorted ${categories.length} ways so far, most often ${top.name} (${top.count} of ${all}). A rule sorts new ${name} payments there; past ones stay.${now}`
  }
  const next =
    history.length === 1
      ? 'Next time it shows up it sorts itself.'
      : 'Past payments stay as they are; new ones sort themselves.'
  return `Matches “${key}” in any description. ${next}${now}`
}

function useSetRule(model: MerchantModel, transactions: Transaction[], onMade: () => void) {
  const qc = useQueryClient()
  const notify = useNotice()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const setRule = async (categoryId: number) => {
    setSaving(true)
    setError('')
    try {
      const made = await createMerchantRule(model.key, categoryId, transactions)
      const undo = async () => {
        await made.undo()
        await qc.invalidateQueries()
      }
      onMade()
      notify({ text: madeText(made), undo })
    } catch (e) {
      setError(describeApiError(e))
    }
    await qc.invalidateQueries()
    setSaving(false)
  }
  return { setRule, saving, error }
}

/** Sets one rule for the shop, and sorts its waiting payments with it. */
export default function RuleForm({
  model,
  categories,
  transactions,
  onMade,
}: {
  model: MerchantModel
  categories: Category[]
  transactions: Transaction[]
  onMade: () => void
}) {
  const { setRule, saving, error } = useSetRule(model, transactions, onMade)
  const [picked, setPicked] = useState<number | null>(null)
  const chosen = picked ?? model.topCategoryId
  const plain = model.categories.length > 1 || !ruleKeyOk(model.key)
  const waiting = model.waiting.length

  return (
    <section className="well mer-rule" aria-label="Rule">
      <span className="lab" id="mer-rule-as">
        Always categorise as
      </span>
      <div className="mer-rule-row">
        <CategorySelect categories={categories} value={chosen} onChange={setPicked} compact labelledBy="mer-rule-as" />
        <button
          type="button"
          className={plain ? 'btn' : 'btn btn-primary'}
          disabled={chosen === null || !ruleKeyOk(model.key) || saving}
          onClick={() => chosen !== null && setRule(chosen)}
        >
          {saving ? 'Saving…' : waiting > 0 ? `Set rule and sort ${waiting}` : 'Set rule'}
        </button>
      </div>
      <p className="tx-hint">{hint(model)}</p>
      {error && (
        <p role="alert" className="mer-error">
          {error}
        </p>
      )}
    </section>
  )
}

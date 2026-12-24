import { describe, it, expect } from 'vitest'
import { merchantFor, ruleKeyOk, saysMore } from '../components/merchants/merchantKey'
import {
  buildMerchantModel,
  coveringRule,
  inScope,
  isAsked,
  rankMerchants,
  scopeMonths,
} from '../components/merchants/merchantData'
import type { Rule } from '../types'
import { cats, tx } from './merchantsData'

const rule = (id: number, pattern: string): Rule => ({
  id,
  pattern,
  category_id: 1,
  category_name: 'Food - Essential',
})
const shops = (pattern: string) => [{ id: 1, pattern }]

describe('merchantFor', () => {
  it.each([
    ['Albert Heijn 1403 Amsterdam NLD', 'albert heijn', 'Albert Heijn'],
    ['Albert Heijn Amsterdam', 'albert heijn', 'Albert Heijn'],
    ['AMZN Mktp NL*EG11 BV Amsterdam', 'amzn mktp', 'Amazon'],
    ['Bol.com bestelling 1048293771', 'bol.com bestelling', 'Bol.com bestelling'],
    ['Thuisbezorgd.nl', 'thuisbezorgd', 'Thuisbezorgd'],
    ['HEMA', 'hema', 'HEMA'],
    ['Restaurant Den Haag', 'restaurant', 'Restaurant'],
    ['BCK*Bakker Bart 99812', 'bakker bart', 'Bakker Bart'],
    ['*Thuis 4412', 'thuis', 'Thuis'],
    ['Jumbo  Utrecht', 'jumbo', 'Jumbo'],
  ])('%s', (raw, key, name) => {
    const m = merchantFor(raw)
    expect(m.name).toBe(name)
    expect(m.key).toBe(key)
  })

  it('keeps the key inside the raw text, so it works as a rule pattern', () => {
    for (const raw of [
      'Albert Heijn 1403 Amsterdam NLD',
      'AMZN Mktp NL*EG11',
      'BCK*Bakker 99812',
      '*Thuis 4412',
      'Jumbo  Utrecht NLD',
    ]) {
      expect(raw.toLowerCase()).toContain(merchantFor(raw).key)
    }
  })

  it('shows the bank text only when it says more than the name', () => {
    expect(saysMore('HEMA')).toBe(false)
    expect(saysMore('Albert Heijn 1403 Amsterdam NLD')).toBe(true)
  })

  it('refuses keys under 4 characters', () => {
    expect(ruleKeyOk('hema')).toBe(true)
    expect(ruleKeyOk('ns')).toBe(false)
  })
})

describe('scopes', () => {
  it('spans one month, six, or every month', () => {
    expect(scopeMonths('month', '2026-02')).toEqual({ from: '2026-02', to: '2026-02' })
    expect(scopeMonths('six', '2026-02')).toEqual({ from: '2025-09', to: '2026-02' })
    expect(scopeMonths('all', '2026-02')).toBeNull()
  })

  it('follows a payment that a person moved to another month', () => {
    const t = [tx('2026-10-25', -100, 'A'), tx('2026-11-02', -200, 'B', { counts_in: '2026-10' })]
    expect(inScope(t, { from: '2026-11', to: '2026-11' }).map((x) => x.description)).toEqual(['A'])
    expect(inScope(t, { from: '2026-10', to: '2026-10' }).map((x) => x.description)).toEqual(['B'])
  })
})

describe('buildMerchantModel', () => {
  const base = { categories: cats, currentMonth: '2026-11', behindMonths: ['2026-10', '2026-11'] }

  it('totals six financial months, nets refunds and leaves no-data months empty', () => {
    const t = [
      tx('2026-11-02', -1000, 'Zara 1234 Utrecht'),
      tx('2026-10-30', -2500, 'Zara Utrecht'),
      tx('2026-10-31', 500, 'Zara Utrecht', { is_refund: true }),
      tx('2026-08-01', -4000, 'Zara'),
      tx('2026-09-02', -9999, 'Other shop'),
    ]
    const m = buildMerchantModel({ ...base, key: 'zara', transactions: t })
    expect(m.months.map((x) => x.label)).toEqual(['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'])
    expect(m.months.map((x) => x.cents)).toEqual([0, 0, 4000, 0, 0, 3000])
    expect(m.months[5].partial).toBe(true)
    expect(m.months[4]).toMatchObject({ cents: 0, noData: true, purchases: 0 })
    expect(m.months[3]).toMatchObject({ cents: 0, noData: false })
    expect(m.windowCents).toBe(7000)
    expect(m.history).toHaveLength(4)
  })

  it('finds mixed categories and the payments a new rule sorts, and counts only sorted ones', () => {
    const t = [
      tx('2026-11-02', -1000, 'Zara 1001'),
      tx('2026-11-03', -1000, 'Zara 1002', { category_id: 2, category_name: 'Clothing' }),
      tx('2026-11-04', -1000, 'Zara 1003', { category_id: 2, category_name: 'Clothing' }),
      tx('2026-11-05', -1000, 'Zara 1004', { category_id: null, category_name: null, confirmed: false }),
      tx('2026-11-06', -1000, 'Zara 1005', { confirmed: false, is_refund: true }),
    ]
    const m = buildMerchantModel({ ...base, key: 'zara', transactions: t })
    expect(m.categories.map((c) => c.name)).toEqual(['Clothing', 'Food - Essential'])
    expect(m.topCategoryId).toBe(2)
    expect(m.uncounted).toBe(2)
    expect(m.windowCents).toBe(3000)
    expect(m.windowPurchases).toBe(3)
    expect(m.waiting.map((w) => w.description)).toEqual(['Zara 1004'])
  })

  it('finds a rule that covers the whole key, not one that pins part of it', () => {
    expect(coveringRule('bol.com bestelling', [rule(1, 'bol.com bestelling 1048293771')])).toBeNull()
    expect(coveringRule('bol.com bestelling', [rule(1, 'bol.com')])?.id).toBe(1)
  })
})

describe('isAsked', () => {
  it('matches a shop by its text, and a short text as a whole word', () => {
    expect(isAsked('bol.com', shops('bol.com'))).toBe(true)
    expect(isAsked('ns groep', shops('ns'))).toBe(true)
    expect(isAsked('jansen', shops('ns'))).toBe(false)
  })
})

describe('rankMerchants', () => {
  it('ranks needs and wants spend, nets refunds, and leaves out what is still to sort', () => {
    const t = [
      tx('2026-11-02', -5000, 'Albert Heijn 1403 Amsterdam NLD'),
      tx('2026-11-03', -2000, 'Albert Heijn Amsterdam'),
      tx('2026-11-04', -9000, 'Zara', { category_id: 2, category_name: 'Clothing' }),
      tx('2026-11-05', 4000, 'Zara', { category_id: 2, category_name: 'Clothing', is_refund: true }),
      tx('2026-11-06', 300000, 'Salary ACME', { category_id: 3, category_name: 'Salary' }),
      tx('2026-11-07', -99000, 'Gamma', { confirmed: false }),
    ]
    expect(rankMerchants(t, cats).map((m) => [m.name, m.cents, m.purchases])).toEqual([
      ['Albert Heijn', 7000, 2],
      ['Zara', 5000, 1],
    ])
  })
})

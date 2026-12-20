/* eslint-disable @typescript-eslint/no-explicit-any -- API responses in the test harness */
import { expect, type Browser, type Locator, type Page } from '@playwright/test'
import { App, ingCsv, ingRow, port } from '../fixtures'

// Shared by the plan-notes specs: a throwaway app with the clock held on 15 Nov 2026 (financial month 2026-11 runs
// 24 Oct to 23 Nov, October is finished), three months of synthetic bank rows, and the plan page's locators.
export const NOW = '2026-11-15T12:00'
export const MONTH = '2026-11'
export const LAST = '2026-10'
export const PHONE = { width: 390, height: 844 }
export const DESKTOP = { width: 1280, height: 900 }
export const ASK = /different this month/u
export const pets = 'Medical & Healthcare'
export const groceries = 'Food - Essential'
export const eatingOut = 'Food - Not Essential'
export const energy = 'Utilities'
export const gifts = 'Clothing'
export const saving = 'DEGIRO'

const held: { page?: Page; app?: App } = {}
export const app = new Proxy({} as App, {
  get: (_target, key) => {
    const value = (held.app as any)[key]
    return typeof value === 'function' ? value.bind(held.app) : value
  },
})
export const page = () => held.page!

const json = (body: object) => ({ headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
export const putNote = (month: string, categoryId: number | null, text: string) =>
  app.json('/plan-notes', { method: 'PUT', ...json({ month, category_id: categoryId, text }) })
export const putRaw = (body: object) => fetch(`${app.base}/api/plan-notes`, { method: 'PUT', ...json(body) })
export const patchPlan = (id: number, cents: number) =>
  app.json(`/budget/${id}`, { method: 'PATCH', ...json({ planned_amount_cents: cents }) })
export const notesOf = (month: string) => app.json<any[]>(`/plan-notes?month=${month}`)
export const stored = () =>
  app.value('SELECT category_id, month, text FROM plan_notes ORDER BY month, category_id') as any[]
export const idOf = async (name: string) => (await app.category(name)).id as number
export const wipeNotes = () => app.sql('DELETE FROM plan_notes')
export const planned = async (month: string, name: string) =>
  (await app.budgetRow(month, name)).planned_amount_cents as number

export const row = (name: string) => page().locator('li.bud-row', { has: page().getByLabel(`${name} planned amount`) })
export const field = (name: string) => row(name).locator('textarea')
export const addLink = (name: string) => row(name).getByRole('button', { name: /Add a note/u })
export const fold = (label: string) => page().locator('.bud-fold', { hasText: label })
export const monthBox = () => page().getByRole('textbox', { name: ASK })
export const barText = () => page().locator('.bud-sum')
export const saveButton = () => page().getByRole('button', { name: 'Save plan' })
export const savedStatus = () => page().locator('.bud-actions .setup-saved')
export const planFor = (month: string) =>
  page().getByRole('group', { name: 'Plan for' }).getByRole('button', { name: month })
export const box = async (target: Locator) => (await target.boundingBox())!

export async function openPlan(viewport = PHONE) {
  await page().setViewportSize(viewport)
  await page().goto(`${app.base}/setup`)
  await expect(page().locator('.bud-fold').first()).toBeVisible()
  await expect(page().getByRole('heading', { name: 'Budget' })).toBeVisible()
}

export async function openAllGroups() {
  const folds = await page().locator('.bud-fold').all()
  await Promise.all(
    folds.map(async (f) => {
      if ((await f.getAttribute('aria-expanded')) === 'false') await f.click()
    }),
  )
}

async function seedRules() {
  const rules = [
    ['salaris voorbeeld', 'Salary'],
    ['albert heijn', groceries],
    ['sample vet', pets],
    ['sample energy', energy],
    ['sample bakery', eatingOut],
    ['sample clothes', gifts],
    ['sample broker', saving],
  ]
  await Promise.all(rules.map(([pattern, category]) => app.addRule(pattern, category)))
}

function spendRows(day: string, tag: string, cents: number[]) {
  const shops = ['Albert Heijn 1234', 'Sample Vet Clinic', 'Sample Energy NV', 'Sample Bakery', 'Sample Clothes Shop']
  return [
    ...shops.map((shop, i) => ingRow(day, shop, -cents[i], `${tag} ${i}`)),
    ingRow(day, 'Sample Broker', -30000, `${tag} broker`),
  ]
}

async function seedBank() {
  const pay = ['2026-08-24', '2026-09-24', '2026-10-24'].map((day) =>
    ingRow(day, 'Salaris Voorbeeld BV', 300000, `pay ${day}`),
  )
  await app.importCsv(
    ingCsv([
      ...pay,
      ...spendRows('2026-10-05', 'oct', [36600, 124000, 14500, 21200, 3800]),
      ...spendRows('2026-09-05', 'sep', [34000, 6000, 14000, 15000, 9000]),
      ...spendRows('2026-11-05', 'nov', [5000, 0, 14500, 2000, 0]),
    ]),
  )
}

export async function boot(browser: Browser) {
  held.app = new App({ port: port(0), fakeClaude: true })
  app.clock(NOW)
  await app.start()
  await app.useRunner('script', 'script', 'bubble')
  await seedRules()
  await seedBank()
  held.page = await browser.newPage({ viewport: PHONE })
}

export async function shutdown() {
  await held.page?.close()
  await app.stop()
  app.destroy()
}

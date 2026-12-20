import { test, expect } from '@playwright/test'
import {
  MONTH,
  addLink,
  app,
  barText,
  boot,
  energy,
  field,
  gifts,
  idOf,
  monthBox,
  openAllGroups,
  openPlan,
  page,
  patchPlan,
  pets,
  planFor,
  planned,
  row,
  saveButton,
  savedStatus,
  shutdown,
  stored,
  wipeNotes,
} from './plan-notes/kit'
import { shot } from './fixtures'

// Plan notes R-006: notes are saved with the plan, counted in the bar, and kept when a save fails.
test.describe.configure({ mode: 'serial' })
test.beforeAll(({ browser }) => boot(browser))
test.afterAll(shutdown)

const amount = (name: string) => row(name).getByLabel(`${name} planned amount`)

test('R-006: changing only a note enables Save plan, says "1 note", and locks the month toggle', async () => {
  await openPlan()
  await expect(saveButton()).toBeDisabled()
  await expect(barText()).toHaveCount(0)
  await monthBox().fill('Dentist in week 3')
  await expect(saveButton()).toBeEnabled()
  await expect(barText()).toContainText('1 note')
  await expect(barText()).not.toContainText('change')
  await expect(planFor('December')).toBeDisabled()
  await expect(page().getByText('Save or undo to plan another month.')).toBeVisible()
})

test('R-006: Undo discards the typed note', async () => {
  await page().getByRole('button', { name: 'Undo' }).click()
  await expect(monthBox()).toHaveValue('')
  await expect(saveButton()).toBeDisabled()
  await expect(planFor('December')).toBeEnabled()
  expect(stored()).toEqual([])
})

test('R-006: the bar counts amounts and notes together', async () => {
  await openAllGroups()
  await amount(gifts).fill('150')
  await addLink(gifts).click()
  await field(gifts).fill('Sinterklaas')
  await addLink(pets).click()
  await field(pets).fill('Vet check-up')
  await expect(barText()).toContainText('1 change, 2 notes')
  await shot(page(), 'plan-notes-bar-phone')
})

test('R-006: a failed save shows the error and keeps the typed notes in their fields', async () => {
  await page().route('**/api/plan-notes', (route) =>
    route.request().method() === 'PUT'
      ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"detail":"boom"}' })
      : route.continue(),
  )
  await saveButton().click()
  await expect(page().locator('.setup-error').first()).toBeVisible()
  await expect(field(pets)).toHaveValue('Vet check-up')
  await expect(field(gifts)).toHaveValue('Sinterklaas')
  expect(stored()).toEqual([])
  await expect(planFor('December')).toBeDisabled()
  await page().unroute('**/api/plan-notes')
})

test('R-006: saving again stores the amount and both notes', async () => {
  await saveButton().click()
  await expect(savedStatus()).toHaveText(/Saved/u)
  expect(await planned(MONTH, gifts)).toBe(15000)
  expect(stored().map((r) => [r[0], r[2]])).toEqual(
    expect.arrayContaining([
      [await idOf(pets), 'Vet check-up'],
      [await idOf(gifts), 'Sinterklaas'],
    ]),
  )
  await expect(barText()).toHaveCount(0)
})

test('R-006: notes are optional, an amount alone saves and adds no note rows', async () => {
  const before = stored().length
  await amount(energy).fill('210')
  await expect(barText()).toContainText('1 change')
  await expect(barText()).not.toContainText('note')
  await saveButton().click()
  await expect(savedStatus()).toHaveText(/Saved/u)
  expect(await planned(MONTH, energy)).toBe(21000)
  expect(stored().length).toBe(before)
  await patchPlan((await app.budgetRow(MONTH, gifts)).id, 10000)
  await wipeNotes()
})

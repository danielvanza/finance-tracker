import { test, expect } from '@playwright/test'
import {
  DESKTOP,
  LAST,
  MONTH,
  NOW,
  addLink,
  app,
  barText,
  box,
  boot,
  eatingOut,
  energy,
  field,
  fold,
  gifts,
  groceries,
  idOf,
  openAllGroups,
  openPlan,
  page,
  pets,
  planFor,
  putNote,
  row,
  saveButton,
  savedStatus,
  saving,
  shutdown,
  stored,
  wipeNotes,
} from './plan-notes/kit'
import { shot } from './fixtures'

// Plan notes R-003, R-004, R-005: a row shows last month, folded groups open themselves, "Add a note".
test.describe.configure({ mode: 'serial' })
test.beforeAll(async ({ browser }) => {
  await boot(browser)
  await putNote(LAST, await idOf(pets), 'Dog surgery, one-off')
  await putNote(LAST, await idOf(eatingOut), 'Anniversary dinner')
})
test.afterAll(shutdown)

const amount = (name: string) => row(name).getByLabel(`${name} planned amount`)

test('R-005: groups with an overrun or a note open themselves, a quiet one stays folded', async () => {
  await openPlan()
  await expect(fold('Needs')).toHaveAttribute('aria-expanded', 'true')
  await expect(fold('Wants')).toHaveAttribute('aria-expanded', 'true')
  await expect(fold('Savings')).toHaveAttribute('aria-expanded', 'false')
})

test('R-003: spent, a red overrun, and last month note with this month field', async () => {
  const petsRow = row(pets)
  await expect(petsRow).toContainText(/Spent €1[.,]240 last month/u)
  await expect(petsRow.locator('.bud-over')).toHaveText(/€1[.,]140 more than planned/u)
  await expect(petsRow.locator('.bud-over')).toHaveClass(/is-over/u)
  await expect(petsRow.locator('.bud-last-note')).toContainText('October: Dog surgery, one-off')
  await expect(field(pets)).toHaveAttribute('placeholder', 'Note for November')
})

test('R-003: a small overrun is amber and differs from red; under plan has no overrun text', async () => {
  const amber = row(groceries).locator('.bud-over')
  await expect(amber).toHaveText('€16 more than planned')
  await expect(amber).toHaveClass(/is-watch/u)
  await expect(row(eatingOut).locator('.bud-over')).toHaveClass(/is-watch/u)
  const colours = await Promise.all(
    [row(pets).locator('.bud-over'), amber].map((l) => l.evaluate((el) => getComputedStyle(el).color)),
  )
  expect(colours[0]).not.toBe(colours[1])
  await expect(row(energy)).toContainText(/Spent €145 last month/u)
  await expect(row(energy).locator('.bud-over')).toHaveCount(0)
})

test('R-003: the "was" fragment keeps working, and savings say saved with no overrun', async () => {
  await amount(gifts).fill('150')
  await expect(row(gifts)).toContainText(/Spent €38 last month · was €100/u)
  await amount(gifts).fill('100')
  await fold('Savings').click()
  await expect(row(saving)).toContainText(/Saved €300 last month/u)
  await expect(row(saving).locator('.bud-over')).toHaveCount(0)
  await fold('Savings').click()
})

test('R-004: a row with no notes shows only "Add a note" (44px), and the tap opens a focused field', async () => {
  const quiet = row(energy)
  await expect(field(energy)).toHaveCount(0)
  expect((await box(addLink(energy))).height).toBeGreaterThanOrEqual(44)
  const before = await box(quiet)
  await addLink(energy).click()
  await expect(field(energy)).toBeFocused()
  expect((await box(quiet)).height).toBeGreaterThanOrEqual(before.height)
  expect(before.height).toBeLessThan((await box(row(pets))).height)
  await expect(addLink(energy)).toHaveCount(0)
  await shot(page(), 'plan-notes-rows-phone')
})

test('R-004: a row with only last month note already has the field; a saved note shows after a reload', async () => {
  await expect(field(eatingOut)).toBeVisible()
  await field(energy).fill('Boiler check in week 2')
  await saveButton().click()
  await expect(savedStatus()).toHaveText(/Saved/u)
  await openPlan()
  await expect(field(energy)).toHaveValue('Boiler check in week 2')
  await expect(addLink(energy)).toHaveCount(0)
  await expect(addLink(gifts)).toBeVisible()
  await expect(field(gifts)).toHaveCount(0)
})

test('R-005: opening and closing by hand works, and a group opened by hand stays open while editing', async () => {
  await fold('Needs').click()
  await expect(fold('Needs')).toHaveAttribute('aria-expanded', 'false')
  await fold('Needs').click()
  await expect(fold('Needs')).toHaveAttribute('aria-expanded', 'true')
  await fold('Savings').click()
  await addLink(saving).click()
  await field(saving).fill('Aim for 300')
  await field(saving).fill('')
  await expect(fold('Savings')).toHaveAttribute('aria-expanded', 'true')
  await expect(field(saving)).toBeVisible()
  await field(eatingOut).fill('')
  await expect(fold('Wants')).toHaveAttribute('aria-expanded', 'true')
  await expect(barText()).toHaveCount(0)
})

test('R-005: a note alone opens a group that is otherwise quiet', async () => {
  await putNote(MONTH, await idOf(saving), 'Top up after the bonus')
  await openPlan()
  await expect(fold('Savings')).toHaveAttribute('aria-expanded', 'true')
  await putNote(MONTH, await idOf(saving), '')
})

test('R-003: when the list has room the row is three columns: name and spent, notes, amount', async () => {
  await openPlan({ width: 900, height: 900 })
  await openAllGroups()
  await Promise.all(
    [pets, energy].map(async (name) => {
      const [label, notes, planned] = await Promise.all([
        box(row(name).locator('.bud-name')),
        box(row(name).locator('.bud-notes')),
        box(amount(name)),
      ])
      expect(notes.x).toBeGreaterThan(label.x + label.width - 2)
      expect(planned.x).toBeGreaterThan(notes.x + notes.width - 2)
    }),
  )
  const [lastLine, thisField] = await Promise.all([box(row(pets).locator('.bud-last-note')), box(field(pets))])
  expect(thisField.y).toBeGreaterThan(lastLine.y + lastLine.height - 1)
  await row(pets).scrollIntoViewIfNeeded()
  await shot(page(), 'plan-notes-rows-wide-panel')
})

test('R-003: beside Categories (a narrow list) the row stacks so the name keeps its room', async () => {
  await openPlan(DESKTOP)
  await openAllGroups()
  const [label, notes] = await Promise.all([box(row(pets).locator('.bud-name')), box(row(pets).locator('.bud-notes'))])
  expect(notes.y).toBeGreaterThan(label.y + label.height - 1)
  expect(label.width).toBeGreaterThan(200)
  await row(pets).scrollIntoViewIfNeeded()
  await shot(page(), 'plan-notes-rows-desktop')
})

test('R-001: last month note on a row can be edited, saved with the plan, and leaves this month alone', async () => {
  await openPlan()
  await page()
    .getByRole('button', { name: `Edit ${pets} note for October` })
    .click()
  const edit = page().getByRole('textbox', { name: `${pets} note for October` })
  await expect(edit).toHaveValue('Dog surgery, one-off')
  await edit.fill('Dog surgery, one-off. Insurance paid half.')
  await expect(barText()).toContainText('1 note')
  await saveButton().click()
  await expect(savedStatus()).toHaveText(/Saved/u)
  const pet = await idOf(pets)
  expect(stored().find((r) => r[0] === pet && r[1] === '2026-10-01')?.[2]).toBe(
    'Dog surgery, one-off. Insurance paid half.',
  )
  expect(stored().some((r) => r[0] === pet && r[1] === '2026-11-01')).toBe(false)
  await openPlan()
  await expect(row(pets).locator('.bud-last-note')).toContainText('Insurance paid half.')
  await putNote(LAST, pet, 'Dog surgery, one-off')
})

test('R-003: no spent figure when last month is still running, its note still shows', async () => {
  await wipeNotes()
  await putNote(MONTH, await idOf(pets), 'Dog surgery')
  await openPlan()
  await planFor('December').click()
  await expect(planFor('December')).toHaveAttribute('aria-pressed', 'true')
  await openAllGroups()
  await expect(row(pets).locator('.bud-last-note')).toContainText('November: Dog surgery')
  await expect(field(pets)).toHaveValue('')
  await expect(page().locator('.bud-name small', { hasText: 'last month' })).toHaveCount(0)
  await expect(page().locator('.bud-over')).toHaveCount(0)
})

test('R-003: no spent figure when last month is not fully imported, its note still shows', async () => {
  app.clock('2026-12-01T12:00')
  await openPlan()
  const pace = await app.json<{ current_month: string; behind_months: string[] }>('/dashboard/pace')
  expect(pace.current_month).toBe('2026-12')
  expect(pace.behind_months).toContain(MONTH)
  await openAllGroups()
  await expect(row(pets).locator('.bud-last-note')).toContainText('November: Dog surgery')
  await expect(page().locator('.bud-name small', { hasText: 'last month' })).toHaveCount(0)
  await expect(page().locator('.bud-over')).toHaveCount(0)
  await expect(fold('Needs')).toHaveAttribute('aria-expanded', 'true')
  app.clock(NOW)
})

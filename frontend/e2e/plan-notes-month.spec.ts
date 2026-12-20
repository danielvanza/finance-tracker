import { test, expect } from '@playwright/test'
import {
  ASK,
  DESKTOP,
  LAST,
  MONTH,
  PHONE,
  barText,
  box,
  boot,
  monthBox,
  idOf,
  openAllGroups,
  openPlan,
  page,
  pets,
  putNote,
  row,
  saveButton,
  savedStatus,
  shutdown,
  stored,
  wipeNotes,
} from './plan-notes/kit'
import { shot } from './fixtures'

// Plan notes R-002: the month note, and both themes keeping the same layout.
test.describe.configure({ mode: 'serial' })
test.beforeAll(({ browser }) => boot(browser))
test.afterAll(shutdown)

const heading = () => page().getByRole('heading', { name: /What.s different this month\?/u })
const stillSaved = (month: string, category: number | null) =>
  stored().find((r) => r[0] === category && r[1] === `${month}-01`)?.[2]

test('R-002: with nothing written there is no well and no "nothing here" line, and the order is dates, note, balance', async () => {
  await openPlan()
  await expect(page().locator('.bud-well')).toHaveCount(0)
  await expect(page().locator('.bud-month-note')).not.toContainText(/no notes|nothing/iu)
  await expect(heading()).toBeVisible()
  const dates = await box(page().locator('.setup-panel:has(.bud-month-note) > .setup-note'))
  const note = await box(page().locator('.bud-month-note'))
  const balance = await box(page().locator('.bud-balance'))
  expect(note.y).toBeGreaterThan(dates.y + dates.height - 1)
  expect(balance.y).toBeGreaterThan(note.y + note.height - 1)
  await shot(page(), 'plan-notes-month-note-empty-phone')
})

test('R-002: earlier notes sit in a well above the heading, which is above the box; only last month has Edit', async () => {
  await putNote(LAST, null, 'Dog surgery in week 2, boiler serviced. Two payments came late.')
  await putNote('2025-11', null, 'Sinterklaas gifts, new tyres.')
  await openPlan()
  const well = page().locator('.bud-well')
  await expect(well).toContainText('October')
  await expect(well).toContainText('Dog surgery in week 2')
  await expect(well).toContainText('November 2025')
  await expect(well).toContainText('Sinterklaas gifts, new tyres.')
  await expect(well.getByRole('button', { name: /^Edit/u })).toHaveCount(1)
  await expect(well.locator('textarea')).toHaveCount(0)
  const wellBox = await box(well)
  const title = await box(heading())
  const input = await box(monthBox())
  expect(title.y).toBeGreaterThan(wellBox.y + wellBox.height - 1)
  expect(input.y).toBeGreaterThan(title.y + title.height - 1)
  await shot(page(), 'plan-notes-month-note-phone')
})

test('R-002: saved text survives a reload', async () => {
  await openPlan()
  await monthBox().fill('Dentist in week 3, gifts for Sinterklaas')
  await saveButton().click()
  await expect(savedStatus()).toHaveText(/Saved/u)
  expect(stillSaved(MONTH, null)).toBe('Dentist in week 3, gifts for Sinterklaas')
  await openPlan()
  await expect(monthBox()).toHaveValue('Dentist in week 3, gifts for Sinterklaas')
})

test('R-002: editing last month note leaves this month and last year alone', async () => {
  await openPlan()
  const well = page().locator('.bud-well')
  await well.getByRole('button', { name: /Edit October note/u }).click()
  const edit = well.getByRole('textbox', { name: 'October note' })
  await expect(edit).toHaveValue(/Dog surgery in week 2/u)
  await edit.fill('Dog surgery in week 2. Payments came late.')
  await expect(barText()).toContainText('1 note')
  await saveButton().click()
  await expect(savedStatus()).toHaveText(/Saved/u)
  expect(stillSaved(LAST, null)).toBe('Dog surgery in week 2. Payments came late.')
  expect(stillSaved(MONTH, null)).toBe('Dentist in week 3, gifts for Sinterklaas')
  expect(stillSaved('2025-11', null)).toBe('Sinterklaas gifts, new tyres.')
})

test('R-002: on desktop the two earlier notes sit side by side', async () => {
  await openPlan(DESKTOP)
  const sections = page().locator('.bud-well section')
  await expect(sections).toHaveCount(2)
  const [first, second] = await Promise.all([box(sections.nth(0)), box(sections.nth(1))])
  expect(Math.abs(first.y - second.y)).toBeLessThan(2)
  expect(second.x).toBeGreaterThan(first.x + first.width - 2)
  await shot(page(), 'plan-notes-month-note-desktop')
  await openPlan({ width: 900, height: 900 })
  await shot(page(), 'plan-notes-month-note-wide-panel')
})

test('both themes: the night theme has the same layout', async () => {
  await putNote(LAST, await idOf(pets), 'Dog surgery, one-off')
  await openPlan(DESKTOP)
  const day = await box(page().locator('.bud-month-note'))
  const dayRow = await box(row(pets))
  await page().evaluate(() => {
    document.documentElement.dataset.theme = 'night'
  })
  await openAllGroups()
  const night = await box(page().locator('.bud-month-note'))
  expect([night.x, night.width, night.height]).toEqual([day.x, day.width, day.height])
  expect((await box(row(pets))).height).toBe(dayRow.height)
  await shot(page(), 'plan-notes-night-desktop')
  await page().setViewportSize(PHONE)
  await shot(page(), 'plan-notes-night-phone')
  await wipeNotes()
})

test('R-002: the month note title is the question the household asked for', async () => {
  await openPlan()
  await expect(monthBox()).toHaveAttribute('aria-labelledby', 'month-note-label')
  await expect(page().locator('#month-note-label')).toHaveText(ASK)
})

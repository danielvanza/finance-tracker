import { test, expect } from '@playwright/test'
import {
  MONTH,
  app,
  boot,
  field,
  idOf,
  notesOf,
  openPlan,
  patchPlan,
  pets,
  putNote,
  putRaw,
  shutdown,
  stored,
  wipeNotes,
} from './plan-notes/kit'

// Plan notes R-001: a category note per financial month, through the API and the Plan page, on a throwaway app.
test.describe.configure({ mode: 'serial' })
test.beforeAll(({ browser }) => boot(browser))
test.afterAll(shutdown)

test('R-001: a note is saved, trimmed, and is in the field after a reload', async () => {
  const id = await idOf(pets)
  await putNote(MONTH, id, '  Dog surgery  ')
  expect((await notesOf(MONTH)).filter((n) => n.category_id === id)).toEqual([
    { category_id: id, month: MONTH, text: 'Dog surgery' },
  ])
  expect(stored()).toEqual([[id, '2026-11-01', 'Dog surgery']])
  await openPlan()
  await expect(field(pets)).toHaveValue('Dog surgery')
})

test('R-001: changing a plan amount never changes a note', async () => {
  const id = await idOf(pets)
  const budget = await app.budgetRow(MONTH, pets)
  await patchPlan(budget.id, 12000)
  expect(stored()).toEqual([[id, '2026-11-01', 'Dog surgery']])
  await patchPlan(budget.id, 10000)
  expect(stored()).toEqual([[id, '2026-11-01', 'Dog surgery']])
})

test('R-001: a month with no amount of its own takes a note, and nothing is copied into the next month', async () => {
  const id = await idOf(pets)
  await putNote('2027-03', id, 'Holiday kennel')
  expect(stored().map((r) => [r[1], r[2]])).toEqual([
    ['2026-11-01', 'Dog surgery'],
    ['2027-03-01', 'Holiday kennel'],
  ])
  expect(await notesOf('2026-12')).toEqual([{ category_id: id, month: MONTH, text: 'Dog surgery' }])
  expect(stored().some((r) => r[1] === '2026-12-01')).toBe(false)
})

test('R-001: empty or blank text clears the note', async () => {
  const id = await idOf(pets)
  await putNote('2027-03', id, '')
  await putNote(MONTH, id, '   ')
  expect(stored()).toEqual([])
  expect(await notesOf(MONTH)).toEqual([])
})

test('R-001: a missing category, a category with no plan, a bad month and too much text are refused', async () => {
  const id = await idOf(pets)
  expect((await putRaw({ month: MONTH, category_id: 99_999, text: 'x' })).status).toBe(404)
  expect((await putRaw({ month: MONTH, category_id: await idOf('Salary'), text: 'x' })).status).toBe(422)
  expect((await putRaw({ month: 'soon', category_id: id, text: 'x' })).status).toBe(422)
  expect((await putRaw({ month: MONTH, category_id: id, text: 'x'.repeat(2001) })).status).toBe(422)
  expect(stored()).toEqual([])
  await wipeNotes()
})

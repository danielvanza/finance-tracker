import { execFile } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'
import { test, expect } from '@playwright/test'
import { lastPending, openChat, repo, say, script, shot } from './fixtures'
import {
  MONTH,
  PHONE,
  app,
  boot,
  idOf,
  page,
  pets,
  planned,
  putNote,
  shutdown,
  stored,
  wipeNotes,
} from './plan-notes/kit'

// Plan notes R-007: the chat sets, clears and reads notes (botkit's scripted model makes the tool calls).
test.describe.configure({ mode: 'serial' })
test.beforeAll(({ browser }) => boot(browser))
test.afterAll(shutdown)

const propose = (summary: string, args: object) =>
  script(['make_change', { kind: 'plan_note.set', summary, args }], 'SCRIPT-SAY Here it is.')
const applied = () => page().locator('[data-state="applied"]').last()

async function viewResults(sqls: string[]): Promise<{ results: { rows: unknown[][] }[] }> {
  const code = [
    'import json, sys',
    'from assistant import queries',
    'v = queries.Views()',
    'try:',
    '    print(json.dumps({"results": [v.run(f"q{i + 1}", s) for i, s in enumerate(json.loads(sys.argv[1]))]}, default=str))',
    'finally:',
    '    v.close()',
  ].join('\n')
  const backend = path.join(repo, 'backend')
  const { stdout } = await promisify(execFile)(
    path.join(backend, '.venv', 'bin', 'python'),
    ['-c', code, JSON.stringify(sqls)],
    {
      cwd: backend,
      env: {
        PATH: '/usr/bin:/bin',
        HOME: process.env.HOME,
        LANG: 'C.UTF-8',
        DATABASE_URL: `sqlite:///${path.join(path.dirname(app.botDb), 'finance.db')}`,
      },
    },
  )
  return JSON.parse(stdout.trim().split('\n').at(-1)!)
}

const askNotes = async (month: string) => {
  const sql = `SELECT month, category, note FROM plan_notes WHERE month = '${month}'`
  await say(page(), script(['run_query', { doing: 'Looking at the notes', queries: [sql] }], 'SCRIPT-SAY Looked.'))
  return viewResults([sql])
}

test('R-007: a category note comes as a card with a preview; Apply writes it and it shows on Plan', async () => {
  const petsId = await idOf(pets)
  await page().goto(app.base)
  await openChat(page())
  await say(page(), propose('Note dog surgery on Pets.', { category_id: petsId, month: MONTH, text: 'dog surgery' }))
  const card = lastPending(page())
  await expect(card).toContainText('Note for Medical & Healthcare, November 2026')
  await expect(card).toContainText('dog surgery')
  expect(stored()).toEqual([])
  await card.getByRole('button', { name: 'Apply' }).click()
  await expect(applied()).toContainText('Done.')
  expect(stored()).toEqual([[petsId, '2026-11-01', 'dog surgery']])
  expect(await planned(MONTH, pets)).toBe(10000)
  await expect(applied().getByRole('button', { name: 'Apply' })).toHaveCount(0)
})

test('R-007: the note is on the Plan page', async () => {
  const plan = await page().context().browser()!.newPage({ viewport: PHONE })
  await plan.goto(`${app.base}/setup`)
  const row = plan.locator('li.bud-row', { has: plan.getByLabel(`${pets} planned amount`) })
  await expect(row.locator('textarea')).toHaveValue('dog surgery')
  await plan.close()
})

test('R-007: Undo offers a card that puts it back; Apply removes the note', async () => {
  await applied().getByRole('button', { name: 'Undo' }).click()
  const undo = lastPending(page())
  await expect(undo).toContainText('Note for Medical & Healthcare, November 2026')
  expect(stored()).toHaveLength(1)
  await undo.getByRole('button', { name: 'Apply' }).click()
  await expect.poll(() => stored(), { timeout: 15_000 }).toEqual([])
})

test('R-007: the month note can be set and cleared, and a change that changes nothing is refused', async () => {
  await say(page(), propose('Note the month.', { month: MONTH, text: 'Dentist in week 3' }))
  const monthCard = lastPending(page())
  await expect(monthCard).toContainText('Month note for November 2026')
  await monthCard.getByRole('button', { name: 'Apply' }).click()
  await expect.poll(() => stored(), { timeout: 15_000 }).toEqual([[null, '2026-11-01', 'Dentist in week 3']])
  await say(page(), propose('Clear the month note.', { month: MONTH, text: '' }))
  const clear = lastPending(page())
  await expect(clear).toContainText('Removed')
  await clear.getByRole('button', { name: 'Apply' }).click()
  await expect.poll(() => stored(), { timeout: 15_000 }).toEqual([])
  await say(page(), propose('Clear what is not there.', { month: MONTH, text: '' }))
  await expect(page().locator('.bk-thread')).toContainText('The app would not take that as it was')
  expect(stored()).toEqual([])
})

test('R-007: the lookup tool returns a month notes, and none for a month without notes', async () => {
  await putNote('2026-09', await idOf(pets), 'Kennel while away')
  expect((await askNotes('2026-09')).results[0].rows).toEqual([['2026-09', pets, 'Kennel while away']])
  expect((await askNotes('2026-08')).results[0].rows).toEqual([])
  await expect(page().locator('.bk-thread')).not.toContainText(/error|could not/iu)
  await shot(page(), 'plan-notes-chat')
  await wipeNotes()
})

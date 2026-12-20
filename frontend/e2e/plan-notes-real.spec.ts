/* eslint-disable @typescript-eslint/no-explicit-any -- API responses in the test harness */
import { test, expect, type Page } from '@playwright/test'
import { App, ingCsv, ingRow, lastPending, openChat, port, say, shot } from './fixtures'

// Plan notes R-007 with the real Claude in its sandbox: it reads notes to answer, and makes a card to write one.
const app = new App({ port: port(0) })
const held: { page?: Page } = {}
const page = () => held.page!
const put = (month: string, category_id: number | null, text: string) =>
  app.json('/plan-notes', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ month, category_id, text }),
  })

async function ask(text: string) {
  const after = (await app.conversation('bubble')).messages.at(-1)?.id ?? 0
  await say(page(), text)
  let reply: any
  await expect
    .poll(
      async () => {
        const { messages } = await app.conversation('bubble')
        const asked = messages.find((m: any) => m.role === 'user' && m.id > after && m.text === text)
        if (asked?.status !== 'done') return false
        reply = messages.findLast((m: any) => m.role === 'assistant' && m.reply_to === asked.id)
        return Boolean(reply)
      },
      { timeout: 220_000, intervals: [400] },
    )
    .toBe(true)
  return reply
}

test.describe.configure({ mode: 'serial' })
test.beforeAll(async ({ browser }) => {
  await app.start()
  await Promise.all([
    app.addRule('albert heijn', 'Food - Essential'),
    app.addRule('sample vet', 'Medical & Healthcare'),
  ])
  await app.importCsv(
    ingCsv([
      ingRow('2026-09-05', 'Albert Heijn 1234', -8000, 'ah'),
      ingRow('2026-09-06', 'Sample Vet Clinic', -45000, 'vet'),
      ingRow('2026-08-05', 'Albert Heijn 1234', -7000, 'ah2'),
    ]),
  )
  const pets = (await app.category('Medical & Healthcare')).id
  await put('2026-09', pets, 'Kennel while we were away, vet check-up')
  await put('2026-09', null, 'Holiday in week 2, so little cooking')
  held.page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  await page().goto(app.base)
  await openChat(page())
})
test.afterAll(async () => {
  await app.stop()
  app.destroy()
})

test('R-007: it answers from the notes of a month', async () => {
  const reply = await ask('What was special about September 2026? Use what we wrote in the plan notes.')
  expect(reply.text).toMatch(/kennel/iu)
  expect(reply.text).toMatch(/holiday/iu)
  await expect(page().locator('.bk-thread')).toContainText(/kennel/iu)
  await shot(page(), 'plan-notes-real-answer')
})

test('R-007: it says plainly when a month has no notes', async () => {
  const reply = await ask('What was special about August 2026 according to our plan notes?')
  expect(reply.text).toMatch(/no (plan )?notes|nothing|didn.t (write|leave)|haven.t (written|left)|none/iu)
  expect(reply.text).not.toMatch(/kennel|holiday/iu)
})

test('R-007: asked to note something it makes a card that sets the note, and Apply writes it', async () => {
  const sql = "SELECT text FROM plan_notes WHERE month = '2026-11-01'"
  await ask('Please note "dog surgery" on Medical & Healthcare for November 2026.')
  const card = lastPending(page())
  await expect(card).toContainText('dog surgery')
  await expect(card).toContainText('November 2026')
  expect(app.value(sql)).toEqual([])
  await card.getByRole('button', { name: 'Apply' }).click()
  await expect.poll(() => app.value(sql), { timeout: 30_000 }).toEqual([['dog surgery']])
  await shot(page(), 'plan-notes-real-card')
})

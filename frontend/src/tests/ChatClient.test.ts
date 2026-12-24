import { afterEach, describe, expect, it, vi } from 'vitest'
import { chatClient } from '../chat/client'

const answers = (...given: Response[]) => {
  const fetching = vi.fn<typeof fetch>()
  for (const one of given) fetching.mockResolvedValueOnce(one)
  vi.stubGlobal('fetch', fetching)
}
const runner = (id: string, state: string) => ({ id, label: id, state, detail: '', models: [] })

afterEach(() => vi.unstubAllGlobals())

describe('The chat client', () => {
  it.each([
    ['a page instead of data', new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })],
    ['a refused sign-in', Response.json({ detail: 'Not signed in' }, { status: 401 })],
  ])('reads %s as signed out', async (_, answer) => {
    answers(answer)
    await expect(chatClient.sendMessage({ channel: 'bubble', text: 'Hello' })).rejects.toMatchObject({
      status: 401,
      message: 'You are signed out. Reload the page to sign in.',
    })
  })

  it('passes on other errors and data as they are', async () => {
    answers(Response.json({ detail: 'Too long.' }, { status: 422 }), Response.json({ messages: [] }))
    await expect(chatClient.newChat('bubble')).rejects.toMatchObject({ status: 422, message: 'Too long.' })
    await expect(chatClient.getConversation('bubble')).resolves.toEqual({ messages: [] })
  })

  it('lists no service that was never set up, but keeps a logged-out Claude and the chosen one', async () => {
    const runners = [
      runner('claude-cli', 'logged_out'),
      runner('claude-api', 'no_key'),
      runner('codex-cli', 'missing'),
      runner('openai-api', 'no_key'),
    ]
    answers(Response.json({ runners, selected: { runner: 'openai-api', model: 'x' } }))
    const listed = await chatClient.getRunners('bubble')
    expect(listed.runners.map((r) => r.id)).toEqual(['claude-cli', 'openai-api'])
  })
})

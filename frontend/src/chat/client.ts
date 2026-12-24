import { createClient, type BotClient } from 'bot-kit/client'
import { CHAT_BASE } from '../api'
import { SIGNED_OUT } from '../components/apiError'

const NEVER_SET_UP = new Set(['no_key', 'missing'])

const dataOnly: typeof fetch = async (input, init) => {
  const answer = await fetch(input, init)
  const isData = answer.headers.get('content-type')?.includes('json')
  if (answer.status !== 401 && (isData || !answer.ok)) return answer
  return Response.json({ detail: SIGNED_OUT }, { status: 401 })
}

const client = createClient(CHAT_BASE, { fetch: dataOnly })

/**
 * The chat's way to the backend. An answer that is a page instead of data is an error that says you are signed out, and
 * the model list leaves out services that were never set up, unless one is chosen.
 */
export const chatClient: BotClient = {
  ...client,
  async getRunners(channel) {
    const { runners, selected } = await client.getRunners(channel)
    return { selected, runners: runners.filter((r) => !NEVER_SET_UP.has(r.state) || r.id === selected?.runner) }
  },
}

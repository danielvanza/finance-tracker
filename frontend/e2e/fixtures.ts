/* eslint-disable @typescript-eslint/no-explicit-any -- API responses in the test harness */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { homedir, tmpdir } from 'node:os'
import { expect, type Locator, type Page } from '@playwright/test'

const here = import.meta.dirname
export const repo = path.resolve(here, '..', '..')
const backend = path.join(repo, 'backend')
const python = path.join(backend, '.venv', 'bin', 'python')
export const artifacts = process.env.E2E_ARTIFACTS ?? path.join(tmpdir(), 'hf-chat-e2e')
// The throwaway apps live here, not in /tmp: botkit's sandbox refuses a Claude home under a folder that holds a
// repository or agent instructions, and /tmp on this machine has a stray .git.
const scratch = process.env.E2E_TMP ?? path.join(homedir(), '.cache', 'hf-bot-kit-e2e')

// A stand-in for the claude CLI, used where a spec needs import sorting without the real login. The chat's scripted
// stand-in is botkit's `script` runner (SCRIPT-* lines).
const FAKE_CLAUDE = `#!/usr/bin/python3 -I
import json, os, sys, time
prompt = sys.stdin.read()
# A picture comes as one JSON message on stdin, and the answer goes back as a stream of JSON lines.
streamed = "--input-format" in sys.argv
picture = None
if streamed:
    parts = json.loads(prompt)["message"]["content"]
    prompt = next(p["text"] for p in parts if p["type"] == "text")
    image = next(p["source"] for p in parts if p["type"] == "image")
    picture = {"media_type": image["media_type"], "base64_chars": len(image["data"])}
with open("/sandbox/work/last-call.json", "w") as f:
    json.dump({"argv": sys.argv, "env": sorted(os.environ), "home": os.listdir("/home"),
               "real_login_visible": os.path.exists("/home/daniel/.claude"), "prompt": prompt, "picture": picture}, f)
with open("/sandbox/work/calls.jsonl", "a") as f:
    f.write(json.dumps({"argv": sys.argv, "prompt": prompt}) + chr(10))
def read(name, default=""):
    try:
        with open("/sandbox/work/" + name) as f: return f.read().strip()
    except OSError:
        return default
def done(text):
    if streamed:
        print(json.dumps({"type": "system", "subtype": "init"}))
    print(json.dumps({"type": "result", "result": text, "is_error": False}))
    sys.exit(0)
mode = read("mode", "reply")
delay = float(read("delay", "0"))
if delay: time.sleep(delay)
if mode == "logged_out":
    print(json.dumps({"is_error": True, "result": "Not logged in · Please run /login"})); sys.exit(1)
if mode == "limit":
    print(json.dumps({"is_error": True, "result": "Claude usage limit reached|1793000000"})); sys.exit(1)
if "--mcp-config" not in sys.argv:
    if "<work_so_far>" in prompt:  # writing up what was found after a stop
        done(read("wrapup", "I stopped early. So far I had found the scripted figures."))
    done(read("plain") or read("reply", "[]"))  # the categoriser during an import
import urllib.request
server = json.load(open("/sandbox/work/tools.json"))["mcpServers"]["finance"]
def rpc(method, params):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    req = urllib.request.Request(server["url"], body, {**server["headers"], "Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req))["result"]
TOOLS = {"overview": "month_overview", "query": "run_query", "propose": "propose_change", "choices": "show_choices", "chart": "show_chart"}
def call(step):
    fields = {k: v for k, v in step.items() if k not in ("kind", "text")}
    tool = TOOLS[step["kind"]]
    outcome = rpc("tools/call", {"name": tool, "arguments": fields})
    text = outcome["content"][0]["text"]
    with open("/sandbox/work/tool-calls.jsonl", "a") as f:
        f.write(json.dumps({"tool": tool, "args": fields, "isError": outcome["isError"], "text": text}) + chr(10))
    return outcome["isError"]
# A script is a list of steps, kept across runs: tool calls, each run ending at a reply (kind "answer").
# A single reply file is one run: its tool call, if any, then its text.
script = read("script")
if not script:
    reply = json.loads(read("reply", '{"kind":"answer","text":"Scripted answer."}'))
    if reply["kind"] != "answer":
        call(reply)
    done(reply.get("text", ""))
steps = json.loads(script)
at = int(read("script-at", "0"))
for _ in range(2000):
    if at >= len(steps):
        done("")
    step = steps[at]
    at += 1
    if not step.get("repeat"):
        with open("/sandbox/work/script-at", "w") as f: f.write(str(at))
    else:
        at -= 1  # a step that repeats until the run is ended from outside
    if step.get("delay"): time.sleep(step["delay"])
    if step["reply"]["kind"] == "answer":
        done(step["reply"]["text"])
    call(step["reply"])
done("")
`

// A stand-in for the claude CLI as the new app's sorter runs it (botkit's ClaudeCliRunner with no tools, in its
// sandbox): it answers with what the spec put in the private home (/sandbox/home/fake/…), or fails as told. The chat
// itself is scripted with botkit's `script` runner (SCRIPT-* lines), never with this.
const FAKE_SORTER = `#!/usr/bin/python3 -I
import json, os, sys, time
prompt = sys.stdin.read()
FAKE = "/sandbox/home/fake/"
def read(name, default=""):
    try:
        with open(FAKE + name) as f: return f.read().strip()
    except OSError:
        return default
try:
    with open(FAKE + "calls.jsonl", "a") as f:
        f.write(json.dumps({"argv": sys.argv, "prompt": prompt}) + chr(10))
except OSError:
    pass
def out(event):
    print(json.dumps(event), flush=True)
mode = read("mode", "reply")
delay = float(read("delay", "0"))
if delay: time.sleep(delay)
out({"type": "system", "subtype": "init", "tools": [], "mcp_servers": [], "permissionMode": "dontAsk"})
if mode == "logged_out":
    out({"type": "result", "is_error": True, "result": "Not logged in · Please run /login"}); sys.exit(1)
if mode == "limit":
    out({"type": "result", "is_error": True, "result": "Claude usage limit reached|1793000000"}); sys.exit(1)
if mode == "fail":
    sys.exit(1)
out({"type": "result", "is_error": False, "result": read("plain") or read("reply", "[]")})
`

/** The ports a spec may use: E2E_PORT_BASE (default 18800) and the ones after it. */
export const port = (i: number) => Number(process.env.E2E_PORT_BASE ?? 18800) + i

export type AppOptions = {
  port: number
  fakeClaude?: boolean
  env?: Record<string, string>
  /** Run another checkout's backend (the old app, for the side-by-side look check), with its own venv. */
  backend?: string
  /** That checkout's built frontend. */
  dist?: string
}

export class App {
  readonly base: string
  private proc?: ChildProcess
  private made?: string

  constructor(readonly options: AppOptions) {
    this.base = `http://127.0.0.1:${options.port}`
  }

  /** The app's throwaway folder, made on first use (a skipped spec makes none). */
  private get dir() {
    if (!this.made) {
      mkdirSync(scratch, { recursive: true })
      this.made = mkdtempSync(path.join(scratch, 'hf-e2e-'))
    }
    return this.made
  }

  get home() {
    return path.join(this.dir, 'claude')
  }

  async start() {
    // A server left behind by an earlier run would quietly answer for this one, with its own code.
    if (
      !this.proc &&
      (await fetch(`${this.base}/api/health`).then(
        () => true,
        () => false,
      ))
    ) {
      throw new Error(`Port ${this.options.port} is already taken by another app`)
    }
    mkdirSync(path.join(this.home, 'work'), { recursive: true })
    const env: NodeJS.ProcessEnv = {
      PATH: `${process.env.HOME}/.local/bin:/usr/local/bin:/usr/bin:/bin`,
      HOME: process.env.HOME,
      LANG: 'C.UTF-8',
      DATABASE_URL: `sqlite:///${path.join(this.dir, 'finance.db')}`,
      BOT_DB_PATH: this.botDb,
      // botkit's scripted model (SCRIPT-TOOL, SCRIPT-SAY, SCRIPT-SLOW, SCRIPT-FAIL lines) is in the picker as "Test script".
      FINANCE_SCRIPT_RUNNER: '1',
      FRONTEND_DIST: this.options.dist ?? path.join(repo, 'frontend', 'dist'),
      CLAUDE_CLI_HOME: this.home,
      CLAUDE_BIN: `${process.env.HOME}/.local/bin/claude`,
      AI_TIME_BUDGET_SECONDS: '240',
      // What the bot says unasked is switched on by the spec that checks it, with a clock it controls.
      NUDGES: 'off',
      FINANCE_CLOCK_FILE: path.join(this.dir, 'clock'),
      ...this.options.env,
    }
    if (this.options.fakeClaude) {
      const fake = path.join(this.dir, 'fake-claude')
      writeFileSync(fake, this.options.backend ? FAKE_CLAUDE : FAKE_SORTER)
      chmodSync(fake, 0o755)
      const credential = path.join(this.dir, 'fake-credentials.json')
      writeFileSync(credential, '{}')
      env.CLAUDE_BIN = fake
      env.CLAUDE_CREDENTIALS = credential
    }
    const dir = this.options.backend ?? backend
    this.proc = spawn(
      path.join(dir, '.venv', 'bin', 'uvicorn'),
      ['serve:app', '--host', '127.0.0.1', '--port', String(this.options.port)],
      {
        cwd: dir,
        env,
        stdio: process.env.E2E_VERBOSE ? 'inherit' : 'ignore',
      },
    )
    await expect
      .poll(
        async () => {
          try {
            return (await fetch(`${this.base}/api/health`)).status
          } catch {
            return 0
          }
        },
        { timeout: 30_000 },
      )
      .toBe(200)
    // The first-run tour dims the page for whoever has not seen it; these specs are about something else.
    await fetch(`${this.base}/api/tour`, { method: 'PUT' })
  }

  async stop() {
    this.proc?.kill('SIGTERM')
    await new Promise((resolve) => setTimeout(resolve, 400))
  }

  destroy() {
    if (this.made) rmSync(this.made, { recursive: true, force: true })
  }

  /** Set the app's clock (local time, such as 2026-11-15T18:30), or let it follow the real one again. */
  clock(at: string | null) {
    const file = path.join(this.dir, 'clock')
    if (at === null) rmSync(file, { force: true })
    else writeFileSync(file, at)
  }

  get botDb() {
    return path.join(this.dir, 'bot.db')
  }

  /** Rows read from the chat's own store (the bot kit's SQLite file). */
  botValue(query: string): any[] {
    const out = execFileSync(python, [
      '-c',
      'import json, sqlite3, sys; print(json.dumps(sqlite3.connect(sys.argv[1]).execute(sys.argv[2]).fetchall()))',
      this.botDb,
      query,
    ])
    return JSON.parse(out.toString())
  }

  /** Change the chat's own store directly (only to make a screen comparable, never to force a result). */
  botSql(statement: string, ...params: (string | number)[]) {
    execFileSync(python, [
      '-c',
      'import json, sqlite3, sys; db = sqlite3.connect(sys.argv[1]); db.execute(sys.argv[2], json.loads(sys.argv[3])); db.commit()',
      this.botDb,
      statement,
      JSON.stringify(params),
    ])
  }

  /** The chat as the bubble reads it. */
  conversation(channel: 'bubble' | 'telegram' = 'bubble'): Promise<any> {
    return this.json(`/chat/conversation?channel=${channel}`)
  }

  /** Which runner and model the channel's conversation uses from now on. */
  useRunner(runner: string, model: string, channel: 'bubble' | 'telegram' = 'bubble') {
    return this.post('/chat/runner', { channel, runner, model })
  }

  /** Sends a message through the API and waits until the reply has landed; returns the messages after it. */
  async ask(text: string, channel: 'bubble' | 'telegram' = 'bubble') {
    const sent = await this.post('/chat/messages', { channel, text })
    await this.settled(channel)
    return (await this.conversation(channel)).messages.filter((m: any) => m.id >= sent.id)
  }

  /** Sends a file, photo or voice note the way a chat does (multipart), and waits until it is dealt with. */
  async upload(
    kind: 'file' | 'photo' | 'voice',
    name: string,
    content: Buffer | string,
    caption = '',
    channel: 'bubble' | 'telegram' = 'bubble',
  ) {
    const form = new FormData()
    form.append('channel', channel)
    form.append('file', new Blob([content]), name)
    if (caption) form.append('caption', caption)
    const sent = await this.json(`/chat/uploads/${kind}`, { method: 'POST', body: form })
    await this.settled(channel)
    return (await this.conversation(channel)).messages.filter((m: any) => m.id >= sent.id)
  }

  /** One value read from the throwaway database. */
  value(query: string): unknown {
    const out = execFileSync(python, [
      '-c',
      'import json, sqlite3, sys; print(json.dumps(sqlite3.connect(sys.argv[1]).execute(sys.argv[2]).fetchall()))',
      path.join(this.dir, 'finance.db'),
      query,
    ])
    return JSON.parse(out.toString())
  }

  /** Change the throwaway database directly, to force a failure the app can't be talked into. */
  sql(statement: string) {
    execFileSync(python, [
      '-c',
      'import sqlite3, sys; db = sqlite3.connect(sys.argv[1]); db.execute(sys.argv[2]); db.commit()',
      path.join(this.dir, 'finance.db'),
      statement,
    ])
  }

  /** Every row of every table that holds the household's data, to prove nothing changed. */
  dump(): Record<string, unknown[]> {
    const dumpScript = [
      'import json, sqlite3, sys',
      'db = sqlite3.connect(sys.argv[1])',
      'tables = ["transactions", "transaction_splits", "categories", "rules", "budgets", "set_asides", "ignored_bills", "settings"]',
      'print(json.dumps({t: db.execute(f"SELECT * FROM {t} ORDER BY 1").fetchall() for t in tables}, default=str))',
    ].join('\n')
    return JSON.parse(execFileSync(python, ['-c', dumpScript, path.join(this.dir, 'finance.db')]).toString())
  }

  /** Where the fake reads its steering files: the old app's work folder, or the new app's private home. */
  private get fakeDir() {
    const dir = this.options.backend ? path.join(this.home, 'work') : path.join(this.home, 'home', 'fake')
    mkdirSync(dir, { recursive: true })
    return dir
  }

  /** Steer the fake Claude (the old app's whole fake; the new app's sorter: mode, delay, plain/reply). */
  fake(files: Record<string, string>) {
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(path.join(this.fakeDir, name), content)
    }
  }

  /** Every call the new app's fake sorter has had (argv and prompt), oldest first. */
  sorterCalls(): { argv: string[]; prompt: string }[] {
    const file = path.join(this.fakeDir, 'calls.jsonl')
    if (!existsSync(file)) return []
    return readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
  }

  lastCall(): any {
    return JSON.parse(readFileSync(path.join(this.home, 'work', 'last-call.json'), 'utf8'))
  }

  /** One run: a tool call such as a card, then the reply text; or only text, for kind answer. */
  fakeReply(reply: unknown) {
    this.fake({ mode: 'reply', delay: '0', script: '', reply: JSON.stringify(reply), 'tool-calls.jsonl': '' })
  }

  /** Claude's steps in order, kept across runs: tool calls, with each run ending at an answer. Forgets earlier calls. */
  script(steps: { reply: unknown; delay?: number; repeat?: boolean }[]) {
    this.fake({
      mode: 'reply',
      delay: '0',
      script: JSON.stringify(steps),
      'script-at': '0',
      'calls.jsonl': '',
      'tool-calls.jsonl': '',
    })
  }

  /** Every tool call the fake Claude has made since the last script(). */
  toolCalls(): { tool: string; args: any; isError: boolean; text: string }[] {
    return readFileSync(path.join(this.home, 'work', 'tool-calls.jsonl'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
  }

  /** Every result the query tool handed back, with its row labels taken off again. */
  queryResults(): any[] {
    return this.toolCalls()
      .filter((c) => c.tool === 'run_query' && !c.isError)
      .flatMap((c) => JSON.parse(c.text).results)
      .map((r) => (r.rows ? { ...r, columns: r.columns.slice(1), rows: r.rows.map((row: any[]) => row.slice(1)) } : r))
  }

  /** What the query tool last said about gaps in the data. */
  coverage(): any {
    const last = this.toolCalls().findLast((c) => c.tool === 'run_query' && !c.isError)!
    return JSON.parse(last.text).coverage
  }

  /** Every call the fake Claude has had since the last script(). */
  calls(): { argv: string[]; prompt: string }[] {
    return readFileSync(path.join(this.home, 'work', 'calls.jsonl'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
  }

  async json<T = any>(pathname: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${this.base}/api${pathname}`, init)
    if (!response.ok) throw new Error(`${pathname}: ${response.status} ${await response.text()}`)
    return response.json() as Promise<T>
  }

  post(pathname: string, body: unknown) {
    return this.json(pathname, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  }

  transactions(): Promise<any[]> {
    return this.json('/transactions')
  }

  async category(name: string): Promise<any> {
    const all = await this.json<any[]>('/categories')
    return all.find((c) => c.name === name)
  }

  async budgetRow(month: string, categoryName: string) {
    const rows = await this.json<any[]>(`/budget?month=${month}`)
    return rows.find((r) => r.category_name === categoryName)
  }

  async addRule(pattern: string, categoryName: string) {
    return this.post('/rules', { pattern, category_id: (await this.category(categoryName)).id })
  }

  async addManual(date: string, amountCents: number, description: string, categoryName: string, isRefund = false) {
    return this.post('/transactions', {
      date,
      amount_cents: amountCents,
      description,
      category_id: (await this.category(categoryName)).id,
      is_refund: isRefund,
    })
  }

  importCsv(csv: string) {
    const form = new FormData()
    form.append('file', new Blob([csv]), 'seed.csv')
    return this.json('/import/confirm', { method: 'POST', body: form })
  }

  /** Starts both chats afresh. */
  async newChats() {
    await this.post('/chat/new', { channel: 'bubble' })
    await this.post('/chat/new', { channel: 'telegram' })
  }

  /** Waits until nothing is queued or being worked on in a chat. */
  async settled(channel: 'bubble' | 'telegram' = 'bubble') {
    await expect
      .poll(
        async () => {
          const chat = await this.conversation(channel)
          return chat.busy || chat.messages.some((m: any) => m.status !== 'done')
        },
        { timeout: 240_000, intervals: [400] },
      )
      .toBe(false)
  }
}

// ---- Telegram's API, as far as the bot uses it ------------------------------------------------

export const DANIEL = 424242
export const PARTNER = 424243
export const STRANGER = 777001
export const GROUP = -1004242420000
export const TOKEN = '999:e2e-finance-bot-token'

/** `text` is what a person reads; `html` is what the bot sent, layout and all. */
type StubMessage = {
  message_id: number
  chat_id: number
  text: string
  html: string
  reply_markup?: any
  edits: string[]
  deleted?: boolean
}

const TAG = /<(\/?)(b|i|pre|blockquote)( expandable)?>/g

/** What Telegram would show for a message sent as HTML, or null when it would refuse to parse it. */
export function shownText(html: string): string | null {
  const open: string[] = []
  for (const tag of html.matchAll(TAG)) {
    if (!tag[1]) open.push(tag[2])
    else if (open.pop() !== tag[2]) return null
  }
  const bare = html.replaceAll(TAG, '')
  if (open.length > 0 || /<|>/.test(bare) || /&(?!(amp|lt|gt|quot);)/.test(bare)) return null
  return bare.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&')
}

export class TelegramStub {
  readonly base: string
  readonly sent: StubMessage[] = []
  readonly calls: string[] = []
  readonly files = new Map<string, Buffer>()
  readonly photos: { chat_id: string; body: Buffer }[] = []
  failPhotos = false
  lateButtonPresses = false
  garbledAcknowledge = false
  failSendContaining: string | null = null
  /** Messages whose layout Telegram would have refused. */
  readonly unreadable: string[] = []
  private updates: any[] = []
  private waiters: (() => void)[] = []
  private nextUpdate = 1
  private nextMessage = 1000
  private server: http.Server

  readonly port: number

  constructor(listenPort: number) {
    this.port = listenPort
    this.base = `http://127.0.0.1:${listenPort}`
    this.server = http.createServer((req, res) => this.handle(req, res))
  }

  start() {
    return new Promise<void>((resolve) => this.server.listen(this.port, '127.0.0.1', resolve))
  }
  stop() {
    this.server.closeAllConnections()
    return new Promise((resolve) => this.server.close(resolve))
  }

  private push(update: any) {
    this.updates.push({ update_id: this.nextUpdate++, ...update })
    this.waiters.splice(0).forEach((wake) => wake())
  }

  private reply(res: http.ServerResponse, result: unknown) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, result }))
  }

  /** The text a person would read, or null after refusing a layout Telegram could not parse. */
  private shown(body: any, res: http.ServerResponse): string | null {
    if (body.parse_mode !== 'HTML') return body.text
    const shown = shownText(body.text)
    if (shown === null) {
      this.unreadable.push(body.text)
      res.writeHead(400, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: false, description: "Bad Request: can't parse entities: unsupported start tag" }))
    }
    return shown
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    const url = req.url ?? ''
    if (url.startsWith(`/file/bot${TOKEN}/`)) {
      const name = decodeURIComponent(url.split('/').pop() ?? '')
      res.writeHead(200)
      res.end(this.files.get(name))
      return
    }
    const method = url.startsWith(`/bot${TOKEN}/`) ? url.split('/').pop()! : null
    if (!method) {
      res.writeHead(404)
      res.end()
      return
    }
    this.calls.push(method)
    if (method === 'sendPhoto') {
      if (this.failPhotos) {
        res.writeHead(400, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: false, description: 'Bad Request: photo refused' }))
        return
      }
      const raw = Buffer.concat(chunks)
      this.photos.push({ chat_id: /name="chat_id"\r\n\r\n(-?\d+)/.exec(raw.toString('latin1'))?.[1] ?? '', body: raw })
      this.reply(res, { message_id: this.nextMessage++ })
      return
    }
    const body = chunks.length > 0 ? JSON.parse(Buffer.concat(chunks).toString()) : {}
    switch (method) {
      case 'getUpdates': {
        const offset = body.offset ?? 0
        this.updates = this.updates.filter((u) => u.update_id >= offset)
        if (this.updates.length === 0) {
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 1000)
            this.waiters.push(() => {
              clearTimeout(timer)
              resolve()
            })
          })
        }
        this.reply(res, this.updates)
        return
      }
      case 'sendMessage': {
        if (this.failSendContaining && body.text.includes(this.failSendContaining)) {
          this.failSendContaining = null
          res.writeHead(429, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ ok: false, description: 'Too Many Requests' }))
          return
        }
        const shown = this.shown(body, res)
        if (shown === null) return
        const message: StubMessage = {
          message_id: this.nextMessage++,
          chat_id: body.chat_id,
          text: shown,
          html: body.text,
          reply_markup: body.reply_markup,
          edits: [],
        }
        this.sent.push(message)
        this.reply(res, { message_id: message.message_id, chat: { id: body.chat_id, type: 'private' }, text: shown })
        return
      }
      case 'editMessageText': {
        const shown = this.shown(body, res)
        if (shown === null) return
        const message = this.sent.find((m) => m.message_id === body.message_id)
        if (message) {
          message.edits.push(message.text)
          message.text = shown
          message.html = body.text
          message.reply_markup = body.reply_markup
        }
        this.reply(res, true)
        return
      }
      case 'deleteMessage': {
        const message = this.sent.find((m) => m.message_id === body.message_id)
        if (message) message.deleted = true
        this.reply(res, true)
        return
      }
      case 'answerCallbackQuery':
        if (this.garbledAcknowledge) {
          res.writeHead(502, { 'content-type': 'text/html' })
          res.end('<html>Bad Gateway</html>')
          return
        }
        if (this.lateButtonPresses) {
          res.writeHead(400, { 'content-type': 'application/json' })
          res.end(
            JSON.stringify({
              ok: false,
              description: 'Bad Request: query is too old and response timeout expired or query ID is invalid',
            }),
          )
          return
        }
        this.reply(res, true)
        return
      case 'getFile':
        this.reply(res, { file_id: body.file_id, file_path: `documents/${body.file_id}` })
        return
      default:
        this.reply(res, true)
    }
  }

  /** Someone writes in the household's group, unless another chat is named. */
  text(from: number, text: string, chatId = GROUP, chatType = 'supergroup') {
    this.push({
      message: { message_id: this.nextMessage++, from: { id: from }, chat: { id: chatId, type: chatType }, text },
    })
  }

  /** A private message to the bot. */
  private(from: number, text: string) {
    this.text(from, text, from, 'private')
  }

  document(from: number, name: string, content: string | Buffer) {
    const fileId = `f${this.nextMessage}`
    this.files.set(fileId, Buffer.from(content))
    this.push({
      message: {
        message_id: this.nextMessage++,
        from: { id: from },
        chat: { id: GROUP, type: 'supergroup' },
        document: { file_id: fileId, file_name: name },
      },
    })
  }

  voice(from: number, recording: Buffer) {
    const fileId = `v${this.nextMessage}`
    this.files.set(fileId, recording)
    this.push({
      message: {
        message_id: this.nextMessage++,
        from: { id: from },
        chat: { id: GROUP, type: 'supergroup' },
        voice: { file_id: fileId, duration: 4 },
      },
    })
  }

  /** A photo, as Telegram sends it: several sizes of one picture, with whatever was written under it. */
  photo(from: number, picture: Buffer, caption?: string) {
    const fileId = `p${this.nextMessage}`
    this.files.set(fileId, picture)
    this.files.set(`${fileId}small`, Buffer.from('thumbnail'))
    this.push({
      message: {
        message_id: this.nextMessage++,
        from: { id: from },
        chat: { id: GROUP, type: 'supergroup' },
        photo: [
          { file_id: `${fileId}small`, width: 90, file_size: 9 },
          { file_id: fileId, width: 1280, file_size: picture.length },
        ],
        ...(caption ? { caption } : {}),
      },
    })
  }

  /** Something the bot cannot read, such as a sticker. */
  other(from: number, field: string) {
    this.push({
      message: {
        message_id: this.nextMessage++,
        from: { id: from },
        chat: { id: GROUP, type: 'supergroup' },
        [field]: { file_id: 'x' },
      },
    })
  }

  tap(from: number, message: StubMessage, data: string, chatId = GROUP, chatType = 'supergroup') {
    this.push({
      callback_query: {
        id: `cb${this.nextUpdate}`,
        from: { id: from },
        data,
        message: { message_id: message.message_id, chat: { id: chatId, type: chatType }, text: message.text },
      },
    })
  }

  /** What the group shows right now: every message not deleted, as it currently reads. */
  showing() {
    return this.sent.filter((m) => !m.deleted && m.chat_id === GROUP)
  }

  async reply_after(count: number, match: (m: StubMessage) => boolean = () => true) {
    let found: StubMessage | undefined
    await expect
      .poll(
        () => {
          found = this.sent.slice(count).find((m) => match(m))
          return Boolean(found)
        },
        { timeout: 220_000, intervals: [300] },
      )
      .toBe(true)
    return found!
  }

  /** The next card the bot sent with this text: the live log also names a card it is preparing, but has no Apply. */
  card_after(count: number, text: string) {
    return this.reply_after(
      count,
      (m) =>
        m.text.includes(text) && (m.reply_markup?.inline_keyboard ?? []).flat().some((b: any) => b.text === 'Apply'),
    )
  }

  button(message: StubMessage, label: string) {
    const buttons = (message.reply_markup?.inline_keyboard ?? []).flat() as { text: string; callback_data: string }[]
    const button = buttons.find((b) => b.text === label || b.text.includes(label))
    if (!button) throw new Error(`no button ${label} on: ${message.text}`)
    return button.callback_data
  }
}

export function startBot(stub: TelegramStub, apiUrl: string) {
  const proc = spawn(python, ['telegram_bot.py'], {
    cwd: backend,
    env: {
      PATH: '/usr/bin:/bin',
      HOME: process.env.HOME,
      LANG: 'C.UTF-8',
      TELEGRAM_BOT_TOKEN: TOKEN,
      TELEGRAM_ALLOWED_USER_IDS: `${DANIEL},${PARTNER}`,
      TELEGRAM_GROUP_ID: String(GROUP),
      TELEGRAM_API_BASE: stub.base,
      FINANCE_API_URL: apiUrl,
    },
    stdio: process.env.E2E_VERBOSE ? 'inherit' : 'ignore',
  })
  return () => {
    proc.kill('SIGTERM')
  }
}

// ---- Dates and ING files ------------------------------------------------------------------------

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Dates around the financial month that starts on the 24th. */
export function monthDates() {
  const today = new Date()
  const start = new Date(today.getFullYear(), today.getMonth() + (today.getDate() >= 24 ? 0 : -1), 24)
  const label = new Date(start.getFullYear(), start.getMonth() + 1, 1)
  const previousLabel = new Date(start.getFullYear(), start.getMonth(), 1)
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  const add = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days)
  return {
    today: iso(today),
    label: key(label),
    previous: key(previousLabel),
    /** The label of the financial month this many months back. */
    back: (months: number) => key(new Date(label.getFullYear(), label.getMonth() - months, 1)),
    /** A day inside the financial month this many months back. */
    backDay: (months: number, day: number) =>
      iso(new Date(start.getFullYear(), start.getMonth() - months, start.getDate() + day)),
    inMonth: (day: number) => iso(add(start, day)),
    beforeMonth: (days: number) => iso(add(start, -days)),
  }
}

export function ingRow(date: string, description: string, cents: number, note = '') {
  const compact = date.replaceAll('-', '')
  const amount = (Math.abs(cents) / 100).toFixed(2).replace('.', ',')
  return `"${compact}";"${description}";"NL57INGB0000000000";"";"BA";"${cents < 0 ? 'Debit' : 'Credit'}";"${amount}";"Payment terminal";"${note}";"";""`
}

export const ING_HEADER =
  '"Date";"Name / Description";"Account";"Counterparty";"Code";"Debit/credit";"Amount (EUR)";"Transaction type";"Notifications";"Resulting balance";"Tag"'
export const ingCsv = (rows: string[]) => [ING_HEADER, ...rows].join('\n') + '\n'

// ---- Driving the bubble --------------------------------------------------------------------------

export async function openChat(page: Page) {
  await page.getByRole('button', { name: 'Open chat' }).click()
  await expect(page.locator('dialog.chat-dialog')).toBeVisible()
}

export async function say(page: Page, text: string) {
  await page.getByLabel('Message').fill(text)
  await page.getByRole('button', { name: 'Send' }).click()
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
export const monthName = (label: string) => `${MONTHS[Number(label.slice(5)) - 1]} ${label.slice(0, 4)}`

export const euro = (cents: number) =>
  `€${Math.floor(Math.abs(cents) / 100)
    .toString()
    .replaceAll(/\B(?=(\d{3})+$)/g, '.')},${String(Math.abs(cents) % 100).padStart(2, '0')}`

/** Nine months of synthetic bank rows, with a hole seven months back and a price change. */
export async function seedHistory(app: App, d: ReturnType<typeof monthDates>) {
  await app.addRule('albert heijn', 'Food - Essential')
  await app.addRule('salaris voorbeeld', 'Salary')
  await app.addRule('sample streaming', 'Recreation & Entertainment')
  await app.addRule('sample gym', 'Miscellaneous')
  await app.addRule('sample bakery', 'Food - Not Essential')
  await app.addRule('sample transfer', 'Internal Transfer')
  const rows: string[] = []
  for (const back of [0, 1, 2, 3, 4, 5, 6, 8]) {
    rows.push(
      ingRow(d.backDay(back, 0), 'Salaris Voorbeeld BV', 300000, `salary ${back}`),
      ingRow(d.backDay(back, 1), 'Albert Heijn 1234', -(10000 + (8 - back) * 500), `ah ${back}`),
      ingRow(d.backDay(back, 3), 'Sample Streaming', back >= 3 ? -1299 : -1599, `stream ${back}`),
      ingRow(d.backDay(back, 5), 'Sample Gym', -3500, `gym ${back}`),
    )
    if (back > 0) {
      rows.push(
        ingRow(d.backDay(back, 12), 'Sample Bakery', -450, `bakery ${back}`),
        ingRow(d.backDay(back, 20), 'Sample Bakery', -550, `bakery two ${back}`),
        ingRow(d.backDay(back, 27), 'Albert Heijn 1234', -2000, `ah late ${back}`),
      )
    }
  }
  rows.push(ingRow(d.today, 'Albert Heijn 1234', -1100, 'today'))
  await app.importCsv(ingCsv(rows))
}

export const thread = (page: Page) => page.locator('.bk-thread')
export const lastPending = (page: Page): Locator => page.locator('.bk-card[data-state="open"]').last()

/** The waiting card for a change, found by Claude's one-sentence summary of it or by words the card shows. */
export const pendingCard = (page: Page, text: string): Locator =>
  page
    .locator(`.bk-card[data-state="open"][data-summary*="${text.replaceAll('"', '\\"')}"]`)
    .or(page.locator('.bk-card[data-state="open"]', { hasText: text }))

/** A script for botkit's test runner: each tool call as `SCRIPT-TOOL name {json}`, then what it says. */
export function script(...lines: (string | [string, object])[]) {
  return lines
    .map((line) => (typeof line === 'string' ? line : `SCRIPT-TOOL ${line[0]} ${JSON.stringify(line[1])}`))
    .join('\n')
}

/** Presses a card's button and waits for that card, not an earlier one, to reach its result. */
export async function decide(page: Page, card: Locator, button: string, state = 'applied') {
  const results = page.locator(`[data-state="${state}"]`)
  const before = await results.count()
  await card.getByRole('button', { name: button }).click()
  await expect(results).toHaveCount(before + 1)
  return results.last()
}

export async function shot(page: Page, name: string) {
  if (!existsSync(artifacts)) mkdirSync(artifacts, { recursive: true })
  await page.screenshot({ path: path.join(artifacts, `${name}.png`) })
}

import Database from '@tauri-apps/plugin-sql'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type IpcMessage, loadIsolationHook } from '../isolationHook.testing.js'

/**
 * The real `@tauri-apps/plugin-sql` (the JS the page ships, pinned exact in `web/package.json`) and the real `@tauri-apps/api` talk to a stand-in
 * for Tauri's IPC, and what they send goes through the real isolation hook (`apps/desktop/isolation/hook.js`) as it does in the built app
 * (Phase 65.4). The other tests replace the plugin or write the payloads by hand; this one is what catches a plugin release that renames a command,
 * adds a key to a payload, or sends the page's SQL a new way, before the built app does. The Rust half of the same contract is in
 * `sql_batch.rs` (the plugin's own commands run in a mock app).
 */
const DATABASE = 'sqlite:listulator.sqlite'

interface Sent {
  cmd: string
  args: Record<string, unknown>
}

describe('what the SQL plugin sends over IPC, and what the isolation hook makes of it', () => {
  const sent: Sent[] = []
  const { hook } = loadIsolationHook()

  beforeEach(() => {
    sent.length = 0
    // `@tauri-apps/api` reaches Tauri through `window.__TAURI_INTERNALS__` when it calls, so a bare `window` is enough (and a DOM would break the
    // hook loader, which finds its file by `import.meta.url`).
    vi.stubGlobal('window', {
      __TAURI_INTERNALS__: {
        invoke: vi.fn(async (cmd: string, args: Record<string, unknown> = {}) => {
          sent.push({ cmd, args })

          return cmd === 'plugin:sql|execute' ? [0, 0] : cmd === 'plugin:sql|load' ? DATABASE : []
        }),
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /** As the isolation frame gets it: the payload has been through JSON, which drops a key that is `undefined`. */
  function throughHook(call: Sent, wire: 'json' | 'raw' = 'json'): { admitted: boolean; message: IpcMessage } {
    const payload = wire === 'json' ? (JSON.parse(JSON.stringify(call.args)) as unknown) : call.args
    const message: IpcMessage = { cmd: call.cmd, callback: 1, error: 2, payload, options: {} }

    return { admitted: hook(message) === message, message }
  }

  it('opens the app database with the one key the hook and the Rust command expect, with or without the key JSON drops', async () => {
    await Database.load(DATABASE)

    expect(sent).toHaveLength(1)
    expect(sent[0]?.cmd).toBe('plugin:sql|load')
    expect(JSON.parse(JSON.stringify(sent[0]?.args))).toEqual({ db: DATABASE })
    expect(throughHook(sent[0] as Sent, 'json').admitted).toBe(true)
    expect(throughHook(sent[0] as Sent, 'raw').admitted).toBe(true)
  })

  it('sends a statement and its values as { db, query, values }, and the hook lets the app’s own statement through', async () => {
    const database = await Database.load(DATABASE)
    sent.length = 0
    await database.execute('INSERT INTO lists (id, title) VALUES ($1, $2)', ['l1', 'One'])
    await database.select('SELECT id, title FROM lists WHERE id = $1', ['l1'])

    expect(sent.map((call) => call.cmd)).toEqual(['plugin:sql|execute', 'plugin:sql|select'])
    expect(sent[0]?.args).toEqual({ db: DATABASE, query: 'INSERT INTO lists (id, title) VALUES ($1, $2)', values: ['l1', 'One'] })
    expect(sent[1]?.args).toEqual({ db: DATABASE, query: 'SELECT id, title FROM lists WHERE id = $1', values: ['l1'] })
    for (const call of sent) expect(throughHook(call).admitted, call.cmd).toBe(true)
  })

  it('still has the hook refuse what a page must never run, in the shape the plugin really sends it', async () => {
    const database = await Database.load(DATABASE)
    sent.length = 0
    const refused = [
      ['vacuum', 'VACUUM'],
      ['vacuum into a file of the page’s choosing', "VACUUM INTO '/tmp/copy.sqlite'"],
      ['loading a library', "SELECT load_extension('/tmp/x.so')"],
      ['attaching another file', "ATTACH DATABASE '/tmp/other.sqlite' AS other"],
    ] as const
    for (const [, query] of refused) {
      await database.execute(query)
      await database.select(query)
    }

    expect(sent).toHaveLength(refused.length * 2)
    for (const call of sent) expect(throughHook(call).admitted, `${call.cmd}: ${String(call.args.query)}`).toBe(false)
  })

  it('has the hook refuse the one thing plugin 2.7.0 added to the page’s reach: an options key on load', async () => {
    await Database.load(DATABASE, { autoCreate: false })

    expect(sent[0]?.args).toEqual({ db: DATABASE, options: { autoCreate: false } })
    expect(throughHook(sent[0] as Sent).admitted).toBe(false)
  })

  it('has the hook refuse the commands of the plugin the app does not use', async () => {
    const database = await Database.load(DATABASE)
    sent.length = 0
    await database.close()

    expect(sent.map((call) => call.cmd)).toEqual(['plugin:sql|close'])
    expect(throughHook(sent[0] as Sent).admitted).toBe(false)
  })
})

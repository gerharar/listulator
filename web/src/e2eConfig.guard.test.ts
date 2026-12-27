import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { en } from './locale/en'

/**
 * BL-179: the stems specs (`e2e/theme-exzed-stems.spec.ts`) read the pixels of eX-Zed's text and expect two colours (ground and ink) at 100% and at 200%. On the Linux runner Chromium smoothed the text with
 * LCD sub-pixel anti-aliasing at 100% (the blends had a different share of each colour channel: 0,26,80 beside 0,215,215), so every one of them failed at 100% and none at 200%, where Chromium turns it off.
 * The Mac never uses it, so the specs passed there. The Chromium project starts without it, so the specs measure the same text on every machine; this reads the config because that is one line anyone can drop.
 */
const config = readFileSync(join(import.meta.dirname, '..', 'playwright.config.ts'), 'utf8')

describe('the browser tests’ Chromium (BL-179)', () => {
  it('starts without LCD text, so the pixel specs read the same two colours on every machine', () => {
    expect(config).toMatch(/name: 'chromium',[^\n]*launchOptions:\s*{\s*args:\s*\[[^\]]*'--disable-lcd-text'/)
  })

  it('puts the app’s own output in the log when it runs in CI, where the dev server has died with nothing said', () => {
    expect(config).toMatch(/stdout:\s*process\.env\['CI'\]\s*\?\s*'pipe'/)
  })

  it('does not do so for WebKit, which has no such switch', () => {
    expect(config).not.toMatch(/name: 'webkit',[^\n]*launchOptions/)
  })
})

/**
 * 58.8: the app checks its lists for new items by itself when it starts (on by default), so a capture or a spec would ask a real source and see a band nobody drew on purpose.
 * Every harness that boots the app sets the preference `updates:auto` off; the specs that are about the start check turn it on for themselves (`e2e/start-check.spec.ts`).
 */
describe('the harness leaves the start-up check off (58.8)', () => {
  const off = /updates:auto['"]?\s*(?:,\s*value:|:)\s*['"]false['"]/
  const read = (name: string) => readFileSync(join(import.meta.dirname, '..', name), 'utf8')

  it.each(['playwright.config.ts', 'playwright.pwa.config.ts', 'playwright.perf.config.ts'])('%s gives every browser context updates:auto = false', (file) => {
    expect(read(file)).toMatch(/storageState/)
    expect(read(file)).toMatch(off)
  })

  it('the identity tool’s steady() sets it before the page loads', () => {
    expect(read('e2e-tools/identity/capture.tool.ts')).toMatch(off)
  })

  it('the one spec file about the start check turns it on for itself', () => {
    const spec = read('e2e/start-check.spec.ts')
    // The spec seeds the key itself, from a parameter whose default is on.
    expect(spec).toMatch(/'updates:auto':\s*auto\b/)
    expect(spec).toMatch(/auto: 'true' \| 'false' = 'true'/)
  })
})

/** 58.10 (H-046): the list header's ⋮ is "List Actions"; the identity tool's states click it by name, and a state that waits for a button that is not there times out ten seconds later. */
describe('the identity tool’s states find the list header’s ⋮ by its name (58.10)', () => {
  it('say List Actions, never More', () => {
    const states = readFileSync(join(import.meta.dirname, '..', 'e2e-tools/identity/states.ts'), 'utf8')

    // By the locale's key since 72.2, so the states also run in Russian and German.
    expect(states).toMatch(/name: q\.list\.moreMenu\.kicker/)
    expect(en.quantum.list.moreMenu.kicker).toBe('List Actions')
    expect(states).not.toMatch(/name: 'More'/)
  })
})

/** 59.0: no identity state showed an empty group, so the tool could not have caught the old EMPTY chip nor a later shift of the empty group's trash (decided 2026-12-10, after 58.2). */
describe('the identity tool has a state with an empty group (59.0)', () => {
  it('makes a group with no items through the API and opens the list after the write', () => {
    const states = readFileSync(join(import.meta.dirname, '..', 'e2e-tools/identity/states.ts'), 'utf8')

    expect(states).toMatch(/id: 'list-empty-group'/)
    expect(states).toMatch(/\/lists\/\$\{list\.id\}\/groups/)
  })
})

/**
 * BL-189 (fixed 2026-12-11): a `pending` state leaves a request open and shows a spinner that turns for as long as it is, in Quantum an animation with no end. `settle` waited
 * for every running animation to finish and so stopped at the 90 second test timeout in every skin and both engines, and Quantum had no baseline for `preview-loading` and
 * `new-list-search-searching`. A loop is held at its first frame for a pending state, and only for one: the other states keep the strict rule.
 */
describe('the identity tool holds a looping animation in a pending state instead of waiting for it (BL-189)', () => {
  const tool = readFileSync(join(import.meta.dirname, '..', 'e2e-tools/identity/capture.tool.ts'), 'utf8')

  it('passes the pending flag to settle as the switch for holding loops', () => {
    expect(tool).toMatch(/settle\(page, state\.pending !== true, state\.pending === true\)/)
    expect(tool).toMatch(/async function settle\(page: Page, networkIdle = true, holdLoops = false\)/)
  })

  it('holds only an animation that never ends, by its iterations, and does so only when asked', () => {
    expect(tool).toMatch(/if \(!holdLoops\) return/)
    expect(tool).toMatch(/getComputedTiming\(\)\.iterations === Infinity/)
  })
})


/**
 * BL-135, BL-196: a browser run reused whatever already listened, so the specs' lists, and the identity tool's, went into the developer's own database
 * (44 "Identity …" lists on 2026-12-10, after a killed run left its server alive on 3001). Every harness that writes boots its own server, on its own
 * throw-away database, and fails when 3001 is already held.
 */
describe('a browser run never writes into the development database (BL-135, BL-196)', () => {
  interface Server {
    command: string
    port?: number
    url?: string
    reuseExistingServer?: boolean
    env?: Record<string, string>
  }

  const load = async (file: string): Promise<Server[]> => {
    // The configs take these when set, so importing them here makes no directory.
    process.env['E2E_DB_DIR'] = '/nowhere/e2e'
    process.env['IDENTITY_DB_DIR'] = '/nowhere/identity'
    const config = (await import(/* @vite-ignore */ join(import.meta.dirname, '..', file))) as { default: { webServer: Server | Server[] } }

    return [config.default.webServer].flat()
  }

  it.each(['playwright.config.ts', 'playwright.perf.config.ts', 'e2e-tools/playwright.identity.config.ts'])(
    '%s starts its own server, on a throw-away database, and refuses a running one',
    async (file) => {
      const servers = await load(file)
      const api = servers.find((server) => server.port === 3001)

      expect(api).toMatchObject({ command: 'npm run dev:server', reuseExistingServer: false })
      expect(api!.env!['DATABASE_PATH']).toContain('/nowhere/')
      // `npm run dev` starts a server of its own on the default database.
      expect(servers.map((server) => server.command)).not.toContain('npm run dev')
    },
  )

  it.each([
    ['e2e/cleanup.teardown.ts', 'listulator-e2e-'],
    ['e2e-tools/identity/cleanup.tool.ts', 'listulator-identity-'],
  ])('%s removes only a directory a run made, never one set by hand', (file, prefix) => {
    expect(readFileSync(join(import.meta.dirname, '..', file), 'utf8')).toMatch(new RegExp(`includes\\('${prefix}'\\)\\) rmSync`))
  })

  it.each(['playwright.config.ts', 'e2e-tools/playwright.identity.config.ts'])('%s refuses a dev server already on 5173 too', async (file) => {
    const web = (await load(file)).find((server) => server.url === 'http://127.0.0.1:5173')

    expect(web).toMatchObject({ command: 'npm run dev:web', reuseExistingServer: false })
  })
})

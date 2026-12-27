import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { diffDumps } from './diff.js'
import { comparePixels, describePixels } from './pixels.js'
import { decodePng } from '../../e2e/pngPixels.js'
import { summarise, sweepDump } from './sweep.js'
import { dumpPage, type PageDump } from './dump.js'
import { LIBRARY } from './library.js'
import { SEED, STATES, ownedIds, type IdentityState, LANGUAGE } from './states.js'
import { findFit } from './fit.js'
import { FIT_STATES } from './fitStates.js'
import { THEMES } from './themes.js'

/**
 * One test per (theme, skin, state) in each engine. `IDENTITY_MODE=capture` writes the screenshot and the dump of the page under
 * baselines/<IDENTITY_BASELINE>/<theme>/<skin>/<engine>/; `compare` takes the same capture afresh and fails on every difference from the
 * baseline of that name. `IDENTITY_THEME` limits it to one theme (default: every theme in themes.ts), `IDENTITY_STATE` to one state. `sweep` (51.12) takes no baseline: it reads
 * each page's dump against eX-Zed's rules (`sweep.ts`: no radius, no shadow but the rings, no alpha, type on the pixel grid) and fails on any violation. `fit` (H-049) takes no
 * baseline either: at the window size `IDENTITY_SIZE` (e.g. 800x600) it writes each state's screenshot and what does not fit it (`fit.ts`) under `IDENTITY_FIT_OUT`, with the
 * states of `fitStates.ts` added. `IDENTITY_NO_NOTICE=1`
 * measures eX-Zed as it is after its narrow-window notice is dismissed.
 */
const mode = process.env['IDENTITY_MODE']
const label = process.env['IDENTITY_BASELINE']
const only = process.env['IDENTITY_THEME']
const onlyState = process.env['IDENTITY_STATE']
const root = new URL('../baselines/', import.meta.url).pathname

if (mode !== 'capture' && mode !== 'compare' && mode !== 'sweep' && mode !== 'fit') throw new Error('Set IDENTITY_MODE to capture, compare, sweep or fit.')
if ((mode === 'capture' || mode === 'compare') && (label === undefined || !/^[\w.-]+$/.test(label))) throw new Error('Set IDENTITY_BASELINE to a name for this capture, e.g. the commit it was taken at.')
const size = /^(\d+)x(\d+)$/.exec(process.env['IDENTITY_SIZE'] ?? '')
const fitOut = process.env['IDENTITY_FIT_OUT']
const noNotice = process.env['IDENTITY_NO_NOTICE'] === '1'
if (mode === 'fit' && (size === null || fitOut === undefined)) throw new Error('Set IDENTITY_SIZE (e.g. 800x600) and IDENTITY_FIT_OUT (a folder).')
// The wide-window states of the captures are not a narrow window's business.
const states = mode === 'fit' ? [...STATES.filter((state) => state.viewport === undefined), ...FIT_STATES] : STATES

const seeded = new Set<string>(Object.values(SEED))

/** What the app is told is the same on every run: the clock, the library, the dates of the lists. */
async function steady(page: Page, skin: string, skinKey: string, seed: Readonly<Record<string, string>>) {
  await page.addInitScript(
    (entries) => {
      try {
        for (const [key, value] of entries) localStorage.setItem(key, value)
      } catch {
        // A page that cannot store preferences is not what is being measured.
      }
    },
    // `updates:auto`: the app does not look at a source by itself at start (58.8), so no screen shows a band that was not drawn on purpose.
    Object.entries({ ...seed, [skinKey]: skin, reducedMotion: 'true', 'updates:auto': 'false', ...(LANGUAGE === 'en' ? {} : { language: LANGUAGE }) }),
  )
  await page.clock.setFixedTime(new Date("2026-01-15T12:00:00Z"))
  // eX-Zed's Choose Your Fighter picks one of two bottom scenes at random each time it opens (50.8): fixed, so a capture and a compare draw the same one (the desk). Only for eX-Zed,
  // so Quantum's baseline, which uses no randomness on any screen it captures, is exactly what it was.
  if (seed['theme'] === 'exzed') await page.addInitScript(() => (Math.random = () => 0.1))
  // Not reachable from here and not what is measured: the community library is only read by Surprise Me (empty here) and the Vault (fixed below).
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  // The List Vault's library is a fixed set, not the live index, whose counts move whenever a list reaches it (BL-182).
  await page.route('**/api/library', (route) => route.fulfill({ json: LIBRARY }))
  // Home lists the identity lists and whatever this test wrote itself, never what a parallel test is writing; the dates are fixed, not the day it was made.
  await page.route('**/api/lists', async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    const response = await route.fetch()
    const lists = (await response.json()) as { id: string; title: string; createdAt: string; updatedAt: string; stats: { lastConsumedAt: string | null } }[]
    const mine = lists
      .filter((list) => seeded.has(list.title) || ownedIds(page).has(list.id))
      .map((list) => ({
        ...list,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        stats: { ...list.stats, lastConsumedAt: list.stats.lastConsumedAt === null ? null : '2026-01-10T00:00:00.000Z' },
      }))
    return route.fulfill({ response, json: mine })
  })
}

/** Longer than any timer the app starts on its own (the longest, a layer's `enter` class, is 400ms or so). */
const QUIET_MS = 700

/** Nothing moving, fonts in, two frames drawn: the page the person would be looking at once it has come to rest. */
async function settle(page: Page, networkIdle = true, holdLoops = false) {
  // Each evaluation is serialised alone, so neither can use a helper defined outside it. A finished animation that holds its last frame
  // (fill: both) is still listed by getAnimations(); only one that is playing counts.
  // What the screen asked for has come back (the picker's counts arrive after the screen is drawn) before the page is judged quiet.
  if (networkIdle) await page.waitForLoadState('networkidle')
  // Quantum's skin picture arrives when the app is idle (H-058), after the screen is drawn: wait for it, or a shot has it or has not by chance.
  await page.waitForFunction(() => {
    if (document.documentElement.classList.contains('theme-exzed') || !document.querySelector('.q-atmo')) return true

    return document.querySelector<HTMLImageElement>('img.q-skin-picture')?.complete === true
  })
  // Some classes come off on a timer (a layer's `enter`): a quiet stretch with no change to the page at all, before anything is read.
  await page.evaluate(
    (quiet) =>
      new Promise<void>((resolve) => {
        let timer = setTimeout(done, quiet)
        const observer = new MutationObserver(() => {
          clearTimeout(timer)
          timer = setTimeout(done, quiet)
        })
        function done() {
          observer.disconnect()
          resolve()
        }
        observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
      }),
    QUIET_MS,
  )
  // A state that leaves a request open (`pending`) shows a spinner that turns for as long as the request is open: that is the state, so it is held at its first frame (the same
  // pixels on every load, and `getAnimations()` no longer lists it as playing) and not waited for, which is a wait that never ends (BL-189: a Quantum timeout at 90 seconds, in
  // every skin and both engines). Only a loop is held, each time the page is looked at, so one that a re-render starts later is held too; an animation that ends still ends,
  // and every other state keeps the strict rule.
  await page.evaluate(async (holdLoops) => {
    const hold = () => {
      if (!holdLoops) return
      for (const animation of document.getAnimations()) {
        if (animation.effect?.getComputedTiming().iterations === Infinity) {
          animation.pause()
          animation.currentTime = 0
        }
      }
    }
    const playing = () => {
      hold()

      return document.getAnimations().filter((animation) => animation.playState === 'running' || animation.pending)
    }
    await document.fonts.ready
    // Something that finishes can start the next (a toast that mounts again once the list has answered): wait until a pair of frames passes with nothing playing.
    for (let round = 0; round < 20; round++) {
      await Promise.all(playing().map((animation) => animation.finished.catch(() => undefined)))
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      if (playing().length === 0) return
    }
  }, holdLoops)
  const left = await page.evaluate((holdLoops) =>
    document
      .getAnimations()
      .filter((animation) => {
        if (holdLoops && animation.effect?.getComputedTiming().iterations === Infinity) return false

        return animation.playState === 'running' || animation.pending
      })
      .map((animation) => `${(animation as CSSAnimation).animationName ?? (animation as CSSTransition).transitionProperty} on ${(animation.effect as KeyframeEffect | null)?.target?.className}`),
    holdLoops,
  )
  expect(left, 'the page never came to rest').toEqual([])
}

const themes = Object.entries(THEMES).filter(([name]) => only === undefined || only === name)
if (themes.length === 0) throw new Error(`No theme called ${only}.`)

for (const [themeName, theme] of themes) {
  for (const skin of theme.skins) {
    for (const state of states.filter((candidate: IdentityState) => onlyState === undefined || candidate.id === onlyState)) {
      test(`${themeName} / ${skin} / ${state.id}`, async ({ page, browserName }) => {
        if (state.viewport !== undefined) await page.setViewportSize(state.viewport)
        if (mode === 'fit') await page.setViewportSize({ width: Number(size![1]), height: Number(size![2]) })
        await steady(page, skin, theme.skinKey, theme.seed)
        // eX-Zed's narrow-window notice dismissed with its own button as soon as it is drawn: what is under it can then be reached (H-049).
        if (mode === 'fit' && noNotice) {
          await page.addInitScript(() =>
            document.addEventListener('DOMContentLoaded', () =>
              new MutationObserver(() => document.querySelector<HTMLElement>('.q-banner-narrow .q-banner-actions button:last-child')?.click()).observe(document.body, { subtree: true, childList: true }),
            ),
          )
        }
        const undo = await state.setup(page)
        try {
          if (state.keepPointer !== true) await page.mouse.move(0, 0)
          await settle(page, state.pending !== true, state.pending === true)
          const picture = await page.screenshot({ caret: 'hide', animations: 'allow' })
          if (mode === 'fit') {
            const folder = join(fitOut!, `${size![0]}${noNotice ? '-dismissed' : ''}${LANGUAGE === 'en' ? '' : `-${LANGUAGE}`}`, themeName, skin, browserName)
            mkdirSync(folder, { recursive: true })
            writeFileSync(join(folder, `${state.id}.png`), picture)
            writeFileSync(join(folder, `${state.id}.json`), JSON.stringify(await findFit(page)))
            return
          }
          const dump = await dumpPage(page)

          if (mode === 'sweep') {
            const violations = sweepDump(dump)
            const report = summarise(violations)
            // A full list for reading across skins and engines: `IDENTITY_SWEEP_OUT=<file>` gets one JSON line per state.
            if (process.env['IDENTITY_SWEEP_OUT'] !== undefined) appendFileSync(process.env['IDENTITY_SWEEP_OUT'], `${JSON.stringify({ skin, engine: browserName, state: state.id, report, found: violations.map((v) => [v.rule, v.detail, v.path]) })}\n`)
            expect(report.length === 0 ? 'clean' : `${violations.length} violations\n${report.slice(0, 25).join('\n')}${report.length > 25 ? '\n…' : ''}`).toBe('clean')
            return
          }

          const place = (base: string) => join(root, base, themeName, skin, browserName)
          const files = (base: string) => ({ png: join(place(base), `${state.id}.png`), json: join(place(base), `${state.id}.json`) })

          if (mode === 'capture') {
            const target = files(label!)
            mkdirSync(place(label!), { recursive: true })
            writeFileSync(target.png, picture)
            writeFileSync(target.json, JSON.stringify(dump))
            return
          }

          const was = files(label!)
          expect(existsSync(was.json) && existsSync(was.png), `no baseline called ${label} for ${themeName} / ${skin} / ${browserName} / ${state.id}`).toBe(true)
          const lines = diffDumps(JSON.parse(readFileSync(was.json, 'utf8')) as PageDump, dump)
          // Byte for byte, or else pixel by pixel: a pixel within PIXEL_TOLERANCE in every channel is WebKit's rounding (`pixels.ts`), and passes only when the dump is the same.
          const before = readFileSync(was.png)
          const compared = before.equals(picture) ? null : comparePixels(decodePng(before), decodePng(picture))
          const tolerated = compared !== null && compared.beyond === 0 && lines.length === 0
          const pixels = compared === null || tolerated ? '' : describePixels(compared)
          // A near miss stays visible: the report carries it, the test passes.
          if (tolerated) test.info().annotations.push({ type: 'tolerated', description: describePixels(compared) })
          if (lines.length > 0 || pixels !== '') {
            // Keep what was seen, to look at beside the baseline.
            mkdirSync(place('_current'), { recursive: true })
            writeFileSync(files('_current').png, picture)
            writeFileSync(files('_current').json, JSON.stringify(dump))
          }
          const shown = lines.slice(0, 12).join('\n')
          expect({ screenshot: pixels === '' ? 'same' : pixels, dump: lines.length === 0 ? 'same' : `${lines.length} differences\n${shown}${lines.length > 12 ? '\n…' : ''}` }).toEqual({ screenshot: 'same', dump: 'same' })
        } finally {
          await undo?.()
        }
      })
    }
  }
}

import { expect, test, type Page } from '@playwright/test'
import { HINTED_COLUMN_SLACK, hintedByRunner } from './runnerHinting.js'

/**
 * H-050 (Quantum) and X-041 (eX-Zed), design's answers to the 800 x 600 check (2026-12-19): what gives way in a narrow list, in order: the jump rail starts folded under a 960px list; a group head's bar gets
 * shorter (Quantum 178 down to 59, any whole pixel, eX-Zed 160 then 80) before a name is cut, so a group name keeps 9 characters and an item title 12 wherever they fit; counts, times, chips and icons never
 * shrink, and nothing scrolls sideways. There is no CSS minimum on a name: where the floor cannot fit (eX-Zed at 1184 beside a 256 rail) a minimum would push the row sideways. Quantum's Add row wraps under 960.
 * eX-Zed is designed from 1184, so its narrow case is measured there. Mocked API, so no list is written.
 */
const base = { description: 'A list with long names', externalRef: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const LIST = 'Watchmen comic book series: original and prequels (DC; release order)'
const LONG_GROUP = 'Better Call Saul Employee Training: Madrigal Electromotive Security Training'
const LONG_DONE_GROUP = 'Stranger Things x Dungeons & Dragons: The Rise of Hellfire'
const LONG_ITEM = 'S02E05 Do YOU have what it takes to become a reporter for The Daily Bugle? Duet this and show us if you can handle it'

const SHAPE: { group: string; titles: string[]; done?: boolean }[] = [
  { group: 'Part 1', titles: ['Unity', 'Saga Two'] },
  { group: LONG_GROUP, titles: [LONG_ITEM, 'Short one'] },
  { group: LONG_DONE_GROUP, titles: ['Hellfire'], done: true },
]
const ITEMS = SHAPE.flatMap(({ group, titles, done }, g) =>
  titles.map((title, n) => ({
    id: `i${g}-${n}`,
    listId: 'L1',
    title,
    orderIndex: g * 10 + n,
    timeToConsumeMinutes: 6000,
    timeToConsumeIsEstimated: false,
    consumedAt: done ? '2026-01-02T00:00:00Z' : null,
    source: 'manual',
    year: 2002 + g,
    yearUnk: 0,
    group,
    tags: ['PS3', 'X360', 'PC'],
    notes: null,
    isNew: false,
  })),
)
const SUMMARY = { ...base, id: 'L1', title: LIST, mediaType: 'game', source: 'manual', status: null, stats: { totalItems: 5, consumedItems: 1, newItems: 0, completionPercent: 20, timeRemainingMinutes: 24000, hasEstimates: false, hasRuntimePending: false } }

const SHORT_WINDOW = { width: 800, height: 600 }
const WIDE_WINDOW = { width: 1440, height: 900 }
/** Quantum's list is 1076px wide in a 1440 window with the rail open, 4px under the bar's cutoff (1080), so its whole-bar tests open this one. */
// 1600 x 1000, no wider than 1.6 times its height: under Moebius at a scale of 2 (WebKit's device) a wider window has paper beside a narrower app (M-005).
const QUANTUM_BAR_WINDOW = { width: 1600, height: 1000 }
/** eX-Zed's own narrowest supported window. */
const EXZED_WINDOW = { width: 1184, height: 600 }
/** A list under 960px in each theme. eX-Zed's window is taller: at 600 its narrow-window notice leaves the list no height until it is dismissed. */
const NARROW_WINDOW = { quantum: SHORT_WINDOW, exzed: { width: 900, height: 900 }, moebius: SHORT_WINDOW } as const

type Theme = 'quantum' | 'exzed' | 'moebius'
/** Moebius is Quantum's side of the fit (M-010): the same rules, measured in its own fonts (71.4). */
const QUANTUM_SIDE = ['quantum', 'moebius'] as const

async function home(page: Page, theme: Theme, view: { width: number; height: number }, more: Record<string, string> = {}, items: ReadonlyArray<object> = ITEMS) {
  await page.setViewportSize(view)
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  await page.route('**/api/lists', (route) => route.fulfill({ json: [SUMMARY] }))
  await page.route('**/api/lists/L1', (route) => route.fulfill({ json: { ...SUMMARY, items, groups: [] } }))
  await page.addInitScript((entries) => {
    // Once: a test reads back what the app saved, and a reload must find it.
    if (sessionStorage.getItem('__seeded')) return
    sessionStorage.setItem('__seeded', '1')
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: 'exzed-1d', moebiusSkin: 'moebius-01', ...more }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

async function open(page: Page, theme: Theme, view: { width: number; height: number }, more: Record<string, string> = {}, items: ReadonlyArray<object> = ITEMS) {
  await home(page, theme, view, more, items)
  await page.locator('.q-home-row').first().click()
  await expect(page.locator('.q-group')).toHaveCount(3)
  await page.evaluate(() => document.fonts.ready)
}

/** Each name's drawn width, the width its whole text needs, and the floor in the element's own characters. */
const names = (page: Page, selector: string, floor: number) =>
  page.locator(selector).evaluateAll(
    (elements, characters) =>
      elements.map((element) => {
        const probe = document.createElement('span')
        probe.textContent = '0'.repeat(characters)
        probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre'
        element.parentElement!.appendChild(probe)
        probe.style.font = getComputedStyle(element).font
        probe.style.letterSpacing = getComputedStyle(element).letterSpacing
        const least = probe.getBoundingClientRect().width
        probe.remove()

        return { text: element.textContent ?? '', width: element.getBoundingClientRect().width, whole: element.scrollWidth, least }
      }),
    floor,
  )

const FLOORS = [['.q-group .name b', 9], ['.q-item .title', 12]] as const

async function expectFloors(page: Page, floors: ReadonlyArray<readonly [string, number]> = FLOORS) {
  for (const [selector, floor] of floors) {
    for (const name of await names(page, selector, floor)) {
      // Shown whole, or cut no shorter than the floor. A name shorter than the floor is never cut.
      expect(name.width, `${name.text} is ${name.width}px of ${name.whole}, floor ${name.least}`).toBeGreaterThanOrEqual(Math.min(name.whole, name.least) - 1)
      if (name.text.length <= floor) expect(name.width, `${name.text} is whole`).toBeGreaterThanOrEqual(name.whole - 0.5)
    }
  }
}

async function expectNoSidewaysScroll(page: Page, width: number) {
  const over = await page.evaluate(() => {
    const body = document.querySelector('.q-list-body')!

    return { body: body.scrollWidth - body.clientWidth, page: document.documentElement.scrollWidth }
  })
  expect(over.body, 'the list body scrolls sideways').toBe(0)
  expect(over.page, 'the page scrolls sideways').toBeLessThanOrEqual(width)
}

const railOpen = (page: Page) => page.locator('.q-rail')
const railStub = (page: Page) => page.locator('.q-rail-stub')
const savedRail = (page: Page) => page.evaluate(() => Object.entries(localStorage).filter(([key, value]) => /rail$/i.test(key) && value !== '').map(([, value]) => value))

for (const theme of ['quantum', 'exzed', 'moebius'] as const) {
  test(`${theme}: under a 960px list the jump rail starts folded; opening or folding it there saves nothing`, async ({ page }) => {
    await open(page, theme, NARROW_WINDOW[theme])
    await expect(railStub(page)).toBeVisible()
    await expect(railOpen(page)).toHaveCount(0)

    await railStub(page).click()
    await expect(railOpen(page)).toBeVisible()
    expect(await savedRail(page)).toEqual([])

    // Past 960 and back: the hand-opened state is forgotten.
    await page.setViewportSize(WIDE_WINDOW)
    // The rail is open either way here: wait until the list has been read as wide before going back.
    await expect(page.locator('.q-list')).not.toHaveAttribute('data-narrow')
    await expect(railOpen(page)).toBeVisible()
    await page.setViewportSize(NARROW_WINDOW[theme])
    await expect(railStub(page)).toBeVisible()
    await expect(railOpen(page)).toHaveCount(0)

    // And the list reopened starts folded again.
    await railStub(page).click()
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    await page.locator('.q-home-row').first().click()
    await expect(railStub(page)).toBeVisible()
  })

  test(`${theme}: a rail the reader hid stays hidden in a wide window after it was opened in a narrow one`, async ({ page }) => {
    await open(page, theme, WIDE_WINDOW)
    await expect(railOpen(page)).toBeVisible()
    await page.locator('.q-rail .q-rail-toggle').click()
    await expect(railStub(page)).toBeVisible()
    const hidden = await savedRail(page)
    expect(hidden).toEqual(['hidden'])

    await page.setViewportSize(NARROW_WINDOW[theme])
    await railStub(page).click()
    await expect(railOpen(page)).toBeVisible()
    expect(await savedRail(page)).toEqual(hidden)
    await page.setViewportSize(WIDE_WINDOW)
    await expect(railStub(page)).toBeVisible()
  })
}

test('quantum: the Preview’s rail folds the same way under 960px, and saves nothing there', async ({ page }) => {
  const items = Array.from({ length: 12 }, (_, n) => ({ title: `Episode ${n}`, externalRef: `rail:${n}`, timeToConsumeMinutes: 30, group: `Volume ${Math.floor(n / 4)}` }))
  await page.route('**/api/media-types/music/search**', (route) => route.fulfill({ json: { sources: [{ externalRef: 'rail-1', title: 'Rail source', detail: 'Group · XX', itemCount: 12 }] } }))
  await page.route('**/api/media-types/music/expansion**', (route) =>
    route.fulfill({ json: route.request().url().includes('items=true') ? { itemCount: 12, status: 'complete', items } : { itemCount: 12 } }),
  )
  await home(page, 'quantum', SHORT_WINDOW)
  await page.getByRole('button', { name: 'New List' }).click()
  await page.locator('.q-tile', { hasText: 'Music' }).click()
  await page.getByLabel('Search MusicBrainz or List Vault', { exact: true }).fill('rail')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.locator('.q-result').first().click()
  await page.getByRole('button', { name: 'Preview', exact: true }).first().click()
  await page.locator('.q-preview-row').first().waitFor()

  await expect(page.locator('.q-preview .q-rail-stub')).toBeVisible()
  await page.locator('.q-preview .q-rail-stub').click()
  await expect(page.locator('.q-preview .q-rail')).toBeVisible()
  expect(await savedRail(page)).toEqual([])
  await page.setViewportSize(WIDE_WINDOW)
  await expect(page.locator('.q-preview .q-rail')).toBeVisible()
})

/** Per head: the bar's width, and what its name would lose beside the whole bar (the name's full width less its box, the free space and what the bar has given up). */
const heads = (page: Page, full: number) =>
  page.locator('.q-group').evaluateAll(
    (all, whole) =>
      all.map((head) => {
        const name = head.querySelector('.name b')!
        const meter = head.querySelector<HTMLElement>('.q-meter')!
        const bar = meter.getBoundingClientRect().width

        return {
          name: name.textContent!,
          bar,
          short: name.scrollWidth - name.getBoundingClientRect().width,
          lost: name.scrollWidth - name.getBoundingClientRect().width - head.querySelector('.q-group-fill')!.getBoundingClientRect().width + (whole - bar),
        }
      }),
    full,
  )

/**
 * Per Quantum head, what it draws (H-050 as restated), and what is wrong with it on its own: parts painted over one another or past the row, years dropped with room for them, a name cut beside its years.
 * `spare` is what the name, its years and the bar leave over when the name is whole and the years are on: the bar can be as wide as the least of them. What the list owes is `expectQuantumList`'s.
 */
const quantumHeads = (page: Page) =>
  page.locator('.q-group').evaluateAll((all) =>
    all.filter((head) => head.querySelector('.name b')).map((head) => {
      const box = (selector: string) => head.querySelector<HTMLElement>(selector)?.getBoundingClientRect() ?? null
      const text = head.querySelector<HTMLElement>('.name b')!
      const year = head.querySelector<HTMLElement>('.q-year')
      const dropped = year?.classList.contains('dropped') ?? false
      const drawnYears = year && !dropped ? year.getBoundingClientRect() : null
      const meter = box('.q-meter')
      const slot = box('.q-meter-slot')!
      // To the fraction: `scrollWidth` rounds, and a name is cut by a fraction as much as by a pixel.
      const range = document.createRange()
      range.selectNodeContents(text)
      const whole = range.getBoundingClientRect().width
      const gap = parseFloat(getComputedStyle(head.querySelector('.name')!).columnGap)
      const wrong: string[] = []

      const parts = ['.name b', '.q-year:not(.dropped)', '.q-group-rename', '.q-meter', '.q-pct', '.q-slot.count', '.q-slot.time'].flatMap((selector) => {
        const found = box(selector)

        return found ? [{ selector, left: found.left, right: found.right }] : []
      })
      parts.forEach((part, at) => {
        const next = parts[at + 1]
        if (next && part.right > next.left + 0.5) wrong.push(`${part.selector} is painted over ${next.selector}`)
      })
      if (parts.at(-1)!.right > head.getBoundingClientRect().right + 0.5) wrong.push('past the row')

      const name = box('.name b')!.width
      const bar = slot.width
      const room = box('.name')!.width + box('.q-group-fill')!.width + bar + 8
      const yearsWidth = year ? parseFloat(getComputedStyle(year).width) : 0
      const spanned = year ? whole + gap + yearsWidth : whole
      if (drawnYears && name < whole - 0.02) wrong.push('the name is cut beside the years')
      if (year && dropped && spanned + bar + 8 <= room + 0.5 - 1) wrong.push('the years are gone with room for them')

      return {
        name: text.textContent!,
        bar: Math.round(bar * 10) / 10,
        drawn: Math.round((meter?.width ?? 0) * 10) / 10,
        slot: [Math.round(slot.left), Math.round(slot.right)],
        years: year ? !dropped : null,
        cut: name < whole - 0.02,
        spare: room - 8 - spanned,
        wrong,
      }
    }),
  )

const QUANTUM_FULL = 178
const QUANTUM_LEAST = 59

/** The list owes one bar width, in one column, at any list width (H-050 as changed 2026-12-24, BL-253: no cutoff): the width the head with the least room needs, to the pixel, never over 178 and never under 59, so the whole bar while every head fits. */
async function expectQuantumList(page: Page) {
  await expect
    .poll(async () => {
      const drawn = await quantumHeads(page)
      const problems = drawn.flatMap((head) => head.wrong.map((what) => `${head.name}: ${what}`))
      if (new Set(drawn.map((head) => head.bar)).size > 1) problems.push(`bars of different widths: ${drawn.map((head) => head.bar)}`)
      // One column: the runner's Chromium hints the finished label to whole pixels, so an edge may sit a few px aside there (BL-226).
      const slack = hintedByRunner() ? HINTED_COLUMN_SLACK : 0
      const edges = [0, 1].map((side) => drawn.map((head) => head.slot[side]!))
      if (edges.some((edge) => Math.max(...edge) - Math.min(...edge) > slack)) problems.push(`bars not in one column: ${drawn.map((head) => head.slot.join('-'))}`)

      const bar = drawn[0]!.bar
      const least = Math.min(...drawn.map((head) => head.spare))
      if (bar > Math.max(QUANTUM_LEAST, least) + 0.5) problems.push(`a ${bar}px bar, but the head with the least room leaves ${least}`)
      if (bar < Math.min(QUANTUM_FULL, least) - 1.5 && bar > QUANTUM_LEAST + 0.5) problems.push(`a ${bar}px bar, shorter than the ${least} the least head leaves allows`)

      return problems
    })
    .toEqual([])

  return quantumHeads(page)
}

for (const theme of QUANTUM_SIDE) {
test(`${theme} at 800 x 600: names keep their floors, every head has one bar width in one column, nothing scrolls sideways`, async ({ page }) => {
  await open(page, theme, SHORT_WINDOW)
  await expectFloors(page)
  await expectNoSidewaysScroll(page, SHORT_WINDOW.width)
  const drawn = await expectQuantumList(page)

  // The long name leaves no room for even the smallest bar beside it, so every head has the smallest: 59px, never under.
  expect(drawn.map((head) => head.bar)).toEqual([QUANTUM_LEAST, QUANTUM_LEAST, QUANTUM_LEAST])
  // A head's years are its own: "Part 1" keeps them, the long name drops them whole before it is cut.
  expect(drawn[0]).toMatchObject({ years: true, cut: false })
  expect(drawn[1]).toMatchObject({ years: false, cut: true })
})

test(`${theme} at 800 x 600: a head that dropped its years says them in the name’s hover, and a head that kept them does not`, async ({ page }) => {
  await open(page, theme, SHORT_WINDOW)
  const drawn = await expectQuantumList(page)
  expect(drawn.map((head) => head.years)).toContain(true)
  expect(drawn.map((head) => head.years)).toContain(false)

  for (const head of drawn) {
    await page.mouse.move(0, 0)
    await page.locator('.q-group .name b', { hasText: head.name.slice(0, 12) }).first().hover()
    // A whole name with its years beside it has no hover at all; a cut one has its own words.
    if (head.years === false) await expect(page.locator('.q-tooltip')).toHaveText(/\(\d{4}\)$/)
    else if (head.cut) await expect(page.locator('.q-tooltip')).not.toHaveText(/\(\d{4}/)
    else await expect(page.locator('.q-tooltip')).toHaveCount(0)
  }
})

test(`${theme} at 1600 has no cutoff: the bar is what the head with the least room needs, so the long name still shortens every bar there; its years drop first, then it ends in "…"`, async ({ page }) => {
  await open(page, theme, QUANTUM_BAR_WINDOW)
  expect(await listWidth(page)).toBeGreaterThanOrEqual(1080)
  const drawn = await expectQuantumList(page)

  expect(drawn.map((head) => head.bar)).toEqual([drawn[0]!.bar, drawn[0]!.bar, drawn[0]!.bar])
  // The long name does not fit with its years beside even the smallest bar in this list (BL-253: 1080 and wider no longer take the whole bar whatever a head needs), so every bar is the smallest.
  expect(drawn[0]!.bar).toBeCloseTo(QUANTUM_LEAST, 0)
  expect(drawn[0]).toMatchObject({ years: true, cut: false })
  expect(drawn[1]!.years).toBe(false)
})

test(`${theme} at 1600 and 1920: a list whose every head fits keeps the whole bar, and one long name takes it down the same way at any width`, async ({ page }) => {
  const season = (group: string, g: number) => ({ ...ITEMS[0]!, id: `s${g}`, group, title: `Episode ${g}`, orderIndex: g, year: 2002 + g })
  await home(page, theme, QUANTUM_BAR_WINDOW, {}, ['Part 1', 'Part 2', 'Part 3'].map((name, g) => season(name, g)))
  await page.locator('.q-home-row').first().click()
  await expect(page.locator('.q-group')).toHaveCount(3)
  for (const width of [1600, 1920]) {
    await page.setViewportSize({ width, height: width / 1.6 })
    await expect.poll(async () => (await expectQuantumList(page)).map((head) => head.bar)).toEqual([QUANTUM_FULL, QUANTUM_FULL, QUANTUM_FULL])
  }
})

test(`${theme}: from 1000 to 1500 no head keeps years beside a name that is cut, and none drops years it has room for (H-050, fractions of a pixel)`, async ({ page }) => {
  // One resize and one read a width, 501 of them: 22 s on a quiet machine, several minutes on a loaded WebKit runner (run 51393644384: 240 s were not enough with six calls a width).
  test.setTimeout(600_000)
  const season = (group: string, g: number) => ({ ...ITEMS[0]!, id: `s${g}`, group, title: `Episode ${g}`, orderIndex: g, year: 2002 + g })
  // Names of many lengths, so that at some width one of them is short of room by a fraction of a pixel (42 of them found it seven times on the old code, 14 do too).
  const tail = 'Season of the witch, and the long way home; part'
  const names = Array.from({ length: tail.length - 7 }, (_, at) => tail.slice(0, 8 + at)).filter((_, at) => at % 3 === 0)
  await home(page, theme, SHORT_WINDOW, {}, names.map((name, g) => season(name, g)))
  await page.locator('.q-home-row').first().click()
  await expect(page.locator('.q-group')).toHaveCount(names.length)
  await page.evaluate(() => document.fonts.ready)

  const problemsAt = async (width: number) => {
    const list = await listWidth(page)
    const drawn = await quantumHeads(page)
    const found = drawn.flatMap((head) => head.wrong.map((what) => `${width}px (list ${list}): ${head.name}: ${what}`))

    return found
  }
  const problems: string[] = []
  for (let width = 1000; width <= 1500; width += 1) {
    await page.setViewportSize({ width, height: 900 })
    // The decision is made in a layout effect after the resize: a state that is wrong a moment later is not a finding, one that stays wrong is.
    try {
      await expect.poll(() => problemsAt(width), { timeout: 3000 }).toEqual([])
    } catch {
      problems.push(...(await problemsAt(width)))
    }
  }
  expect(problems).toEqual([])
})

for (const language of ['en', 'de', 'ru']) {
test(`${theme} in ${language}: widening takes the bar back, never undoing a step on the way, from 800 to 1920`, async ({ page }) => {
  test.setTimeout(240_000)
  await open(page, theme, SHORT_WINDOW, { language })
  const first = await expectQuantumList(page)

  let before = first
  for (const width of [900, 960, 1080, 1100, 1300, 1600, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    await expectQuantumList(page)
    // Wider takes steps back, never forward: read again until it has settled (the years are decided a render after the bar; on a loaded WebKit runner the first read can still be the narrower list's, run 51393644384).
    const previous = before
    try {
      await expect
        .poll(async () => {
          const read = await quantumHeads(page)

          return read[0]!.bar >= previous[0]!.bar - 0.5 && read.every((head, at) => Number(head.years) >= Number(previous[at]!.years))
        }, { message: `the bar and the years at ${width} are not behind those of the narrower list` })
        .toBe(true)
    } catch (error) {
      // BL-232, a second face (run 51575385269, WebKit, 2026-12-24: this poll, at 1600, never held for 5s; it passed on the retry): the message said only "behind the narrower list". Which head was behind, in what,
      // and whether two drawn frames change it (the observer is delivered when the page draws) is what tells a stale reading of the narrower list from a decision that is stuck.
      const shown = (heads: Awaited<ReturnType<typeof quantumHeads>>) => heads.map((head) => `${head.bar}${head.years ? '+years' : ''}`).join(' ')
      const stale = await quantumHeads(page)
      await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
      const kicked = await quantumHeads(page)
      const inner = await page.evaluate(() => [window.innerWidth, window.innerHeight])
      throw new Error(`${error instanceof Error ? error.message : String(error)}\nthe window is ${inner.join(' x ')}, the list ${await listWidth(page)}px wide; the narrower list had [${shown(previous)}], now [${shown(stale)}], after two frames [${shown(kicked)}]; heads: ${JSON.stringify(kicked)}`, { cause: error })
    }
    before = await quantumHeads(page)
  }
  // No cutoff (BL-253): the widest list is not the whole bar by being wide, but by every head fitting; that is the check above. It is never narrower than the narrowest one was.
  expect(before[0]!.bar).toBeGreaterThanOrEqual(first[0]!.bar - 0.5)

  await page.setViewportSize(SHORT_WINDOW)
  try {
    await expect.poll(async () => (await quantumHeads(page)).map((head) => [head.bar, head.years])).toEqual(first.map((head) => [head.bar, head.years]))
  } catch (error) {
    // BL-232: on the runner's WebKit this once read the whole bar (178) five seconds after the window shrank, and never again. Not reproduced in 61 loaded runs nor in twelve staged resizes.
    // If it comes back, this says whether the list was still wide (the resize unseen) or narrow (the bar's decision stuck), and what every head looked like.
    const inner = await page.evaluate(() => [window.innerWidth, window.innerHeight])
    const stale = JSON.stringify((await quantumHeads(page)).map((head) => head.bar))
    // Two frames drawn, then read again: a bar that corrects itself here was waiting for a frame (an observer is delivered when the page draws, and a page at rest may not), one that does not is stuck in the app.
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
    const kicked = JSON.stringify((await quantumHeads(page)).map((head) => head.bar))
    throw new Error(`${error instanceof Error ? error.message : String(error)}\nthe window is ${inner.join(' x ')}, the list ${await listWidth(page)}px wide; bars ${stale}, after two frames ${kicked}; heads: ${JSON.stringify(await quantumHeads(page))}`, { cause: error })
  }
})
}

test(`${theme} at 1600: a list of 1500 groups gets the bar its longest name needs, however many names the probe measures at once (BL-253)`, async ({ page }) => {
  test.setTimeout(120_000)
  // The first group has the longest name, so the head that decides the bar is drawn (a windowed list draws about a dozen); 1500 names laid out in one row are wider than any row the probe could give them.
  const items = Array.from({ length: 1500 }, (_, g) => ({
    ...ITEMS[0]!,
    id: `s${g}`,
    group: g === 0 ? 'Group 0000 of a very long franchise, the longest of all, part 0' : `Group ${String(g).padStart(4, '0')} of a very long franchise`,
    title: `Episode ${g}`,
    orderIndex: g,
    // One year for all: a hidden head's years must not be wider than the drawn first head's, or its need decides a bar the drawn heads' rule cannot see.
    year: 2000,
  }))
  await home(page, theme, QUANTUM_BAR_WINDOW, {}, items)
  await page.locator('.q-home-row').first().click()
  await page.locator('.q-group').first().waitFor()
  await page.evaluate(() => document.fonts.ready)

  const drawn = await expectQuantumList(page)
  expect(drawn.length, 'a windowed list draws only the heads in view').toBeLessThan(100)
  // Short of the whole bar (178) and above the smallest, so it is the name that decides it. How much room that leaves turns on the face's widths: on the Mac 123px in
  // Quantum and 72px in Moebius, and 11px less in Moebius on the Linux runner.
  expect(drawn[0]!.bar).toBeLessThan(170)
  expect(drawn[0]!.bar).toBeGreaterThan(QUANTUM_LEAST)
})

test(`${theme} at 1600: a face that arrives after the heads were measured is measured again (BL-261)`, async ({ page }) => {
  // WebKit sent no `loadingdone` for the list's mono face when it was slow, and the bar kept the width measured without it, a few px short.
  let held = 0
  await page.route(theme === 'moebius' ? '**/ibm-plex-mono-latin-500-normal.woff2*' : '**/jetbrains-mono-latin-400-normal.woff2*', async (route) => {
    held += 1
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  const items = Array.from({ length: 3 }, (_, g) => ({ ...ITEMS[0]!, id: `s${g}`, group: `Group ${g} of a very long franchise, the longest of all, part 0`, title: `Episode ${g}`, orderIndex: g, year: 2000 }))
  await home(page, theme, QUANTUM_BAR_WINDOW, {}, items)
  await page.locator('.q-home-row').first().click()
  await page.locator('.q-group').first().waitFor()
  await page.evaluate(() => document.fonts.ready)

  const drawn = await expectQuantumList(page)
  expect(held, 'the face was asked for, and held back').toBeGreaterThan(0)
  expect(drawn[0]!.bar).toBeLessThan(170)
})

test(`${theme} at 800 x 600: the bar is a function of the list’s data, not of the heads on screen`, async ({ page }) => {
  // 60 groups of 4 rows: a windowed list. The hardest head is the last, out of view at the top.
  const shape = Array.from({ length: 60 }, (_, n) => ({ group: n === 59 ? LONG_GROUP : `G${n + 1}`, titles: ['A', 'B', 'C', 'D'] }))
  await open(page, theme, SHORT_WINDOW, {}, itemsOf(shape, 30))
  expect(await page.locator('.q-group').count(), 'a windowed list draws only the heads in view').toBeLessThan(60)
  await expect(page.locator('.q-group', { hasText: LONG_GROUP })).toHaveCount(0)
  const atTop = await quantumHeads(page)
  expect(new Set(atTop.map((head) => head.bar)).size).toBe(1)

  await page.locator('.q-list-body').evaluate((body) => body.scrollTo(0, body.scrollHeight))
  await expect(page.locator('.q-group', { hasText: LONG_GROUP })).toHaveCount(1)
  const atBottom = await expectQuantumList(page)
  expect(new Set([...atTop, ...atBottom].map((head) => head.bar)).size).toBe(1)

  // And it is the long name that made it: the same list without it has wider bars.
  await page.route('**/api/lists/L1', (route) => route.fulfill({ json: { ...SUMMARY, items: itemsOf(shape.slice(0, 58), 30), groups: [] } }))
  await page.reload()
  await page.locator('.q-home-row').first().click()
  await page.locator('.q-group').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  const without = await expectQuantumList(page)
  expect(without[0]!.bar).toBeGreaterThan(atTop[0]!.bar + 20)
})

test(`${theme}: a tick changes nothing the list or a head decided`, async ({ page }) => {
  await open(page, theme, SHORT_WINDOW)
  await page.route('**/api/lists/L1/items/*/consumed', (route) => route.fulfill({ json: { ...ITEMS[0], id: 'i0-0', consumedAt: '2026-02-01T00:00:00Z' } }))
  const before = await expectQuantumList(page)
  const shape = (all: typeof before) => all.map((head) => [head.name, head.bar, head.slot, head.years, head.cut])

  await page.locator('.q-item .q-done').first().click()
  await expect(page.locator('.q-group').first().locator('.q-count')).not.toHaveText('0/2')
  expect(shape(await expectQuantumList(page))).toEqual(shape(before))
})

test(`${theme}: the bar is worked out again when a group is renamed to a long name`, async ({ page }) => {
  const shape = [{ group: 'Part 1', titles: ['Unity'] }, { group: 'Part 2', titles: ['Saga Two'] }]
  const groups = shape.map(({ group }, at) => ({ id: `G${at}`, listId: 'L1', name: group, orderIndex: at }))
  await home(page, theme, SHORT_WINDOW)
  let renamed = false
  await page.route('**/api/lists/L1/groups/G0', (route) => {
    renamed = true

    return route.fulfill({ json: { ...groups[0], name: LONG_GROUP } })
  })
  await page.route('**/api/lists/L1', (route) =>
    route.fulfill({
      json: {
        ...SUMMARY,
        items: itemsOf(shape).map((item) => (renamed && item.group === 'Part 1' ? { ...item, group: LONG_GROUP } : item)),
        groups: groups.map((group) => (renamed && group.id === 'G0' ? { ...group, name: LONG_GROUP } : group)),
      },
    }),
  )
  await page.locator('.q-home-row').first().click()
  await expect(page.locator('.q-group')).toHaveCount(2)
  await page.evaluate(() => document.fonts.ready)
  const before = await expectQuantumList(page)

  await page.getByRole('button', { name: /Rename/ }).first().click()
  await page.locator('.q-group-input').fill(LONG_GROUP)
  await page.locator('.q-group-input').press('Enter')
  await expect(page.locator('.q-group .name b', { hasText: LONG_GROUP.slice(0, 20) })).toHaveCount(1)
  await expect.poll(async () => (await quantumHeads(page))[0]!.bar).toBeLessThan(before[0]!.bar)
  expect(new Set((await expectQuantumList(page)).map((head) => head.bar)).size).toBe(1)
})

test(`${theme}: the add row is two lines under a 960px list and one line above it`, async ({ page }) => {
  await open(page, theme, SHORT_WINDOW)
  const boxes = () => page.locator('.q-add-item-row > *').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON() as DOMRect))
  const narrow = await boxes()
  const row = (await page.locator('.q-add-item-row').boundingBox())!
  expect(narrow[0]!.width).toBeCloseTo(row.width, 0)
  for (const other of narrow.slice(1)) expect(other.top).toBeGreaterThanOrEqual(narrow[0]!.bottom)
  expect(new Set(narrow.slice(1).map((box) => Math.round(box.bottom))).size).toBe(1)
  for (const label of await page.locator('.q-add-item-row .q-field > label').all()) await expect(label).toBeVisible()

  await page.setViewportSize(WIDE_WINDOW)
  await expect.poll(async () => new Set((await boxes()).map((box) => Math.round(box.bottom))).size).toBe(1)
})

test(`${theme} at 1600: the rail open, the bar is the same width in every head, shortened only as far as the head with the least room needs`, async ({ page }) => {
  await open(page, theme, QUANTUM_BAR_WINDOW)
  await expect(railOpen(page)).toBeVisible()
  expect((await railOpen(page).boundingBox())!.width).toBeCloseTo(200, 0)
  await expectQuantumList(page)
  const drawn = await heads(page, 178)
  // Not the whole bar by being 1600 wide (BL-253): the long name in this list needs the room.
  expect(new Set(drawn.map((head) => Math.round(head.bar))).size).toBe(1)
  // A shortened bar is for the head that would lose text beside the whole one; the heads with room lose nothing.
  if (drawn[0]!.bar < 177) expect(Math.max(...drawn.map((head) => head.lost))).toBeGreaterThan(0)
})

/** ITEMS with a year each, so that every head has years ("(2002–2003)", "(2004–2005)", "(2006)"), and the runtime given. 3015 each is "100h 30m left" on a head, 6000 "200h left". */
}

const ranged = (minutes: number) => ITEMS.map((item, at) => ({ ...item, year: 2002 + at, timeToConsumeMinutes: minutes }))

/** Items for a shape of groups, each with a year, the runtime given. */
const itemsOf = (shape: { group: string; titles: string[] }[], minutes = 6000) =>
  shape.flatMap(({ group, titles }, g) =>
    titles.map((title, n) => ({ ...ITEMS[0]!, id: `s${g}-${n}`, title, orderIndex: g * 100 + n, timeToConsumeMinutes: minutes, consumedAt: null, year: 2002 + g, group })),
  )

/**
 * Per eX-Zed head, what it draws (X-048), and what is wrong with it on its own: parts painted over one another or past the row, years dropped with room for them, a name cut beside its years. `room` is what the
 * name, its years and the bar with its gap share; the figures are design's (bars 164 and 84 with their frame, a gap of 8, nine 16px characters). What the list owes (one bar width, in one column) is `expectList`'s.
 */
const spectrumHeads = (page: Page) =>
  page.locator('.q-group').evaluateAll((all) =>
    // A head whose name is being typed has no name to read.
    all.filter((head) => head.querySelector('.name b')).map((head) => {
      const box = (selector: string) => head.querySelector<HTMLElement>(selector)?.getBoundingClientRect() ?? null
      const text = head.querySelector<HTMLElement>('.name b')!
      const span = head.getAttribute('data-years')
      const drawnYears = box('.q-year')
      const meter = box('.q-meter')
      const slot = box('.q-meter-slot')
      const whole = text.scrollWidth
      const wrong: string[] = []

      const parts = ['.name b', '.q-year', '.q-group-rename', '.q-meter', '.q-pct', '.q-slot.count', '.q-slot.time'].flatMap((selector) => {
        const found = box(selector)

        return found ? [{ selector, left: found.left, right: found.right }] : []
      })
      parts.forEach((part, at) => {
        const next = parts[at + 1]
        if (next && part.right > next.left + 0.5) wrong.push(`${part.selector} is painted over ${next.selector}`)
      })
      if (parts.at(-1)!.right > head.getBoundingClientRect().right + 0.5) wrong.push('past the row')

      const name = box('.name b')!.width
      const bar = meter?.width ?? null
      const beside = bar === null ? 0 : bar + 8
      const room = box('.name')!.width + box('.q-group-fill')!.width + beside
      const years = span ? span.length * 16 : 0
      const spanned = years ? whole + 8 + years : whole
      if (name < Math.min(whole, 9 * 16) - 1) wrong.push(`the name is ${name}px of ${whole}`)
      if (drawnYears && name < whole - 0.5) wrong.push('the name is cut beside the years')
      if (drawnYears && Math.abs(drawnYears.width - years) > 0.5) wrong.push(`the years are ${drawnYears.width}px, measured as ${years}`)
      if (bar !== null && Math.abs(bar - 164) > 0.5 && Math.abs(bar - 84) > 0.5) wrong.push(`a ${bar}px bar`)
      if (span && !drawnYears && spanned + beside <= room + 0.5 - 1) wrong.push('the years are gone with room for them')

      return {
        name: text.textContent!,
        bar: bar === null ? null : Math.round(bar),
        slot: slot ? [Math.round(slot.left), Math.round(slot.right)] : null,
        years: drawnYears !== null,
        room: Math.round(room),
        whole: Math.round(whole),
        span,
        cut: name < whole - 0.5,
        percent: head.querySelector('.q-pct')!.textContent,
        // What the list's rule asks of this head, beside a 160 bar and beside an 80 one.
        wholeBeside160: spanned + 164 + 8 <= room + 0.5,
        floorBeside80: Math.min(whole, 9 * 16) + 84 + 8 <= room + 0.5,
        wrong,
      }
    }),
  )

const listWidth = (page: Page) => page.evaluate(() => document.querySelector('.q-list-cols')!.clientWidth)
const BAR_STEP = { none: 0, 84: 1, 164: 2 } as const
const stepOf = (bar: number | null) => BAR_STEP[bar === null ? 'none' : (bar as 84 | 164)]
/** The list owes one bar width, in one column, and it is the one X-048 and X-052 give, at any list width in any language (no cutoff): 160 while every head fits whole, else 80 while every head keeps nine characters, else none. */
async function expectList(page: Page, checkRule = true) {
  await expect
    .poll(async () => {
      const drawn = await spectrumHeads(page)
      const problems = drawn.flatMap((head) => head.wrong.map((what) => `${head.name}: ${what}`))
      if (new Set(drawn.map((head) => head.bar)).size > 1) problems.push(`bars of different widths: ${drawn.map((head) => head.bar)}`)
      const slots = new Set(drawn.flatMap((head) => (head.slot ? [head.slot.join('-')] : [])))
      if (slots.size > 1) problems.push(`bars not in one column: ${[...slots]}`)

      if (!checkRule) return problems

      const bar = drawn[0]!.bar
      const allWhole = drawn.every((head) => head.wholeBeside160)
      const allFloor = drawn.every((head) => head.floorBeside80)
      if (bar === 164 && !allWhole) problems.push('the 160 bar although a head cannot show its title whole beside it')
      if (bar !== 164 && allWhole) problems.push(`a ${bar} bar although every head fits beside 160`)
      if (bar === 84 && !allFloor) problems.push('the 80 bar although a head cannot keep nine characters beside it')
      if (bar === null && allFloor) problems.push('no bar although every head keeps nine characters beside 80')

      return problems
    })
    .toEqual([])

  return spectrumHeads(page)
}

test('exzed at 1184 x 600: one bar width for the list, from the head with the least room; each head keeps its years if they fit, and nothing is painted over', async ({ page }) => {
  await open(page, 'exzed', EXZED_WINDOW, {}, ranged(3015))
  await expect(railOpen(page)).toBeVisible()
  const drawn = await expectList(page)
  await expectFloors(page)
  await expectNoSidewaysScroll(page, EXZED_WINDOW.width)

  // "100h 30m left": the heads start at the rows' edge now (X-050: 32px less before the handle), so the long name keeps nine characters beside the 80 bar and every head has the 80 bar; every
  // percentage stays. "Part 1" decides its own years. (Before X-050 the room was 32px short and no head had a bar.)
  expect(drawn.map((head) => head.bar)).toEqual([84, 84, 84])
  expect(drawn.map((head) => head.percent)).toEqual(['0%', '0%', '100%'])
  expect(drawn[1]).toMatchObject({ years: false, cut: true })
})

test('exzed at 1184 x 600: a head’s years follow its own room, not the others’: where they fit they stay', async ({ page }) => {
  await open(page, 'exzed', EXZED_WINDOW, {}, ranged(3015))
  const drawn = await expectList(page)
  const hover = async (name: string) => {
    await page.locator('.q-group .name b', { hasText: name }).first().hover()

    return page.locator('.q-tooltip').innerText()
  }

  // A head that keeps its years has the name's own hover only; one that dropped them says them there.
  for (const head of drawn) {
    const tip = await hover(head.name.slice(0, 12))
    if (head.years) expect(tip).not.toMatch(/\(\d{4}/)
    else expect(tip).toMatch(/\(\d{4}/)
  }
})

test('exzed at 1184 x 600: with "200h left" every head shares one bar, and a long name is cut', async ({ page }) => {
  await open(page, 'exzed', EXZED_WINDOW, {}, ranged(6000))
  const drawn = await expectList(page)

  expect(drawn[1]).toMatchObject({ cut: true })
  expect(new Set(drawn.map((head) => head.bar)).size).toBe(1)
})

for (const language of ['en', 'de', 'ru']) {
  test(`exzed in ${language}: widening takes the list’s steps back in reverse, never undoing one on the way, from 1184 to 1920 (X-052: no cutoff)`, async ({ page }) => {
    test.setTimeout(240_000)
    // Every language starts at the narrowest list: German and Russian keep the 9-character floor there through their shorter time texts (X-054, BL-255).
    const start = EXZED_WINDOW
    await open(page, 'exzed', start, { language }, ranged(3015))
    const first = await expectList(page)

    let before = first
    for (const width of [1280, 1330, 1380, 1430, 1504, 1600, 1704, 1920].filter((at) => at > start.width)) {
      await page.setViewportSize({ width, height: 900 })
      const drawn = await expectList(page)
      await expectFloors(page)
      expect(stepOf(drawn[0]!.bar), `the bar at ${width}`).toBeGreaterThanOrEqual(stepOf(before[0]!.bar))
      // X-052 item 3: the one step that may give text back while a list widens is the bars' return, none to 80 (a name gives back up to 5 characters); no other.
      const returned = before[0]!.bar === null && drawn[0]!.bar !== null
      if (!returned) drawn.forEach((head, at) => expect(Number(head.years), `${head.name}’s years at ${width}`).toBeGreaterThanOrEqual(Number(before[at]!.years)))
      if (!returned) drawn.forEach((head, at) => expect(head.cut && !before[at]!.cut, `${head.name} is cut at ${width} and was whole narrower`).toBe(false))
      before = drawn
    }
    // No cutoff: the long name's head still holds the list's bars at 80 in the widest list, and every % stays.
    expect(new Set(before.map((head) => head.bar)).size).toBe(1)
    expect(before[0]!.bar).not.toBeNull()

    await page.setViewportSize(start)
    await expect.poll(async () => (await spectrumHeads(page)).map((head) => [head.bar, head.years])).toEqual(first.map((head) => [head.bar, head.years]))
  })
}

test('exzed: one long name takes the bar of every head down, and a list of short names keeps 160 at the same width', async ({ page }) => {
  await open(page, 'exzed', WIDE_WINDOW)
  const long = await expectList(page)
  expect(new Set(long.map((head) => head.bar)).size).toBe(1)
  expect(long[0]!.bar).not.toBe(164)

  // Drawn by the bar's rule to 80 x 16 (there is no art at that size).
  if (long[2]!.bar === 84) {
    const fills = await page.locator('.q-group').nth(2).locator('.q-meter svg rect').evaluateAll((rects) => [...new Set(rects.map((rect) => rect.getAttribute('fill')))])
    expect(fills).toEqual(['#ff0000', '#ffff00', '#00ff00', '#00ffff'])
  }

  await page.route('**/api/lists/L1', (route) =>
    route.fulfill({ json: { ...SUMMARY, items: itemsOf([{ group: 'Part 1', titles: ['Unity'] }, { group: 'Part 2', titles: ['Saga Two'] }]), groups: [] } }),
  )
  await page.reload()
  await page.locator('.q-home-row').first().click()
  await expect(page.locator('.q-group')).toHaveCount(2)
  await page.evaluate(() => document.fonts.ready)
  expect((await expectList(page)).map((head) => head.bar)).toEqual([164, 164])
})

test('exzed at 1440: the bar is a function of the list’s data, not of the heads on screen', async ({ page }) => {
  // 60 groups of 4 rows: a windowed list. The hardest head is the last, out of view at the top.
  const shape = Array.from({ length: 60 }, (_, n) => ({ group: n === 59 ? LONG_GROUP : `G${n + 1}`, titles: ['A', 'B', 'C', 'D'] }))
  await open(page, 'exzed', WIDE_WINDOW, {}, itemsOf(shape, 30)).catch(async () => {
    await expect(page.locator('.q-group').first()).toBeVisible()
  })
  await expect(page.locator('.q-group').first()).toBeVisible()
  expect(await page.locator('.q-group').count(), 'a windowed list draws only the heads in view').toBeLessThan(60)
  await expect(page.locator('.q-group', { hasText: LONG_GROUP })).toHaveCount(0)
  // Only the drawn heads are read: the bar is the list's, and the head that decided it is not among them.
  const atTop = await expectList(page, false)

  await page.locator('.q-list-body').evaluate((body) => body.scrollTo(0, body.scrollHeight))
  await expect(page.locator('.q-group', { hasText: LONG_GROUP })).toHaveCount(1)
  const atBottom = await expectList(page)
  expect(new Set([...atTop, ...atBottom].map((head) => head.bar)).size).toBe(1)

  // And it is the long name that made it: the same list without it picks another bar.
  await page.route('**/api/lists/L1', (route) => route.fulfill({ json: { ...SUMMARY, items: itemsOf(shape.slice(0, 58), 30), groups: [] } }))
  await page.reload()
  await page.locator('.q-home-row').first().click()
  await page.locator('.q-group').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  const without = await expectList(page)
  expect(without.map((head) => head.bar)).toEqual(without.map(() => 164))
  expect(atTop[0]!.bar).not.toBe(164)
})

test('exzed: a tick changes nothing the list or a head decided', async ({ page }) => {
  await open(page, 'exzed', EXZED_WINDOW, {}, ranged(3015))
  await page.route('**/api/lists/L1/items/*/consumed', (route) => route.fulfill({ json: { ...ITEMS[0], id: 'i0-0', consumedAt: '2026-02-01T00:00:00Z' } }))
  const before = await expectList(page)
  const shape = (all: typeof before) => all.map((head) => [head.name, head.bar, head.slot, head.years, head.cut])

  await page.locator('.q-item .q-done').first().click()
  await expect(page.locator('.q-group').first().locator('.q-count')).not.toHaveText('0/2')
  expect(shape(await expectList(page))).toEqual(shape(before))
})

for (const language of ['en', 'de', 'ru']) {
  test(`exzed in ${language} has no cutoff: where the old one was (1376 in English, 1504 in German and Russian) and wider, the long name still holds every bar at 80, and short names keep 160 (X-052, BL-254)`, async ({ page }) => {
    test.setTimeout(240_000)
    const widths = language === 'en' ? [1576, 1577, 1920] : [1704, 1705, 1920]
    await open(page, 'exzed', { width: widths[0]!, height: 900 }, { language })
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 })
      const drawn = await expectList(page)
      await expectFloors(page)
      expect(new Set(drawn.map((head) => head.bar)).size, `one bar width at ${width}`).toBe(1)
      expect(drawn[0]!.bar, `the long name keeps the bars at 80 at ${width}`).toBe(84)
    }

    await page.route('**/api/lists/L1', (route) =>
      route.fulfill({ json: { ...SUMMARY, items: itemsOf([{ group: 'Part 1', titles: ['Unity'] }, { group: 'Part 2', titles: ['Saga Two'] }]), groups: [] } }),
    )
    await page.reload()
    await page.locator('.q-home-row').first().click()
    await expect(page.locator('.q-group')).toHaveCount(2)
    await page.evaluate(() => document.fonts.ready)
    // (In German and Russian the time text is longer: a short name has no room for 160 at 1440 either, and expectList holds that to the rule.)
    for (const width of language === 'en' ? [1440, widths[0]!, 1920] : [widths[0]!, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      expect((await expectList(page)).map((head) => head.bar), `short names at ${width}`).toEqual([164, 164])
    }
  })
}

test('exzed at 1440: a list of 1500 groups gets the bar its longest name needs, however many names the probe measures at once (BL-254)', async ({ page }) => {
  test.setTimeout(120_000)
  const items = Array.from({ length: 1500 }, (_, g) => ({
    ...ITEMS[0]!,
    id: `s${g}`,
    group: g === 0 ? 'Group 0000 of a long franchise, longest' : `Group ${String(g).padStart(4, '0')} of a franchise`,
    title: `Episode ${g}`,
    orderIndex: g,
    year: 2000,
  }))
  await home(page, 'exzed', WIDE_WINDOW, {}, items)
  await page.locator('.q-home-row').first().click()
  await page.locator('.q-group').first().waitFor()
  await page.evaluate(() => document.fonts.ready)

  const drawn = await expectList(page)
  expect(drawn.length, 'a windowed list draws only the heads in view').toBeLessThan(100)
  expect(drawn[0]!.bar, 'the longest name does not fit whole beside 160, so the list has 80').toBe(84)
})

test('exzed: the bar is worked out again when a group is renamed to a long name', async ({ page }) => {
  const shape = [{ group: 'Part 1', titles: ['Unity'] }, { group: 'Part 2', titles: ['Saga Two'] }]
  const groups = shape.map(({ group }, at) => ({ id: `G${at}`, listId: 'L1', name: group, orderIndex: at }))
  await home(page, 'exzed', WIDE_WINDOW)
  // The server's side of a rename: the group and its items carry the new name from then on.
  let renamed = false
  await page.route('**/api/lists/L1/groups/G0', (route) => {
    renamed = true

    return route.fulfill({ json: { ...groups[0], name: LONG_GROUP } })
  })
  await page.route('**/api/lists/L1', (route) =>
    route.fulfill({
      json: {
        ...SUMMARY,
        items: itemsOf(shape).map((item) => (renamed && item.group === 'Part 1' ? { ...item, group: LONG_GROUP } : item)),
        groups: groups.map((group) => (renamed && group.id === 'G0' ? { ...group, name: LONG_GROUP } : group)),
      },
    }),
  )
  await page.locator('.q-home-row').first().click()
  await expect(page.locator('.q-group')).toHaveCount(2)
  await page.evaluate(() => document.fonts.ready)
  expect((await expectList(page)).map((head) => head.bar)).toEqual([164, 164])

  await page.getByRole('button', { name: /Rename/ }).first().click()
  await page.locator('.q-group-input').fill(LONG_GROUP)
  await page.locator('.q-group-input').press('Enter')
  await expect(page.locator('.q-group .name b', { hasText: LONG_GROUP.slice(0, 20) })).toHaveCount(1)
  await expect.poll(async () => (await spectrumHeads(page))[0]!.bar).not.toBe(164)
  expect(new Set((await expectList(page)).map((head) => head.bar)).size).toBe(1)
})

test('exzed: the jump rail opens at 256', async ({ page }) => {
  await open(page, 'exzed', WIDE_WINDOW)
  expect((await railOpen(page).boundingBox())!.width).toBeCloseTo(256, 0)
  // And "Part 1" keeps its count beside it.
  const name = page.locator('.q-rail-entry .name', { hasText: 'Part 1' })
  expect(await name.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
})

test('exzed at 1184 x 600: the Edit window does not widen the page', async ({ page }) => {
  await open(page, 'exzed', EXZED_WINDOW)
  const row = page.locator('.q-item').first()
  await row.hover()
  await row.locator('.q-icon-btn.edit').click()
  await expect(page.locator('.q-pop .q-edit')).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(EXZED_WINDOW.width)
  const box = (await page.locator('.q-pop').boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(EXZED_WINDOW.width)
})

test('I’m Tired’s list picker stays on the screen at 800 x 600', async ({ page }) => {
  await home(page, 'quantum', SHORT_WINDOW)
  // The sheet asks about the list opened last.
  await page.locator('.q-home-row').first().click()
  await page.locator('.q-group').first().waitFor()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: "I'm Tired, Boss" }).click()
  await page.locator('.q-sheet .q-tired-target').click()
  await expect(page.locator('.q-tired-picker')).toBeVisible()
  const picker = () =>
    page.evaluate(() => {
      const card = document.querySelector('.q-tired-picker')!.closest('.q-pop')!.getBoundingClientRect()
      const over = [...document.querySelectorAll('.q-tired-picker, .q-tired-picker *')].filter((el) => el.getBoundingClientRect().right > window.innerWidth).map((el) => el.className)

      return { left: card.left, right: card.right, over, page: document.documentElement.scrollWidth, window: window.innerWidth }
    })
  await expect.poll(async () => (await picker()).right).toBeLessThanOrEqual(SHORT_WINDOW.width)
  const at = await picker()
  expect(at.left).toBeGreaterThanOrEqual(0)
  expect(at.over).toEqual([])
  expect(at.page).toBeLessThanOrEqual(at.window)
})

test('a Home row whose name is cut shows the name, then the description, on hover; the rest of the cell keeps the description', async ({ page }) => {
  await home(page, 'quantum', SHORT_WINDOW)
  const title = page.locator('.q-home-row .title').first()
  expect(await title.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
  await title.hover()
  await expect(page.getByRole('tooltip')).toHaveText(`${LIST}\n${base.description}`, { useInnerText: true })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.mouse.move(0, 0)
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await title.hover()
  await expect(page.getByRole('tooltip')).toHaveText(base.description)
})

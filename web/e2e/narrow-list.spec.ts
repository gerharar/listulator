import { expect, test, type Page } from '@playwright/test'

/**
 * H-050 (Quantum) and X-041 (eX-Zed), design's answers to the 800 x 600 check (2026-12-19): what gives way in a narrow list, in order: the jump rail starts folded under a 960px list; a group head's bar gets
 * shorter (Quantum 178 down to 59 in whole cells, eX-Zed 160 then 80) before a name is cut, so a group name keeps 9 characters and an item title 12 wherever they fit; counts, times, chips and icons never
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
/** eX-Zed's own narrowest supported window. */
const EXZED_WINDOW = { width: 1184, height: 600 }
/** A list under 960px in each theme. eX-Zed's window is taller: at 600 its narrow-window notice leaves the list no height until it is dismissed. */
const NARROW_WINDOW = { quantum: SHORT_WINDOW, exzed: { width: 900, height: 900 } } as const

async function home(page: Page, theme: 'quantum' | 'exzed', view: { width: number; height: number }, more: Record<string, string> = {}, items: ReadonlyArray<object> = ITEMS) {
  await page.setViewportSize(view)
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  await page.route('**/api/lists', (route) => route.fulfill({ json: [SUMMARY] }))
  await page.route('**/api/lists/L1', (route) => route.fulfill({ json: { ...SUMMARY, items, groups: [] } }))
  await page.addInitScript((entries) => {
    // Once: a test reads back what the app saved, and a reload must find it.
    if (sessionStorage.getItem('__seeded')) return
    sessionStorage.setItem('__seeded', '1')
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: 'exzed-1d', ...more }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

async function open(page: Page, theme: 'quantum' | 'exzed', view: { width: number; height: number }, more: Record<string, string> = {}, items: ReadonlyArray<object> = ITEMS) {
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

for (const theme of ['quantum', 'exzed'] as const) {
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
          cell: parseFloat(meter.style.getPropertyValue('--w')),
          pitch: parseFloat(meter.style.getPropertyValue('--pitch')),
        }
      }),
    full,
  )

test('quantum at 800 x 600: names keep their floors, a head short of room gives its bar up first, nothing scrolls sideways', async ({ page }) => {
  await open(page, 'quantum', SHORT_WINDOW)
  await expectFloors(page)
  await expectNoSidewaysScroll(page, SHORT_WINDOW.width)
  // eX-Zed's years and bar give way whole (X-042); Quantum's years stay, and every head keeps a bar.
  await expect(page.locator('.q-group .q-year')).toHaveCount(3)

  const drawn = await heads(page, 178)
  // A name with room beside the whole bar keeps the whole bar.
  expect(drawn[0]!.bar).toBeCloseTo(178, 0)
  expect(drawn[0]!.short).toBeLessThan(1)
  expect(drawn[1]!.bar).toBeLessThan(178)
  for (const head of drawn) {
    // Never under 59 (20 cells of 2px with 1px gaps), always twenty whole cells: 20 pitches less one gap.
    expect(head.bar, head.name).toBeGreaterThanOrEqual(59 - 0.5)
    expect(head.bar, head.name).toBeCloseTo(20 * head.pitch - (head.pitch - head.cell), 1)
    // And a shortened bar is one whose name would be cut beside the whole one.
    if (head.bar < 177) expect(head.lost, head.name).toBeGreaterThan(0)
  }
})

test('quantum: the add row is two lines under a 960px list and one line above it', async ({ page }) => {
  await open(page, 'quantum', SHORT_WINDOW)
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

test('quantum at 1440: the rail open, and a head with room keeps the whole bar', async ({ page }) => {
  await open(page, 'quantum', WIDE_WINDOW)
  await expect(railOpen(page)).toBeVisible()
  expect((await railOpen(page).boundingBox())!.width).toBeCloseTo(200, 0)
  const drawn = await heads(page, 178)
  expect(drawn[0]!.bar).toBeCloseTo(178, 0)
  for (const head of drawn) if (head.bar < 177) expect(head.lost, head.name).toBeGreaterThan(0)
})

/** ITEMS with a year each, so that every head has years ("(2002–2003)", "(2004–2005)", "(2006)"), and the runtime given. 3015 each is "100h 30m left" on a head, 6000 "200h left". */
const ranged = (minutes: number) => ITEMS.map((item, at) => ({ ...item, year: 2002 + at, timeToConsumeMinutes: minutes }))

/**
 * Per eX-Zed head, what it draws (X-042), and what is wrong with it: parts painted over one another or past the row, or a step taken that the room did not ask for. `room` is what the name, its years, the bar
 * and the bar's gap share; the figures are design's (bars 164 and 84 with their frame, a gap of 8, nine 16px characters).
 */
const spectrumHeads = (page: Page) =>
  page.locator('.q-group').evaluateAll((all) =>
    all.map((head) => {
      const box = (selector: string) => head.querySelector<HTMLElement>(selector)?.getBoundingClientRect() ?? null
      const text = head.querySelector<HTMLElement>('.name b')!
      const span = head.getAttribute('data-years')
      const drawnYears = box('.q-year')
      const meter = box('.q-meter')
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
      const room = box('.name')!.width + box('.q-group-fill')!.width + (bar === null ? 0 : bar + 8)
      const years = span ? span.length * 16 : 0
      const spanned = years ? whole + 8 + years : whole
      if (name < Math.min(whole, 9 * 16) - 1) wrong.push(`the name is ${name}px of ${whole}`)
      if (drawnYears && name < whole - 0.5) wrong.push('the name is cut beside the years')
      if (drawnYears && Math.abs(drawnYears.width - years) > 0.5) wrong.push(`the years are ${drawnYears.width}px, measured as ${years}`)
      if (bar === null && Math.min(whole, 9 * 16) + 84 + 8 <= room - 1) wrong.push('the bar is gone with room for it')
      if (bar !== null && Math.abs(bar - 164) > 0.5 && Math.abs(bar - 84) > 0.5) wrong.push(`a ${bar}px bar`)
      if (span && !drawnYears && spanned + 84 + 8 <= room - 1) wrong.push('the years are gone with room for them')
      if (span && !drawnYears && bar !== null && bar > 100) wrong.push('the 160 bar beside no years')
      if (bar !== null && bar < 100 && (!span || drawnYears) && spanned + 164 + 8 <= room - 1) wrong.push('the 80 bar with room for the 160')

      const step = bar === null ? 0 : span && !drawnYears ? 1 : bar < 100 ? 2 : 3

      return { name: text.textContent!, bar: bar === null ? null : Math.round(bar), years: drawnYears !== null, cut: name < whole - 0.5, step, percent: head.querySelector('.q-pct')!.textContent, wrong }
    }),
  )

const expectSound = async (page: Page) => {
  await expect.poll(async () => (await spectrumHeads(page)).flatMap((head) => head.wrong.map((what) => `${head.name}: ${what}`))).toEqual([])

  return spectrumHeads(page)
}

test('exzed at 1184 x 600: a head short of room drops its years whole, then with an extreme time its bar, and paints over nothing', async ({ page }) => {
  await open(page, 'exzed', EXZED_WINDOW, {}, ranged(3015))
  await expect(railOpen(page)).toBeVisible()
  const drawn = await expectSound(page)
  await expectFloors(page)
  await expectNoSidewaysScroll(page, EXZED_WINDOW.width)

  // "100h 30m left": "Part 1" still has room for the 80px bar at the minimum (1184 since X-046), the long name does not; its percentage stays.
  expect(drawn[0]).toMatchObject({ name: 'Part 1', bar: 84, years: false, cut: false, percent: '0%' })
  expect(drawn[1]).toMatchObject({ bar: null, years: false, cut: true, percent: '0%' })
  await expect(page.locator('.q-group .q-year')).toHaveCount(0)

  // The name's hover says what was left out, whether the name is cut or not.
  await page.locator('.q-group .name b', { hasText: 'Part 1' }).hover()
  await expect(page.locator('.q-tooltip')).toHaveText('Part 1 (2002–2003)')
})

test('exzed at 1184 x 600: with "200h left" every head keeps the 80px bar, and a long name is cut', async ({ page }) => {
  await open(page, 'exzed', EXZED_WINDOW, {}, ranged(6000))
  const drawn = await expectSound(page)

  expect(drawn[0]).toMatchObject({ name: 'Part 1', bar: 84, years: false, cut: false })
  expect(drawn[1]).toMatchObject({ bar: 84, years: false, cut: true })
})

test('exzed: widening takes a head’s steps back in reverse, each head by its own text', async ({ page }) => {
  await open(page, 'exzed', EXZED_WINDOW, {}, ranged(3015))
  const first = await expectSound(page)

  let before = first
  for (const width of [1280, 1440, 1600, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    const drawn = await expectSound(page)
    drawn.forEach((head, at) => expect(head.step, `${head.name} at ${width}`).toBeGreaterThanOrEqual(before[at]!.step))
    before = drawn
  }
  // "Part 1" has its years and the 160 bar again.
  expect(before[0]).toMatchObject({ bar: 164, years: true, cut: false })

  await page.setViewportSize(EXZED_WINDOW)
  await expect.poll(async () => (await spectrumHeads(page)).map((head) => head.step)).toEqual(first.map((head) => head.step))
})

test('exzed at 1440: a finished head’s 80px bar is the four bands, a quarter each', async ({ page }) => {
  await open(page, 'exzed', WIDE_WINDOW)
  const drawn = await expectSound(page)
  expect(drawn[2]).toMatchObject({ bar: 84 })

  // Drawn by the bar's rule to 80 x 16 (there is no art at that size).
  const fills = await page.locator('.q-group').nth(2).locator('.q-meter svg rect').evaluateAll((rects) => [...new Set(rects.map((rect) => rect.getAttribute('fill')))])
  expect(fills).toEqual(['#ff0000', '#ffff00', '#00ff00', '#00ffff'])
})

test('exzed at 1440: a short name keeps the 160 bar', async ({ page }) => {
  await open(page, 'exzed', WIDE_WINDOW)
  expect((await heads(page, 164))[0]!.bar).toBeCloseTo(164, 0)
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

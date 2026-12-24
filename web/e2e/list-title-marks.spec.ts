import { expect, test, type Page } from '@playwright/test'

/**
 * BL-248: a list's title is a run of words with its marks on it, not three boxes in a row. The curated star (or the hand) stands in front of the first word and the status chip after the last, so
 * a title that wraps puts the star on its first line and the chip on its last. It was a wrapping flex row: a title wider than the row went to a line of its own, with the star alone above it
 * and the chip alone below (2026-12-24, eX-Zed 1184: star, four lines of words, chip). Mocked API, so no list is written.
 */
const LONG = 'Watchmen comic book series: original and prequels and every tie-in miniseries, one-shot and annual (DC Comics; release order, with all the later collected editions)'
const MEDIUM = 'Watchmen comic book series: original and prequels (DC)'
const SHORT = 'Watchmen'

const base = { description: 'A list', externalRef: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const summary = (title: string, source: 'canonical' | 'manual') => ({
  ...base,
  id: 'L1',
  title,
  mediaType: 'game',
  source,
  status: 'ongoing',
  stats: { totalItems: 1, consumedItems: 0, newItems: 0, completionPercent: 0, timeRemainingMinutes: 30, hasEstimates: false, hasRuntimePending: false },
})
const item = { id: 'i1', listId: 'L1', title: 'One', orderIndex: 0, timeToConsumeMinutes: 30, timeToConsumeIsEstimated: false, consumedAt: null, source: 'manual', year: 2002, yearUnk: 0, group: null, tags: [], notes: null, isNew: false }

async function open(page: Page, theme: 'quantum' | 'exzed', width: number, title: string, source: 'canonical' | 'manual' = 'canonical') {
  await page.setViewportSize({ width, height: 800 })
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  await page.route('**/api/lists', (route) => route.fulfill({ json: [summary(title, source)] }))
  await page.route('**/api/lists/L1', (route) => route.fulfill({ json: { ...summary(title, source), items: [item], groups: [] } }))
  await page.addInitScript((entries) => {
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: 'exzed-1d' }))
  await page.goto('/')
  await page.locator('.q-home-row').first().click()
  await page.locator('.q-list-title').waitFor()
  await page.evaluate(() => document.fonts.ready)
}

/** Where the mark, the words and the chip stand: the words' line boxes are those of a range between the mark and the chip. */
const read = (page: Page) =>
  page.evaluate(() => {
    const title = document.querySelector<HTMLElement>('.q-list-title')!
    const mark = title.querySelector<HTMLElement>('.q-star, .q-byhand')!
    const chip = title.querySelector<HTMLElement>('.q-status')!
    const words = document.createRange()
    words.setStartAfter(mark)
    words.setEndBefore(chip)
    // The words' own boxes only: a run's cell can be taller than its text, so lines are the line boxes of the text, found by the middle of each rect.
    const lines = [...new Set([...words.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top + rect.height / 2)))].sort((a, b) => a - b)
    const centre = (element: HTMLElement) => {
      const rect = element.getBoundingClientRect()
      return rect.top + rect.height / 2
    }
    // Neighbouring rects of one line (a text box and its cell) differ by a pixel or two: a new line starts where the middle is more than 8px under the last.
    const rows = lines.reduce<number[]>((all, middle) => (all.length > 0 && middle - all[all.length - 1]! <= 8 ? all : [...all, middle]), [])
    const rects = [...words.getClientRects()].filter((rect) => rect.width > 0)
    const first = rects.filter((rect) => Math.abs(rect.top + rect.height / 2 - rows[0]!) <= 8)
    const last = rects.filter((rect) => Math.abs(rect.top + rect.height / 2 - rows[rows.length - 1]!) <= 8)
    return {
      // The room between the mark and the first word, and between the last word and the chip (the chip may have wrapped to a line of its own: then there is none to measure).
      markGap: Math.min(...first.map((rect) => rect.left)) - mark.getBoundingClientRect().right,
      chipGap: chip.getBoundingClientRect().left - Math.max(...last.map((rect) => rect.right)),
      rows,
      mark: centre(mark),
      chip: centre(chip),
      height: title.getBoundingClientRect().height,
      sideways: title.scrollWidth - title.clientWidth,
      markLeft: mark.getBoundingClientRect().left - title.getBoundingClientRect().left,
      chipLeft: chip.getBoundingClientRect().left,
      chipRight: chip.getBoundingClientRect().right,
      titleRight: title.getBoundingClientRect().right,
    }
  })

for (const theme of ['quantum', 'exzed'] as const) {
  test(`${theme}: a title that wraps has its mark on the first line and its chip on the last`, async ({ page }) => {
    await open(page, theme, 1184, LONG)
    const drawn = await read(page)
    expect(drawn.rows.length, 'the long title needs more than two lines here').toBeGreaterThan(2)
    expect(Math.abs(drawn.mark - drawn.rows[0]!), 'the mark stands on the first line of words').toBeLessThanOrEqual(6)
    expect(Math.abs(drawn.chip - drawn.rows[drawn.rows.length - 1]!), 'the chip stands on the last line of words').toBeLessThanOrEqual(6)
  })

  test(`${theme}: the mark and the chip keep their 10px from the words`, async ({ page }) => {
    await open(page, theme, 1184, MEDIUM)
    const drawn = await read(page)
    // eX-Zed's marks and chip carry a 2px margin of their own, a ring that is drawn over it: the room is 10px for the eye and 12px in the box.
    const room = theme === 'exzed' ? 12 : 10
    expect(drawn.markGap).toBeGreaterThanOrEqual(room - 1)
    expect(drawn.markGap).toBeLessThanOrEqual(room + 3)
    expect(drawn.chipGap).toBeGreaterThanOrEqual(room - 1)
    expect(drawn.chipGap).toBeLessThanOrEqual(room + 3)
  })

  test(`${theme}: the mark and the chip take no line of their own: the title is as many lines as its words`, async ({ page }) => {
    await open(page, theme, 1184, LONG)
    const drawn = await read(page)
    const line = (drawn.rows[drawn.rows.length - 1]! - drawn.rows[0]!) / (drawn.rows.length - 1)
    // Lines of words, and at most half a line of room beyond them.
    expect(drawn.height).toBeLessThanOrEqual(line * drawn.rows.length + line / 2)
  })

  test(`${theme}: a title that fits on one line keeps its mark, words and chip on that line`, async ({ page }) => {
    await open(page, theme, 1500, SHORT)
    const drawn = await read(page)
    expect(drawn.rows).toHaveLength(1)
    expect(Math.abs(drawn.mark - drawn.rows[0]!)).toBeLessThanOrEqual(6)
    expect(Math.abs(drawn.chip - drawn.rows[0]!)).toBeLessThanOrEqual(6)
    expect(drawn.height).toBeLessThan(34)
  })

  test(`${theme}: a hand-made list's hand stands in front of its title as the star does`, async ({ page }) => {
    await open(page, theme, 1184, LONG, 'manual')
    const drawn = await read(page)
    expect(Math.abs(drawn.mark - drawn.rows[0]!)).toBeLessThanOrEqual(6)
    expect(Math.abs(drawn.chip - drawn.rows[drawn.rows.length - 1]!)).toBeLessThanOrEqual(6)
  })

  test(`${theme}: the chip is never alone on a line, at any width from 880 to 1000 (BL-256: where the last line of words was full, the chip wrapped under them)`, async ({ page }) => {
    test.setTimeout(120_000)
    await open(page, theme, 1184, MEDIUM)
    const alone: string[] = []
    for (let width = 880; width <= 1000; width += 2) {
      await page.setViewportSize({ width, height: 800 })
      const drawn = await read(page)
      if (Math.abs(drawn.chip - drawn.rows[drawn.rows.length - 1]!) > 6) alone.push(`${width}px: ${drawn.rows.length} lines of words, the chip ${Math.round(drawn.chip - drawn.rows[drawn.rows.length - 1]!)}px under the last`)
    }
    expect(alone).toEqual([])
  })

  test(`${theme}: the chip is not left hanging off the end of a line the words fill`, async ({ page }) => {
    await open(page, theme, 1184, MEDIUM)
    const drawn = await read(page)
    expect(drawn.chipRight).toBeLessThanOrEqual(drawn.titleRight + 1)
  })
}

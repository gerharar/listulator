import { expect, test, type Page } from '@playwright/test'

/**
 * BL-250: the Preview's title is a run of words with its status chip after the last, as a list's header is since BL-248. It was a wrapping flex row, where a title wider than the row took a line of
 * its own and left the chip alone on the line below. The Preview has no star or hand. Mocked API, so nothing is written.
 */
const LONG = 'Watchmen comic book series: original and prequels and every tie-in miniseries, one-shot and annual (DC Comics; release order, with all the later collected editions)'
const MEDIUM = 'Watchmen comic book series: original and prequels (DC)'
const SHORT = 'Watchmen'

const items = Array.from({ length: 3 }, (_, n) => ({ title: `Episode ${n}`, externalRef: `pt:${n}`, year: 1990 + n, timeToConsumeMinutes: 46, group: null }))

async function openPreview(page: Page, theme: 'quantum' | 'exzed', width: number, title: string) {
  await page.setViewportSize({ width, height: 900 })
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  await page.route('**/api/media-types/music/search**', (route) =>
    route.fulfill({ json: { sources: [{ externalRef: 'pt-1', title, detail: 'Group · XX', itemCount: 3, status: 'ongoing' }] } }),
  )
  await page.route('**/api/media-types/music/expansion**', (route) =>
    route.fulfill({ json: route.request().url().includes('items=true') ? { itemCount: 3, status: 'complete', items } : { itemCount: 3 } }),
  )
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
    } catch {
      return
    }
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: 'exzed-1d' }))
  await page.goto('/')
  await page.getByRole('button', { name: 'New List' }).click()
  await page.locator('.q-tile', { hasText: /^Music/ }).click()
  await page.getByLabel('Search MusicBrainz or List Vault', { exact: true }).fill('watchmen')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.locator('.q-result').first().click()
  await page.getByRole('button', { name: 'Preview', exact: true }).first().click()
  await page.locator('.q-preview-title .q-status').waitFor()
  await page.evaluate(() => document.fonts.ready)
}

/** Where the words and the chip stand: the words' line boxes are those of a range from the title's start to the chip. */
const read = (page: Page) =>
  page.evaluate(() => {
    const title = document.querySelector<HTMLElement>('.q-preview-title')!
    const chip = title.querySelector<HTMLElement>('.q-status')!
    const words = document.createRange()
    words.setStart(title, 0)
    words.setEndBefore(chip)
    const rects = [...words.getClientRects()].filter((rect) => rect.width > 0)
    const middles = [...new Set(rects.map((rect) => Math.round(rect.top + rect.height / 2)))].sort((a, b) => a - b)
    // Neighbouring rects of one line differ by a pixel or two: a new line starts where the middle is more than 8px under the last.
    const rows = middles.reduce<number[]>((all, middle) => (all.length > 0 && middle - all[all.length - 1]! <= 8 ? all : [...all, middle]), [])
    const last = rects.filter((rect) => Math.abs(rect.top + rect.height / 2 - rows[rows.length - 1]!) <= 8)
    const chipRect = chip.getBoundingClientRect()

    return {
      chipGap: chipRect.left - Math.max(...last.map((rect) => rect.right)),
      rows,
      chip: chipRect.top + chipRect.height / 2,
      height: title.getBoundingClientRect().height,
      chipRight: chipRect.right,
      titleRight: title.getBoundingClientRect().right,
    }
  })

for (const theme of ['quantum', 'exzed'] as const) {
  test(`${theme}: a Preview title that wraps has its chip on the last line of words`, async ({ page }) => {
    await openPreview(page, theme, 1184, LONG)
    const drawn = await read(page)
    expect(drawn.rows.length, 'the long title needs more than two lines here').toBeGreaterThan(2)
    expect(Math.abs(drawn.chip - drawn.rows[drawn.rows.length - 1]!), 'the chip stands on the last line of words').toBeLessThanOrEqual(6)
  })

  test(`${theme}: the chip keeps its 10px from the last word`, async ({ page }) => {
    await openPreview(page, theme, 1184, MEDIUM)
    const drawn = await read(page)
    // eX-Zed's chip carries a 2px margin of its own, a ring that is drawn over it: the room is 10px for the eye and 12px in the box.
    const room = theme === 'exzed' ? 12 : 10
    expect(drawn.chipGap).toBeGreaterThanOrEqual(room - 1)
    expect(drawn.chipGap).toBeLessThanOrEqual(room + 3)
  })

  test(`${theme}: the chip takes no line of its own: the title is as many lines as its words`, async ({ page }) => {
    await openPreview(page, theme, 1184, LONG)
    const drawn = await read(page)
    const line = (drawn.rows[drawn.rows.length - 1]! - drawn.rows[0]!) / (drawn.rows.length - 1)
    // Lines of words, and at most half a line of room beyond them.
    expect(drawn.height).toBeLessThanOrEqual(line * drawn.rows.length + line / 2)
  })

  test(`${theme}: a title that fits on one line keeps its words and chip on that line`, async ({ page }) => {
    await openPreview(page, theme, 1500, SHORT)
    const drawn = await read(page)
    expect(drawn.rows).toHaveLength(1)
    expect(Math.abs(drawn.chip - drawn.rows[0]!)).toBeLessThanOrEqual(6)
    expect(drawn.height).toBeLessThan(40)
  })

  test(`${theme}: the chip is never alone on a line, at any width from 900 to 1300 (BL-250, BL-256)`, async ({ page }) => {
    test.setTimeout(120_000)
    await openPreview(page, theme, 1184, MEDIUM)
    const alone: string[] = []
    for (let width = 900; width <= 1300; width += 4) {
      await page.setViewportSize({ width, height: 900 })
      const drawn = await read(page)
      if (Math.abs(drawn.chip - drawn.rows[drawn.rows.length - 1]!) > 6) alone.push(`${width}px: ${drawn.rows.length} lines of words, the chip ${Math.round(drawn.chip - drawn.rows[drawn.rows.length - 1]!)}px under the last`)
    }
    expect(alone).toEqual([])
  })

  test(`${theme}: the chip is not left hanging off the end of a line the words fill`, async ({ page }) => {
    await openPreview(page, theme, 1184, MEDIUM)
    const drawn = await read(page)
    expect(drawn.chipRight).toBeLessThanOrEqual(drawn.titleRight + 1)
  })
}

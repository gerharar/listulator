import { expect, test, type Page } from '@playwright/test'

/**
 * D76 (the eX-Zed canvas, 2026-12-02; the owner's Checkpoint H find 13: "ПЕРЕЙТИ К" broke onto two lines, and even "JUMP TO" breaks at the 160px minimum): under eX-Zed the jump rail is never
 * narrower than its title and its head, the title as drawn plus 66px (16px of left padding, 8px of gap, the 32px « button, 8px of right padding, the 2px rule), measured and never a table; its
 * default is 256px or that, if more (X-041, BL-225). So the title is one line at the narrowest, the drag and the keys stop there, and a double-click puts it back to the default. Design's figures today: English
 * 178 / 256, Russian 210 / 256, German 242 / 256. Quantum's rail is as it was, 160px at the narrowest.
 */
const base = { description: null, externalRef: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const SUMMARY = { ...base, id: 'L1', title: 'Rail', mediaType: 'movie', source: 'manual', status: null, stats: { totalItems: 4, consumedItems: 0, newItems: 0, completionPercent: 0, timeRemainingMinutes: 400, lastConsumedAt: null } }
const ITEMS = [1, 2, 3, 4].map((n) => ({
  id: `i${n}`,
  listId: 'L1',
  title: `Item ${n}`,
  orderIndex: n,
  timeToConsumeMinutes: 100,
  timeToConsumeIsEstimated: false,
  consumedAt: null,
  source: 'manual',
  year: 2000 + n,
  yearUnk: 0,
  group: `Season ${Math.ceil(n / 2)}`,
  tags: null,
  notes: null,
  isNew: false,
}))
const FIGURES = { en: { min: 178, default: 256 }, ru: { min: 210, default: 256 }, de: { min: 242, default: 256 } } as const

async function open(page: Page, theme: string, language: string) {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  await page.route('**/api/lists', (route) => route.fulfill({ json: [SUMMARY] }))
  await page.route('**/api/lists/L1', (route) => route.fulfill({ json: { ...SUMMARY, items: ITEMS, groups: [] } }))
  await page.addInitScript((entries) => {
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: 'exzed-1d', language }))
  await page.goto('/')
  await page.locator('.q-home-row').first().click()
  await page.locator('.q-rail-entry').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

const read = (page: Page) =>
  page.locator('.q-rail').evaluate((rail) => {
    const title = rail.querySelector('.q-rail-head .q-kicker')!
    const range = document.createRange()
    range.selectNodeContents(title)
    return {
      width: Math.round(rail.getBoundingClientRect().width),
      title: range.getBoundingClientRect().width,
      lines: range.getClientRects().length,
      min: Number(rail.querySelector('.q-rail-grip')!.getAttribute('aria-valuemin')),
    }
  })

/** Drags the inside rail's grip (its right edge) by `dx`. */
async function drag(page: Page, dx: number) {
  const grip = (await page.locator('.q-rail-grip').boundingBox())!
  const [x, y] = [grip.x + grip.width / 2, grip.y + 40]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx / 2, y, { steps: 4 })
  await page.mouse.move(x + dx, y, { steps: 4 })
  await page.mouse.up()
}

for (const language of ['en', 'ru', 'de'] as const) {
  test(`${language}: the rail stops at its title plus 66px, the title one line, and a double-click puts it back to the default`, async ({ page }) => {
    await open(page, 'exzed', language)
    const first = await read(page)
    const min = Math.ceil(first.title) + 66
    expect(first.width, 'it opens at its default').toBe(Math.max(256, min))
    expect(first.min, 'the grip says the minimum').toBe(min)
    expect({ min, default: Math.max(256, min) }, 'design’s figures today').toEqual(FIGURES[language])

    await drag(page, -400)
    const narrowest = await read(page)
    expect(narrowest.width, 'the drag stops at the title plus 66px').toBe(min)
    expect(narrowest.lines, 'the title is one line').toBe(1)

    await page.locator('.q-rail-grip').focus()
    await page.keyboard.press('ArrowLeft')
    expect((await read(page)).width, 'a key does not go under it either').toBe(min)

    await page.locator('.q-rail-grip').dblclick()
    expect((await read(page)).width, 'the double-click puts it back to the default').toBe(Math.max(256, min))
  })
}

test('Quantum: the rail still narrows to 160px, and opens at 200', async ({ page }) => {
  await open(page, 'quantum', 'de')
  expect((await read(page)).width).toBe(200)
  await drag(page, -400)
  const narrowest = await read(page)
  expect([narrowest.width, narrowest.min]).toEqual([160, 160])
})

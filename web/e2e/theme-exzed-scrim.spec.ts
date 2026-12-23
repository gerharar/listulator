import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * The helper sheet's scrim takes the pointer under eX-Zed (57.12s, the gap 57.12.0 found in H-028). Quantum's `helper-scrim.spec.ts` pins this on `.q-scrim`; under eX-Zed that element is
 * `display: none` and the veil is the anchor's `::before` (the 2px checkerboard), so nothing pinned it there. A pseudo-element has no box to click, so each assertion is about what the
 * pointer reaches over the veil: the anchor (never the list under it). The owner's rule (Checkpoint I, 2026-11-20): a press on the shaded list closes the sheet and goes no further; and what
 * the veil covers does not light, open or scroll. Surprise Me is the sheet; its two library calls are answered here. Nothing is written.
 */
const base = { description: null, externalRef: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const LISTS = Array.from({ length: 40 }, (_, n) => ({
  ...base,
  id: `L${n}`,
  title: `Megadeth - discography ${n}`,
  mediaType: 'music',
  source: 'api',
  status: 'ongoing',
  stats: { totalItems: 30, consumedItems: 16, newItems: 0, completionPercent: 53, timeRemainingMinutes: 400, lastConsumedAt: null },
}))
const ENTRIES = [{ externalRef: 'canonical:lists/book/lotr.yaml', title: 'The Lord of the Rings', category: 'book', itemCount: 3, description: 'Three volumes.', status: 'complete' }]

const box = async (locator: Locator) => (await locator.boundingBox())!

async function openSheet(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/api/lists', (route) => route.fulfill({ json: LISTS }))
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: ENTRIES, reachable: true } }))
  await page.route('**/api/media-types/*/expansion**', (route) => route.fulfill({ json: { itemCount: 1, items: [{ title: 'Item one', timeToConsumeMinutes: 30 }] } }))
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
    } catch {
      return
    }
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: 'exzed-1d' }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.mouse.move(0, 0)
  await page.getByRole('button', { name: 'Surprise Me', exact: true }).click()
  await page.locator('.q-sheet').waitFor()
}

/** A point on the first Home row that is under the veil and to the right of the sheet, so the veil and the row are all that a press could reach. */
async function shadedPoint(page: Page) {
  const [row, sheet, anchor, home] = await Promise.all([box(page.locator('.q-home-row').first()), box(page.locator('.q-sheet')), box(page.locator('.q-help-anchor')), box(page.locator('.q-home'))])
  const x = sheet.x + sheet.width + 40
  expect(row.y, 'the row is under the veil').toBeGreaterThanOrEqual(anchor.y)
  expect(row.y + row.height, 'and above the veil’s end').toBeLessThanOrEqual(home.y + home.height)
  expect(x, 'the row reaches past the sheet').toBeLessThan(row.x + row.width)

  return { x, y: row.y + row.height / 2 }
}

test('the veil is the anchor’s ::before and the pointer over it reaches the anchor, never the list under it', async ({ page }) => {
  await openSheet(page)
  const at = await shadedPoint(page)

  const hit = await page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y)!

    return { anchor: element.classList.contains('q-help-anchor'), row: !!element.closest('.q-home-row') }
  }, at)

  expect(hit).toEqual({ anchor: true, row: false })
  expect(await page.locator('.q-scrim').evaluate((node) => getComputedStyle(node).display), 'Quantum’s element is not drawn').toBe('none')
})

test('a press on the shaded list closes the sheet and does not open that list', async ({ page }) => {
  await openSheet(page)
  const at = await shadedPoint(page)

  await page.mouse.click(at.x, at.y)

  await expect(page.locator('.q-sheet')).toHaveCount(0)
  // Given the press time to arrive where it would have (a list opens as a second layer): there is still only Home.
  await page.waitForTimeout(700)
  await expect(page.locator('.q-layer')).toHaveCount(1)
})

test('a row under the veil does not light when the pointer is over it', async ({ page }) => {
  await openSheet(page)
  const row = page.locator('.q-home-row').first()
  const at = await shadedPoint(page)
  const look = () => row.evaluate((node) => ({ background: getComputedStyle(node).backgroundColor, color: getComputedStyle(node).color }))
  const rest = await look()

  await page.mouse.move(at.x, at.y)

  expect(await look()).toEqual(rest)
  expect(await row.evaluate((node) => node.matches(':hover'))).toBe(false)
})

test('the wheel over the veil does not scroll the lists under it', async ({ page }) => {
  await openSheet(page)
  const body = page.locator('.q-home-body')
  expect(await body.evaluate((node) => node.scrollHeight > node.clientHeight), 'there is something to scroll').toBe(true)
  const at = await shadedPoint(page)

  await page.mouse.move(at.x, at.y)
  await page.mouse.wheel(0, 600)
  await page.waitForTimeout(200)

  expect(await body.evaluate((node) => node.scrollTop)).toBe(0)
})

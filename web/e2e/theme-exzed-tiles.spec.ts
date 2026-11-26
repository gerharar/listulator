import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * eX-Zed's Choose Your Fighter tiles against the Pick-Category board (57.12b: PK1 to PK3), on the real screen, in both engines and all six skins. **A tile has 14px of padding inside its 2px
 * border, so its name plate starts 16px in (PK1); its border is `frame-hi` when the category holds lists and `frame` when it holds none, and the highlight on hover (PK2); the name plate is a
 * 16px line with 2px above and below (20px, 24px with the count chip), the chip 8px after the name (PK3).** Quantum is not touched.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const
type Rgb = [number, number, number]

const LIST = {
  id: 'D1',
  title: 'Tile specimen',
  description: null,
  mediaType: 'documentary',
  source: 'manual',
  externalRef: null,
  status: 'ongoing',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  stats: { totalItems: 4, consumedItems: 0, newItems: 0, completionPercent: 0, timeRemainingMinutes: 360, lastConsumedAt: null },
}

const token = (page: Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), name)
const rgbOf = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
const css = (c: Rgb) => `rgb(${c.join(', ')})`
const style = (locator: Locator, props: string[]) => locator.evaluate((element, names) => Object.fromEntries(names.map((name) => [name, getComputedStyle(element).getPropertyValue(name)])), props)
const box = async (locator: Locator) => (await locator.boundingBox())!

async function openPicker(page: Page, skin: string) {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  await page.route('**/api/lists', (route) => route.fulfill({ json: [LIST] }))
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
    } catch {
      return
    }
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: skin }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.getByRole('button', { name: 'New List', exact: true }).click()
  await page.locator('.q-tile').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.mouse.move(0, 0)
  const names = ['frame', 'frame-hi', 'acc'] as const
  const found = await Promise.all(names.map((n) => token(page, `--zx-${n}`)))

  return Object.fromEntries(names.map((n, i) => [n, rgbOf(found[i]!)])) as Record<(typeof names)[number], Rgb>
}

for (const skin of SKINS) {
  test.describe(`with the theme exzed, skin ${skin}`, () => {
    test('a tile is 14px of padding inside its 2px border, so the name plate starts 16px in (PK1)', async ({ page }) => {
      await openPicker(page, skin)
      const tile = page.locator('.q-tile', { hasText: 'Animation' })
      expect(await style(tile, ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top-width', 'border-top-style'])).toEqual({
        'padding-top': '14px',
        'padding-right': '14px',
        'padding-bottom': '14px',
        'padding-left': '14px',
        'border-top-width': '2px',
        'border-top-style': 'solid',
      })
      const t = await box(tile)
      const plate = await box(tile.locator('.q-tile-name'))
      expect(plate.x - t.x, 'the plate from the tile’s left edge').toBe(16)
      expect(plate.y - t.y, 'the plate from the tile’s top edge').toBe(16)
    })

    test('a tile’s border is frame-hi when its category holds lists and frame when it holds none, and the highlight on hover (PK2)', async ({ page }) => {
      const r = await openPicker(page, skin)
      const used = page.locator('.q-tile', { hasText: 'Documentaries' })
      const empty = page.locator('.q-tile', { hasText: 'Animation' })
      expect((await style(used, ['border-top-color']))['border-top-color'], 'a category with lists').toBe(css(r['frame-hi']))
      expect((await style(empty, ['border-top-color']))['border-top-color'], 'a category with none').toBe(css(r.frame))
      await used.hover()
      expect((await style(used, ['border-top-color']))['border-top-color'], 'hovered, with lists').toBe(css(r.acc))
      await empty.hover()
      expect((await style(empty, ['border-top-color']))['border-top-color'], 'hovered, with none').toBe(css(r.acc))
    })

    test('the name plate is a 16px line with 2px above and below: 20px, and 24px with the count chip, which stands 8px after the name (PK3)', async ({ page }) => {
      await openPicker(page, skin)
      const empty = page.locator('.q-tile', { hasText: 'Animation' })
      const used = page.locator('.q-tile', { hasText: 'Documentaries' })
      expect((await style(empty.locator('.q-tile-name b'), ['line-height']))['line-height'], 'the name’s line').toBe('16px')
      expect((await box(empty.locator('.q-tile-name'))).height, 'a plate without the chip').toBe(20)
      expect((await box(used.locator('.q-tile-name'))).height, 'a plate with the chip').toBe(24)
      const name = await box(used.locator('.q-tile-name b'))
      const chip = await box(used.locator('.q-count-chip'))
      expect(chip.x - (name.x + name.width), 'the chip after the name').toBe(8)
    })
  })
}

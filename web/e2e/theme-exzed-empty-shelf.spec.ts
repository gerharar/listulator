import { expect, test, type Locator, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * D52 (design, the eX-Zed canvas, 2026-11-20; planned as 57.14), on the real Hold My Beer sheet, in both engines and all six skins: a shelf with nothing in it is drawn as eX-Zed draws a
 * disabled button, the dotted 2px `ink2` outline (no solid `frame` border), its label `ink2`, no hover, `not-allowed`, 32px high like the other shelf chips. It supersedes D10 and D48 (a live
 * chip: ink2 label, solid frame, the hover block) on this point. It stays in the tab order, with the 2px `acc` focus outline and its tooltip on keyboard focus. The behaviour is the same in
 * every theme (`aria-disabled`, a no-op click: `helper-surprise.spec.ts`); this is how eX-Zed draws it.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const
const ENTRIES = [
  { externalRef: 'canonical:lists/book/lotr.yaml', title: 'The Lord of the Rings', category: 'book', itemCount: 3, description: 'Three volumes.', status: 'complete' },
  { externalRef: 'canonical:lists/mma/ufc.yaml', title: 'All UFC Events', category: 'mma', itemCount: 757 },
]

const token = (page: Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), name)
const rgbOf = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
const css = (hex: string) => `rgb(${rgbOf(hex).join(', ')})`
const style = (locator: Locator, props: string[]) => locator.evaluate((element, names) => Object.fromEntries(names.map((name) => [name, getComputedStyle(element).getPropertyValue(name)])), props)

async function openShelves(page: Page, skin: string) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
    } catch {
      return
    }
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: skin }))
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: ENTRIES, reachable: true } }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Surprise Me' }).click()
  await page.locator('.q-shelves .q-chip').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.mouse.move(0, 0)
}

const DRAWN = ['height', 'opacity', 'cursor', 'color', 'background-color', 'background-origin', 'border-top-width', 'border-top-style', 'border-top-color', 'border-left-color']

for (const skin of SKINS) {
  test.describe(skin, () => {
    test('D52 the empty shelf chip is the disabled look: dotted ink2 outline, no solid border, ink2 label, 32px, not-allowed', async ({ page }) => {
      await openShelves(page, skin)
      const ink2 = (await token(page, '--zx-ink2'))!
      const none = page.locator('.q-shelves .q-chip.none').first()
      const withLists = page.locator('.q-shelves .q-chip', { hasText: 'Books' })
      expect(await none.count(), 'a shelf with no results is on screen').toBe(1)

      // `background-origin` is listed once per gradient layer (four), so it is read as a set.
      const drawn = await style(none, DRAWN)
      expect([...new Set((drawn['background-origin'] ?? '').split(',').map((part) => part.trim()))], 'the dotted edges are drawn from the border box').toEqual(['border-box'])
      expect({ ...drawn, 'background-origin': 'border-box' }).toEqual({
        height: '32px',
        opacity: '1',
        cursor: 'not-allowed',
        color: css(ink2),
        'background-color': 'rgba(0, 0, 0, 0)',
        'background-origin': 'border-box',
        'border-top-width': '2px',
        'border-top-style': 'solid',
        'border-top-color': 'rgba(0, 0, 0, 0)',
        'border-left-color': 'rgba(0, 0, 0, 0)',
      })

      // The dotted outline is the four dashed lines of `--zx-dotted`, in ink2 (the disabled button's own), not a border.
      const image = (await style(none, ['background-image']))['background-image'] ?? ''
      expect(image.match(/repeating-linear-gradient/g)?.length, 'four dashed edges').toBe(4)
      expect(image.split(css(ink2)).length - 1, 'each in ink2').toBeGreaterThanOrEqual(4)

      // A shelf with lists is unchanged: a live chip, ink, the solid frame, no dotted outline.
      expect(await style(withLists, ['height', 'cursor', 'background-image', 'border-top-color'])).toEqual({
        height: '32px',
        cursor: 'pointer',
        'background-image': 'none',
        'border-top-color': css((await token(page, '--zx-frame'))!),
      })
    })

    test('D52 the empty shelf chip takes no hover: nothing changes under the pointer', async ({ page }) => {
      await openShelves(page, skin)
      const none = page.locator('.q-shelves .q-chip.none').first()
      const props = [...DRAWN, 'background-image']
      const rest = await style(none, props)

      await none.hover()
      expect(await style(none, props), 'hovered is as at rest').toEqual(rest)

      // A live shelf still takes it, so the test is not blind to a hover rule that went away.
      const live = page.locator('.q-shelves .q-chip:not(.none):not([aria-pressed="true"])').first()
      const before = await style(live, ['background-color'])
      await live.hover()
      expect((await style(live, ['background-color']))['background-color'], 'a shelf with lists is lit by the pointer').not.toEqual(before['background-color'])
    })

    test('D52 the empty shelf chip is reached by Tab, with the 2px acc focus outline and its tooltip', async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'WebKit does not Tab onto buttons by default; the tooltip is the same code in both engines')
      await openShelves(page, skin)
      const acc = (await token(page, '--zx-acc'))!
      const none = page.locator('.q-shelves .q-chip.none').first()

      await none.evaluate((node) => (node.previousElementSibling as HTMLElement).focus())
      await page.keyboard.press('Tab')
      await expect(none).toBeFocused()
      expect(await style(none, ['outline-width', 'outline-style', 'outline-color'])).toEqual({ 'outline-width': '2px', 'outline-style': 'solid', 'outline-color': css(acc) })
      await expect(page.getByRole('tooltip')).toHaveText(q.helper.surprise.nothingHere)
      // Focused, it is still the disabled look: the dotted outline, ink2, no block.
      expect((await style(none, ['background-color', 'color']))['background-color']).toBe('rgba(0, 0, 0, 0)')
    })
  })
}

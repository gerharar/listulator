import { expect, test, type Page } from '@playwright/test'
import { de } from '../src/locale/de.js'
import { en } from '../src/locale/en.js'

/**
 * BL-274, in both engines: the German key chip takes no more of a tile than the English one. Held against English, not against the tile alone: how wide the words are
 * turns on the runner's rasteriser, and what English does too (a long source name in two lines) is not this label's.
 * The chip is the desktop app's (the web build never draws it), so it is put in by hand on the tiles whose source takes a key; the CSS is the same everywhere.
 */
const KEYED = /TMDB|IGDB|Comic Vine|YouTube/
const LABELS = { de: de.quantum!.categoryPicker!.keyNeeded!, en: en.quantum.categoryPicker.keyNeeded }

/** With `label` in each keyed tile's bottom row: how far a chip gets past its tile's right edge (0 if none does), and which source names it pushes onto two lines. */
const withChips = (page: Page, label: string) =>
  page.evaluate(
    ({ label, keyed }) => {
      let tiles = 0
      let past = 0
      const wrapped: string[] = []
      for (const tile of document.querySelectorAll('.q-tile')) {
        const source = tile.querySelector('.q-tile-src')!
        if (!new RegExp(keyed).test(source.textContent!)) continue
        const chip = document.createElement('span')
        chip.className = 'q-key-chip'
        chip.textContent = label
        source.parentElement!.appendChild(chip)
        tiles += 1
        past = Math.max(past, chip.getBoundingClientRect().right - tile.getBoundingClientRect().right)
        const words = document.createRange()
        words.selectNodeContents(source)
        if (words.getClientRects().length > 1) wrapped.push(source.textContent!)
        chip.remove()
      }

      return { tiles, past, wrapped }
    },
    { label, keyed: KEYED.source },
  )

// eX-Zed is not supported under 1184px (it says so there).
for (const [theme, widths] of [['quantum', [800, 1440, 1920]], ['exzed', [1184, 1440, 1920]], ['moebius', [800, 1440, 1920]]] as const) {
  for (const width of widths) {
    test(`${theme} at ${width}: the German key label takes no more of a tile than the English one`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
      // No list: the first run's picker is the base layer.
      await page.route('**/api/lists', (route) => route.fulfill({ json: [] }))
      await page.addInitScript((chosen) => {
        localStorage.setItem('language', 'de')
        localStorage.setItem('reducedMotion', 'true')
        localStorage.setItem('theme', chosen)
      }, theme)
      await page.goto('/')
      await page.locator('.q-tile').first().waitFor()
      await page.evaluate(() => document.fonts.ready)

      const english = await withChips(page, LABELS.en)
      const german = await withChips(page, LABELS.de)

      expect(german.tiles, 'tiles with a keyed source').toBeGreaterThan(3)
      expect(german.past, 'past the tile’s edge').toBeLessThanOrEqual(english.past + 0.5)
      expect(english.wrapped, 'source names in two lines').toEqual(expect.arrayContaining(german.wrapped))
    })
  }
}

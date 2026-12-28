import { expect, test, type Page } from '@playwright/test'
import { de } from '../src/locale/de.js'
import { en } from '../src/locale/en.js'
import { ru } from '../src/locale/ru.js'

/**
 * BL-274 and BL-275, in both engines: in every theme and language, the key chip stands inside its tile and leaves the source's name on one line. BL-275 shortened the label
 * in English and German to do it. The chip is the desktop app's (the web build never draws it), so it is put in by hand on the tiles whose source takes a key; the CSS is the same everywhere.
 */
const KEYED = /TMDB|IGDB|Comic Vine|YouTube/
const LABELS = { en: en.quantum.categoryPicker.keyNeeded, de: de.quantum!.categoryPicker!.keyNeeded!, ru: ru.quantum!.categoryPicker!.keyNeeded! }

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
    for (const language of ['en', 'de', 'ru'] as const) {
      test(`${theme} at ${width} in ${language}: the key chip fits its tile and breaks no source name`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
        // No list: the first run's picker is the base layer.
        await page.route('**/api/lists', (route) => route.fulfill({ json: [] }))
        await page.addInitScript(([chosen, spoken]) => {
          localStorage.setItem('language', spoken!)
          localStorage.setItem('reducedMotion', 'true')
          localStorage.setItem('theme', chosen!)
        }, [theme, language])
        await page.goto('/')
        await page.locator('.q-tile').first().waitFor()
        // A first pass brings in the faces the label needs; the second is measured in them.
        await withChips(page, LABELS[language])
        await page.evaluate(() => document.fonts.ready)

        const found = await withChips(page, LABELS[language])

        expect(found.tiles, 'tiles with a keyed source').toBeGreaterThan(3)
        expect(found.past, 'past the tile’s edge').toBeLessThanOrEqual(0.5)
        expect(found.wrapped, 'source names in two lines').toEqual([])
      })
    }
  }
}

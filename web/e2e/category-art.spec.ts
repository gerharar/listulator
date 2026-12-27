import { expect, test, type Page } from '@playwright/test'
import { de } from '../src/locale/de.js'
import { en } from '../src/locale/en.js'
import { ru } from '../src/locale/ru.js'

/**
 * H-059, in both engines: Quantum's tile drawings are schematics. One box for all, as tall as the tile and against its right edge, under its words; a chip on a
 * tile is opaque, so no line of the art shows in it. The key chip is the desktop app's (the web build never draws it) and a count needs lists, so both are put
 * in by hand: the CSS is the same everywhere. The longest key label of each language, a two-digit count.
 */
const WORDS = { en: en.quantum, de: de.quantum!, ru: ru.quantum! }
const SKINS = ['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone', 'light-grey']

async function openPicker(page: Page, { language = 'en', skin = 'dark-orange' } = {}) {
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: false } }))
  // No list: the first run's picker is the base layer.
  await page.route('**/api/lists', (route) => route.fulfill({ json: [] }))
  await page.addInitScript(
    ([chosenLanguage, chosenSkin]) => {
      localStorage.setItem('language', chosenLanguage!)
      localStorage.setItem('reducedMotion', 'true')
      localStorage.setItem('theme', 'quantum')
      localStorage.setItem('skin', chosenSkin!)
    },
    [language, skin],
  )
  await page.goto('/')
  await page.locator('.q-tile').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

/** Every tile as one that holds lists or not, with a count and the key label on it. */
const putChips = (page: Page, { used, label }: { used: boolean; label: string }) =>
  page.evaluate(
    ({ used, label }) => {
      for (const tile of document.querySelectorAll('.q-tile')) {
        tile.classList.toggle('used', used)
        for (const [at, name, text] of [['.q-tile-name', 'q-count-chip', '88'], ['.q-tile-foot', 'q-key-chip', label]] as const) {
          tile.querySelector(`.${name}`)?.remove()
          const chip = document.createElement('span')
          chip.className = name
          chip.textContent = text
          tile.querySelector(at)!.appendChild(chip)
        }
      }
    },
    { used, label },
  )

/** The whole pixels inside a box: a screenshot of the element rounds outward and takes in a row of what lies beside it. */
const inside = ({ x, y, width, height }: { x: number; y: number; width: number; height: number }) => ({
  x: Math.ceil(x),
  y: Math.ceil(y),
  width: Math.floor(x + width) - Math.ceil(x),
  height: Math.floor(y + height) - Math.ceil(y),
})

const showArt = (page: Page, shown: boolean) =>
  page.evaluate((shown) => {
    for (const svg of document.querySelectorAll<SVGElement>('.q-tile-art svg')) svg.style.visibility = shown ? '' : 'hidden'
  }, shown)

for (const language of ['en', 'de', 'ru'] as const) {
  test(`at 800 in ${language}: no line of the art shows in a chip, on a tile with lists or without`, async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 900 })
    await openPicker(page, { language })

    for (const used of [false, true]) {
      await putChips(page, { used, label: WORDS[language].categoryPicker.keyNeeded! })
      for (const chip of await page.locator('.q-tile .q-count-chip, .q-tile .q-key-chip').all()) {
        await chip.scrollIntoViewIfNeeded()
        const clip = inside((await chip.boundingBox())!)
        const over = await page.screenshot({ clip })
        await showArt(page, false)
        const clear = await page.screenshot({ clip })
        await showArt(page, true)
        expect(over.equals(clear), `used ${used}: ${await chip.evaluate((el) => `${el.closest('.q-tile')!.querySelector('b')!.textContent} ${el.className}`)}`).toBe(true)
      }
    }
  })
}

test('each drawing is as tall as its tile, against its right edge, and under its words', async ({ page }) => {
  await openPicker(page)
  const tiles = await page.locator('.q-tile').evaluateAll((all) =>
    all.map((tile) => {
      const inner = tile.getBoundingClientRect()
      const art = tile.querySelector('.q-tile-art svg')!.getBoundingClientRect()
      const name = tile.querySelector('.q-tile-name b')!.getBoundingClientRect()
      const hit = document.elementFromPoint(name.x + name.width / 2, name.y + name.height / 2)

      return { short: inner.height - 4 - art.height, gap: inner.right - 2 - art.right, onTop: hit?.tagName }
    }),
  )

  expect(tiles).toHaveLength(12)
  for (const tile of tiles) {
    expect(Math.abs(tile.short)).toBeLessThan(0.5)
    expect(Math.abs(tile.gap)).toBeLessThan(0.5)
    expect(tile.onTop).toBe('B')
  }
})

test('the lines take each skin’s own colour', async ({ page }) => {
  const seen = new Set<string>()
  await openPicker(page)
  for (const skin of SKINS) {
    await page.evaluate((skin) => document.documentElement.setAttribute('data-theme', skin), skin)
    seen.add(await page.locator('.q-tile-art svg .m').first().evaluate((el) => getComputedStyle(el).stroke))
  }

  expect(seen.size).toBe(SKINS.length)
})

test('List Vault’s door is 220px and not faded as a whole', async ({ page }) => {
  await openPicker(page)
  await page.getByRole('button', { name: en.quantum.vaultShelf.browse }).click()
  const door = page.locator('.q-vb-art svg')

  await expect(door).toHaveCSS('width', '220px')
  await expect(door).toHaveCSS('height', '220px')
  await expect(page.locator('.q-vb-art')).toHaveCSS('opacity', '1')
})

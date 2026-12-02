import { expect, test, type Page } from '@playwright/test'
import { de } from '../src/locale/de.js'
import { en } from '../src/locale/en.js'
import { ru } from '../src/locale/ru.js'
import { useHomeFixture } from './fixtures.js'

/**
 * The List Vault's status column under eX-Zed (found by the owner at Checkpoint H, 2026-12-02: "ЕЩЁ ИДЁТ" broke into two lines though it is no longer than "ЗАКОНЧЕН", and "ABGESCHLOSSEN"
 * ran over the column into the item count). The column was a fixed 128px: eight characters of this font, less than the tag's own 8px of padding and border. Now it is as wide as this
 * language's longest status tag, and a tag never wraps: every tag is one 20px line inside its column, before the item count.
 */
const LOCALES = { en, ru, de } as const

const entry = (n: number) => ({
  externalRef: `canonical:lists/movie/${n}.yaml`,
  title: `Movie list ${n}`,
  category: 'movie',
  itemCount: 10 + n,
  totalMinutes: 600 + n * 60,
  status: n % 2 === 0 ? 'complete' : 'ongoing',
  tracked: false,
})

async function openVault(page: Page, language: keyof typeof LOCALES) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await useHomeFixture(page)
  const library = Array.from({ length: 4 }, (_, n) => entry(n))
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [library[0]], reachable: true } }))
  await page.route('**/api/library', (route) => route.fulfill({ json: { entries: library, reachable: true } }))
  await page.addInitScript((entries) => {
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: 'exzed-1d', language }))
  await page.goto('/')
  await page.getByRole('button', { name: LOCALES[language].quantum.home.newList }).click()
  await page.getByRole('button', { name: LOCALES[language].quantum.vaultShelf.browse }).click()
  await page.locator('.q-vb-count', { hasText: /^4$/ }).waitFor()
  // The only category with lists, found by its count in any language.
  await page.locator('.q-vb-cat').filter({ has: page.locator('.q-vb-count', { hasText: /^4$/ }) }).click()
  await page.locator('.q-vb-row').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

for (const language of ['en', 'ru', 'de'] as const) {
  test(`${language}: every status tag in the Vault is one 20px line inside its column, before the item count`, async ({ page }) => {
    await openVault(page, language)
    const tags = await page.locator('.q-vb-row').evaluateAll((rows) =>
      rows.map((row) => {
        const tag = row.querySelector('.q-status')!.getBoundingClientRect()
        const cell = row.querySelector('.q-vb-status')!.getBoundingClientRect()
        const items = row.querySelector('.q-vb-items')!.getBoundingClientRect()
        // The tag's 2px ring is an outline outside its box.
        return { text: row.querySelector('.q-status')!.textContent, height: Math.round(tag.height), right: Math.round(tag.right) + 2, cell: Math.round(cell.right), items: Math.round(items.left) }
      }),
    )
    expect(new Set(tags.map((tag) => tag.text)).size, 'both statuses are shown').toBe(2)
    for (const tag of tags) {
      expect(tag.height, `"${tag.text}" is one 20px line`).toBe(20)
      expect(tag.right, `"${tag.text}" stays in its column`).toBeLessThanOrEqual(tag.cell)
      expect(tag.right, `"${tag.text}" stops before the item count`).toBeLessThan(tag.items)
    }
  })
}

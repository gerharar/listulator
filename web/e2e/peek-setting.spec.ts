import { expect, test, type Page } from '@playwright/test'
import { en } from '../src/locale/en.js'
import { de } from '../src/locale/de.js'
import { ru } from '../src/locale/ru.js'
import { q, useHomeFixture } from './fixtures.js'

/**
 * The setting "Peek at the background" (H-054, task 67.4), in both engines: last under Settings → Screen, on by default, kept over a reload; off, a
 * right press on the background hides nothing. At 800 × 600, the smallest window, its line fits in every language.
 */
/** What of the locale is needed to open Settings, in any language. */
type Words = { settings: { title: string } }

async function openSettings(page: Page, preferences: Record<string, string> = {}, words: Words = q) {
  await useHomeFixture(page)
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) if (localStorage.getItem(key) === null) localStorage.setItem(key, value)
  }, Object.entries(preferences))
  await page.goto('/')
  await expect(page.locator('.q-home-row').first()).toBeVisible({ timeout: 15_000 })
  await gear(page, words).click()
  await expect(page.locator('.q-settings-check').first()).toBeVisible()
}

const gear = (page: Page, words: Words = q) => page.getByRole('button', { name: words.settings.title, exact: true })

const box = (page: Page) => page.getByRole('checkbox', { name: q.settings.peekBackground })
const held = async (page: Page) => {
  await page.mouse.move(6, 400)
  await page.mouse.down({ button: 'right' })
  const hidden = await page.evaluate(() => document.documentElement.hasAttribute('data-peek'))
  await page.mouse.up({ button: 'right' })

  return hidden
}

test('off, a right press on the background hides nothing, also after a reload; on again it does', async ({ page }) => {
  await openSettings(page, { reducedMotion: 'true' })
  await expect(box(page)).toBeChecked()
  expect(await held(page)).toBe(true)

  await box(page).uncheck()
  expect(await held(page)).toBe(false)
  await page.reload()
  await expect(page.locator('.q-home-row').first()).toBeVisible()
  expect(await held(page)).toBe(false)

  await gear(page).click()
  await box(page).check()
  expect(await held(page)).toBe(true)
})

for (const theme of ['quantum', 'exzed']) {
  for (const [language, words] of [['en', en], ['ru', ru], ['de', de]] as const) {
    test(`at 800 × 600 in ${theme}, ${language}: the line fits, with its (?)`, async ({ page }) => {
      await page.setViewportSize({ width: 800, height: 600 })
      await openSettings(page, { theme, language, reducedMotion: 'true' }, words.quantum)
      const line = page.locator('.q-settings-line', { hasText: words.quantum.settings.peekBackground })
      await line.scrollIntoViewIfNeeded()
      await expect(line).toBeVisible()
      const fits = await line.evaluate((node) => {
        const view = document.documentElement.clientWidth
        return [...node.querySelectorAll('label, button')].every((part) => {
          const box = part.getBoundingClientRect()
          return box.left >= 0 && box.right <= view && part.scrollWidth <= part.clientWidth + 1
        })
      })
      expect(fits).toBe(true)
      await page.screenshot({ path: test.info().outputPath(`settings-${theme}-${language}.png`) })
    })
  }
}

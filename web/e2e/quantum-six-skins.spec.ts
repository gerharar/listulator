import { expect, test, type Page } from '@playwright/test'
import { useHomeFixture } from './fixtures.js'

/** H-057: the sixth skin makes Settings' chips and the skin menu one longer. Both must fit an 800px window in every language, and Breach is a light skin. */
const LANGUAGES = ['en', 'de', 'ru'] as const

/** Is every one of these inside the window, with none of its own words cut? */
const fits = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((nodes) =>
    nodes.map((node) => {
      const box = node.getBoundingClientRect()

      return box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight && node.scrollWidth <= node.clientWidth
    }),
  )

for (const language of LANGUAGES) {
  test(`${language}: six skin chips and six menu rows fit an 800×600 window`, async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 600 })
    await page.addInitScript((value) => {
      localStorage.setItem('theme', 'quantum')
      localStorage.setItem('skin', 'light-grey')
      localStorage.setItem('language', value)
    }, language)
    await useHomeFixture(page)
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light-grey')
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'light')

    await page.locator('.q-skin-btn').click()
    const rows = page.locator('.q-pop .q-pop-menu button')
    await expect(rows).toHaveCount(6)
    await expect(rows.last()).toHaveText('Breach')
    expect(await fits(page, '.q-pop .q-pop-menu button')).toEqual(Array(6).fill(true))
    await page.keyboard.press('Escape')

    await page.locator('.q-appheader .tools > button').nth(1).click()
    const chips = page.locator('.q-settings .q-chip.skin')
    await expect(chips).toHaveCount(6)
    await expect(chips.last()).toHaveText('Breach')
    await chips.last().scrollIntoViewIfNeeded()
    expect(await fits(page, '.q-settings .q-chip.skin')).toEqual(Array(6).fill(true))
  })
}

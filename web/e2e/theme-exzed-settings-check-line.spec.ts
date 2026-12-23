import { expect, test } from '@playwright/test'
import { de } from '../src/locale/de.js'
import { en } from '../src/locale/en.js'
import { ru } from '../src/locale/ru.js'

/**
 * Settings' checkboxes keep a 16px line in eX-Zed (59.6, design's X-028): the one line on body text that is not the role's 24px, allowed only for a box that never wraps. So every
 * label of the three languages stays one line, 32px high (8px, a 16px line, 8px: the Settings board's row), in the narrowest window (1080, a 976px section) and a wider one.
 * If a label or a language comes that wraps there, the line becomes the role's 24px (or the label is shortened): this spec says so by failing.
 */
const LOCALES = { en, ru, de } as const

for (const language of ['en', 'ru', 'de'] as const)
  for (const width of [1080, 1440])
    test(`settings checks in ${language} at ${width}px stay one line of 32px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.addInitScript((entries) => {
        for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
      }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: 'exzed-1d', language }))
      await page.goto('/')
      await page.locator('.q-home-row').first().waitFor()
      await page.getByRole('button', { name: LOCALES[language].quantum.appHeader.settings, exact: true }).click()
      await page.locator('.q-settings-check').first().waitFor()
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(300)
      const heights = await page.locator('.q-settings-check').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
      expect(heights.length).toBeGreaterThanOrEqual(5)
      expect(heights).toEqual(heights.map(() => 32))
    })

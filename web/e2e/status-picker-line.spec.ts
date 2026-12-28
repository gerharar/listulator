import { expect, test } from '@playwright/test'
import { en } from '../src/locale/en.js'
import { ru } from '../src/locale/ru.js'

/** Edit List's three status buttons stand on one line in every theme (owner, 2026-12-29). German's are wider than the card in all three and wrap there. */
for (const theme of ['quantum', 'exzed', 'moebius'] as const) {
  for (const [language, words] of [['en', en], ['ru', ru]] as const) {
    test(`${theme}, ${language}: Edit List’s status buttons are on one line`, async ({ page }) => {
      await page.setViewportSize({ width: 1184, height: 800 })
      await page.addInitScript(
        (entries) => {
          for (const [key, value] of entries) localStorage.setItem(key, value)
        },
        Object.entries({ theme, moebiusSkin: 'moebius-01', exzedSkin: 'exzed-1d', reducedMotion: 'true', language }),
      )
      const title = `Status line ${theme} ${language} ${test.info().project.name} ${Date.now()}`
      const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'movie' } })).json()
      try {
        const menu = words.quantum!.list!.moreMenu!
        await page.goto('/')
        await page.locator('.q-home-row', { hasText: title }).click()
        await page.getByRole('button', { name: menu.kicker!, exact: true }).click()
        await page.getByRole('button', { name: menu.edit!, exact: true }).click()
        await page.locator('.q-status-picker').waitFor()
        await page.evaluate(() => document.fonts.ready)
        const tops = await page.locator('.q-status-picker button').evaluateAll((all) => all.map((button) => (button as HTMLElement).offsetTop))
        expect(new Set(tops).size).toBe(1)
      } finally {
        await page.request.delete(`/api/lists/${list.id}`)
      }
    })
  }
}

import { expect, test, type Locator, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * eX-Zed's platform row under the pointer: the whole line takes the highlight, its name and code the highlight's ink, picked or not (design's Checkbox card, as Settings' check rows do).
 * In every skin and both engines: the highlight is white on Glemt, where the row's own white name vanished into it.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l']

const colours = (row: Locator) =>
  row.evaluate((el) => ({
    ground: getComputedStyle(el).backgroundColor,
    code: getComputedStyle(el.querySelector('.q-platpanel-code')!).color,
    name: getComputedStyle(el.querySelector('.q-platpanel-name')!).color,
  }))

/** The skin's highlight, as the browser resolves it. */
const highlight = (page: Page) =>
  page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('div'))
    probe.style.cssText = 'background: var(--zx-hl-bg); color: var(--zx-hl-ink)'
    const { backgroundColor, color } = getComputedStyle(probe)
    probe.remove()

    return { ground: backgroundColor, code: color, name: color }
  })

for (const skin of SKINS) {
  test(`${skin}: a platform row under the pointer is the highlight block with its ink, picked or not`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript((entries) => {
      for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
    }, Object.entries({ theme: 'exzed', exzedSkin: skin, reducedMotion: 'true' }))
    const title = `e2e platform-hover ${test.info().project.name} ${skin} ${Date.now()}`
    const list = (await (await page.request.post('/api/lists', { data: { title, mediaType: 'game' } })).json()) as { id: string }
    await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: [{ title: 'Unity', timeToConsumeMinutes: 900, tags: ['PS4'] }] } })

    try {
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: title }).click()
      await page.locator('.q-item .q-plat').click()
      await page.getByRole('button', { name: 'Edit platforms for Unity' }).click()
      await page.getByRole('dialog', { name: q.list.tags.panelLabel }).waitFor()

      const lit = await highlight(page)
      for (const pressed of ['true', 'false']) {
        const row = page.locator(`.q-platpanel-row[aria-pressed="${pressed}"]`).first()
        await page.mouse.move(2, 2)
        const rest = await colours(row)
        expect(rest.ground, `aria-pressed=${pressed} at rest is not lit`).not.toBe(lit.ground)
        await row.hover()
        await expect.poll(() => colours(row), { message: `aria-pressed=${pressed} under the pointer` }).toEqual(lit)
      }
    } finally {
      await page.request.delete(`/api/lists/${list.id}`)
    }
  })
}

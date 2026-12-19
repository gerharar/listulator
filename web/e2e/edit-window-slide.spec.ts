import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

const tags = q.list.tags
const LONG = 'A game with a title long enough to push its pencil well to the right'

/**
 * H-048 and X-039: the Platform panel opened from the Edit window's field. Where the two do not fit side by side, both slide sideways together until they do, nothing inside them moved or cut,
 * and the tail, which no longer touches its button, is dropped. eX-Zed's pair is 560 + 560 on one 2px divider, Quantum's 360 + 320 with 8px between. In both engines.
 */
const CASES = [
  { theme: 'exzed', view: { width: 1280, height: 720 }, gap: -2, item: 'Unity' },
  { theme: 'exzed', view: { width: 1128, height: 800 }, gap: -2, item: LONG },
  { theme: 'quantum', view: { width: 800, height: 600 }, gap: 8, item: 'Unity' },
]

async function openEdit(page: Page, theme: string, item: string) {
  await page.addInitScript((entries) => {
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ theme, exzedSkin: 'exzed-1d', skin: 'dark-orange', reducedMotion: 'true' }))
  const title = `e2e slide ${test.info().project.name} ${theme} ${item.length} ${Date.now()} ${Math.random().toString(36).slice(2, 6)}`
  const list = (await (await page.request.post('/api/lists', { data: { title, mediaType: 'game' } })).json()) as { id: string }
  await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: [{ title: item, timeToConsumeMinutes: 900 }] } })
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.getByRole('button', { name: `Edit ${item}` }).click()
  await page.evaluate(() => document.fonts.ready)

  return list
}

const field = (page: Page) => page.getByRole('button', { name: new RegExp(`^${tags.platform}:`) })
const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!

for (const { theme, view, gap, item } of CASES) {
  test(`${theme} ${view.width}x${view.height}: the Edit window and its panel slide together onto the screen, and Save still takes the press (H-048)`, async ({ page }) => {
    await page.setViewportSize(view)
    const list = await openEdit(page, theme, item)

    try {
      await page.waitForTimeout(300)
      const before = await box(page, '.q-pop')
      await expect(page.locator('.q-pop > .q-pop-tail')).toBeVisible()
      await field(page).click()
      await page.getByRole('dialog', { name: tags.panelLabel }).waitFor()

      const pair = async () => {
        const edit = await box(page, '.q-pop')
        const panel = await box(page, '.q-platpanel')

        return { onScreen: edit.x >= 0 && panel.x + panel.width <= view.width, gap: Math.round(panel.x - edit.x - edit.width), width: Math.round(edit.width) }
      }
      await expect.poll(pair).toEqual({ onScreen: true, gap, width: Math.round(before.width) })
      await expect(page.locator('.q-pop > .q-pop-tail')).toBeHidden()

      // The press on Save closes the panel; the window may only go back once the press is over, or the button is gone from under it.
      await page.locator('.q-platpanel-row', { hasText: 'PlayStation 4' }).click()
      await page.getByRole('button', { name: q.list.itemActions.save, exact: true }).click()
      await expect(page.locator('.q-pop')).toHaveCount(0)
      await expect(page.locator('.q-item .q-plat')).toHaveText('PS4')
    } finally {
      await page.request.delete(`/api/lists/${list.id}`)
    }
  })

  test(`${theme} ${view.width}x${view.height}: closing the panel puts the Edit window and its tail back (H-048)`, async ({ page }) => {
    await page.setViewportSize(view)
    const list = await openEdit(page, theme, item)

    try {
      await page.waitForTimeout(300)
      const before = await box(page, '.q-pop')
      await field(page).click()
      await page.getByRole('dialog', { name: tags.panelLabel }).waitFor()
      await expect.poll(async () => (await box(page, '.q-pop')).x).toBeLessThan(before.x)

      await page.keyboard.press('Escape')

      await expect(page.getByRole('dialog', { name: tags.panelLabel })).toHaveCount(0)
      await expect.poll(async () => Math.round((await box(page, '.q-pop')).x)).toBe(Math.round(before.x))
      await expect(page.locator('.q-pop > .q-pop-tail')).toBeVisible()
    } finally {
      await page.request.delete(`/api/lists/${list.id}`)
    }
  })
}

import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

const tags = q.list.tags

/** A Games list where the column shows (one item has a platform) and the [+] to press is the last row, far down a short window. */
async function openGames(page: Page, theme: string, label: string) {
  await page.addInitScript((entries) => {
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ theme, exzedSkin: 'exzed-1d', skin: 'dark-orange', reducedMotion: 'true' }))
  const title = `e2e row picker ${test.info().project.name} ${label} ${Date.now()}`
  const list = (await (await page.request.post('/api/lists', { data: { title, mediaType: 'game' } })).json()) as { id: string }
  const items = [{ title: 'Half-Life', timeToConsumeMinutes: 900, tags: ['WIN'] }, ...Array.from({ length: 8 }, (_, n) => ({ title: `Game ${n + 1}`, timeToConsumeMinutes: 900 }))]
  await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()

  return list
}

const inside = async (page: Page, selector: string) => {
  const box = (await page.locator(selector).boundingBox())!
  const view = page.viewportSize()!

  return box.x >= 0 && box.y >= 0 && box.x + box.width <= view.width && box.y + box.height <= view.height
}

/** H-048 and X-039: the row's [+] opens the Platform picker alone, on screen wherever the row sits. In both engines. */
// eX-Zed's smallest window is 1128 wide (below it, its narrow-window notice covers the app).
for (const { theme, width, view } of [{ theme: 'quantum', width: 320, view: { width: 800, height: 600 } }, { theme: 'exzed', width: 560, view: { width: 1128, height: 600 } }]) {
  test(`${theme}: the row's [+] opens the picker alone, whole on a ${view.width}x${view.height} window, only its list scrolling (H-048)`, async ({ page }) => {
    await page.setViewportSize(view)
    const list = await openGames(page, theme, theme)

    try {
      const last = page.locator('.q-item', { hasText: 'Game 8' })
      await last.scrollIntoViewIfNeeded()
      await last.getByRole('button', { name: tags.addPlatforms('Game 8') }).click()
      const picker = page.getByRole('dialog', { name: tags.panelLabel })
      await picker.waitFor()
      await page.evaluate(() => document.fonts.ready)

      await expect(page.locator('.q-edit')).toHaveCount(0)
      await expect.poll(async () => (await page.locator('.q-pop').boundingBox())!.width).toBe(width)
      await expect.poll(() => inside(page, '.q-pop')).toBe(true)
      const scrolls = () =>
        page.evaluate(() => {
          const over = (selector: string) => {
            const element = document.querySelector<HTMLElement>(selector)!

            return element.scrollHeight > element.clientHeight
          }

          return { card: over('.q-pop-scroll'), list: over('.q-platpanel-list'), sideways: document.querySelector<HTMLElement>('.q-platpanel-list')!.scrollWidth > document.querySelector<HTMLElement>('.q-platpanel-list')!.clientWidth }
        })
      expect(await scrolls()).toEqual({ card: false, list: true, sideways: false })

      // The first pick turns the [+] into the code: the picker stays by it, and the chip is lit.
      await picker.locator('.q-platpanel-row', { hasText: 'PlayStation 4' }).click()
      const chip = last.locator('.q-plat')
      await expect(chip).toHaveText('PS4')
      await expect(chip).toHaveAttribute('aria-expanded', 'true')
      await expect.poll(() => inside(page, '.q-pop')).toBe(true)
      // Polled: the picker is placed again a moment after its [+] is replaced.
      const past = async () => (await page.locator('.q-pop').boundingBox())!.x - (await chip.boundingBox())!.x - (await chip.boundingBox())!.width
      await expect.poll(past, 'beside the slot it hangs from').toBeGreaterThanOrEqual(0)
      await page.screenshot({ path: `${process.env['TMPDIR']}/picker-${theme}.png` })

      await page.keyboard.press('Escape')
      await expect(picker).toHaveCount(0)
      await expect(chip).toHaveText('PS4')
    } finally {
      await page.request.delete(`/api/lists/${list.id}`)
    }
  })
}

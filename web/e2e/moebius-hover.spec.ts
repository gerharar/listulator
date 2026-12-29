import { expect, test, type Locator, type Page } from '@playwright/test'

/** What Moebius draws under the pointer (M-008: the wash, on everything that reacts). The pictures are compared, not the styles: a wash in the ground's own colour is a style and no change. */
async function open(page: Page, skin: string) {
  await page.addInitScript(
    (entries) => {
      for (const [key, value] of entries) localStorage.setItem(key, value)
    },
    Object.entries({ theme: 'moebius', moebiusSkin: skin, reducedMotion: 'true', language: 'en' }),
  )
  const title = `Moebius hover ${skin} ${test.info().project.name} ${Date.now()}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'movie' } })).json()
  await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: [{ title: 'Alpha', timeToConsumeMinutes: 30, group: 'G' }] } })
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator('.q-item .q-done').waitFor()
  await page.evaluate(() => document.fonts.ready)

  return list.id as string
}

for (const skin of ['moebius-01', 'moebius-12']) {
  test(`${skin}: the skin button, a group’s box and a setting’s box answer the pointer`, async ({ page }) => {
    const id = await open(page, skin)
    try {
      // The skin button washes as the icon button beside it does: a wash in the window's light ink does not show on the header's paper.
      const wash = async (button: Locator) => {
        await button.hover()

        return button.evaluate((element) => getComputedStyle(element).backgroundColor)
      }
      expect(await wash(page.locator('.q-skin-btn')), 'the skin button').toBe(await wash(page.locator('.q-appheader .q-icon-btn').first()))
      // M-008: a box lights on its own only where it does something of its own. A group head's marks the group; an item row's does what the row does.
      // The box's own cell, against the pointer elsewhere on its row, so that the row's own wash does not count for the box's.
      for (const [name, cell, lights] of [['a group’s box', page.locator('.q-group .q-done').first(), true], ['an item’s box', page.locator('.q-item .q-done').first(), false]] as const) {
        await cell.locator('..').hover()
        const beside = await cell.screenshot()
        await cell.hover()
        expect((await cell.screenshot()).equals(beside), name).toBe(!lights)
      }
      await page.getByRole('button', { name: 'Settings' }).click()
      const row = page.locator('.q-settings-check').first()
      const input = row.locator('input')
      const around = async () => {
        const at = (await input.boundingBox())!

        return page.screenshot({ clip: { x: at.x - 4, y: at.y - 4, width: at.width + 8, height: at.height + 8 } })
      }
      await page.mouse.move(0, 400)
      const rest = await around()
      await row.hover()
      expect(!(await around()).equals(rest), 'a setting’s box, from anywhere on its row').toBe(true)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

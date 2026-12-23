import { expect, test } from '@playwright/test'
import { q } from './fixtures.js'

const tags = q.list.tags

/** Where it lands: beside the Edit window on the right; on the left when the Edit window is further right; and in a short window, where both are cramped. */
const CASES = [
  { where: 'on the right', height: 900, item: 'Unity' },
  { where: 'on the left', height: 900, item: 'A game with a title long enough to push its pencil, and so its Edit window, to the right' },
  { where: 'in a short window', height: 560, item: 'Unity' },
]

/**
 * The Edit window and its Platform panel are one joined window in eX-Zed (X-002 answer 5, the Popover card and the List-Popovers-Games board; X-038 9, BL-220): the same height, from the same top,
 * one 2px divider between them, however tall the Edit window is. Quantum keeps two windows 8px apart (the identity compare). In both engines.
 */
for (const { where, height, item } of CASES) test(`the Platform panel joined to the Edit window is as tall as it, with one 2px divider, ${where} (X-038 9)`, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ theme: 'exzed', exzedSkin: 'exzed-1d', skin: 'dark-orange', reducedMotion: 'true' }))
  const title = `e2e joined ${test.info().project.name} ${where} ${Date.now()}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'game' } })).json()
  await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: [{ title: item, timeToConsumeMinutes: 900 }] } })

  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.getByRole('button', { name: `Edit ${item}` }).click()
    await page.getByRole('button', { name: tags.fieldLabel(tags.platform, tags.notSet) }).click()
    const panel = page.getByRole('dialog', { name: tags.panelLabel })
    await panel.waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(300)

    const joined = async () => {
      const edit = (await page.locator('.q-pop').boundingBox())!
      const box = (await panel.boundingBox())!
      const left = box.x < edit.x

      return { top: box.y - edit.y, height: box.height - edit.height, overlap: left ? box.x + box.width - edit.x : edit.x + edit.width - box.x }
    }
    await expect.poll(joined).toEqual({ top: 0, height: 0, overlap: 2 })

    // One frame round both: the 2px line runs straight across the divider, top and bottom (the panel's own outer ring cut 4px out of it).
    const edit = (await page.locator('.q-pop').boundingBox())!
    const box = (await panel.boundingBox())!
    const left = box.x < edit.x
    expect(left, 'the side this case is for').toBe(where === 'on the left')
    const seam = left ? edit.x + 1 : box.x + 1
    for (const [side, y] of [['top', edit.y], ['bottom', edit.y + edit.height - 2]] as const) {
      const shot = await page.screenshot({ clip: { x: seam - 8, y, width: 16, height: 2 } })
      const colours = await page.evaluate(async (base64) => {
        const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
        const context = canvas.getContext('2d')!
        context.drawImage(bitmap, 0, 0)
        const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data

        return [...new Set(Array.from({ length: bitmap.width * bitmap.height }, (_, n) => `${data[n * 4]},${data[n * 4 + 1]},${data[n * 4 + 2]}`))]
      }, shot.toString('base64'))
      expect(colours, `the ${side} frame line across the divider is one colour, the frame’s`).toEqual(['255,255,0'])
    }

    // The list is what scrolls: the search stays a whole field, and the two stay one height when the list changes.
    const search = panel.getByRole('textbox')
    await search.fill('p')
    expect((await search.boundingBox())!.height).toBeGreaterThanOrEqual(36)
    await expect.poll(joined).toEqual({ top: 0, height: 0, overlap: 2 })
  } finally {
    await page.request.delete(`/api/lists/${list.id}`)
  }
})

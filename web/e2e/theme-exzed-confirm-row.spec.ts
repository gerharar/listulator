import { expect, test, type Page } from '@playwright/test'

/**
 * The list menu's Delete List confirm under eX-Zed (found by the owner at Checkpoint H, 2026-12-02: in Russian, and in German, Cancel stood above Delete instead of beside it). The confirm's
 * actions row wraps rather than leave the card (51.2c), and in these two languages the two bracketed buttons were wider than the card's inside. Its two buttons are one row: Cancel, then
 * Delete, level, inside the card, in every language.
 */
/**
 * The card's box once the popover has placed itself: the same box for three frames running. It is already opaque while it is unplaced (right edge 1690, then 1432 within 80ms in WebKit),
 * so opacity is no sign of it (BL-198, BL-206).
 */
const placed = (page: Page) =>
  page.locator('.q-pop').first().evaluate(
    (card) =>
      new Promise<void>((resolve) => {
        let last = ''
        let still = 0
        const look = () => {
          const box = card.getBoundingClientRect()
          const now = `${box.left},${box.top},${box.width},${box.height}`
          still = now === last ? still + 1 : 0
          last = now
          if (still >= 3) resolve()
          else requestAnimationFrame(look)
        }
        look()
      }),
  )

async function openDelete(page: Page, language: string) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: 'exzed-1d', language }))
  const title = `Confirm ${language} ${test.info().project.name} ${Date.now()} ${Math.random().toString(36).slice(2, 6)}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'movie' } })).json()
  await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: [{ title: 'Alpha', timeToConsumeMinutes: 30 }] } })
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator('.q-item').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.locator('button:has(svg[data-pixel-icon="more"])').click()
  // Delete List is the menu's last row, in every language.
  await page.locator('.q-pop .q-pop-menu .q-btn').last().click()
  await page.locator('.q-pop .q-pop-actions').waitFor()
  await placed(page)

  return list.id as string
}

for (const language of ['en', 'ru', 'de']) {
  test(`${language}: the Delete List confirm's Cancel and Delete are one row, Cancel first, inside the card`, async ({ page }) => {
    const id = await openDelete(page, language)
    try {
      const read = await page.locator('.q-pop .q-pop-actions').evaluate((row) => {
        const card = row.closest('.q-pop')!.getBoundingClientRect()
        const buttons = [...row.querySelectorAll('button')].map((button) => {
          const box = button.getBoundingClientRect()
          return { text: button.textContent, top: Math.round(box.top), left: Math.round(box.left), right: Math.round(box.right), height: Math.round(box.height) }
        })
        return { buttons, card: { left: Math.round(card.left), right: Math.round(card.right), width: Math.round(card.width) } }
      })
      expect(read.buttons, 'two buttons').toHaveLength(2)
      const [cancel, remove] = read.buttons as [(typeof read.buttons)[number], (typeof read.buttons)[number]]
      expect(remove.top, `"${cancel.text}" and "${remove.text}" are level (card ${read.card.width}px)`).toBe(cancel.top)
      expect(cancel.right, 'Cancel comes first').toBeLessThan(remove.left)
      expect(remove.right, 'inside the card').toBeLessThanOrEqual(read.card.right)
      // A card that grows stays on the screen: the popover keeps 8px from the window's edges (in English too it hangs past the list's frame, by the ⋯ near the right).
      expect(read.card.left, 'on the screen, left').toBeGreaterThanOrEqual(8)
      expect(read.card.right, 'on the screen, right').toBeLessThanOrEqual(1440 - 8)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

for (const language of ['ru', 'de']) {
  test(`${language}: the Delete group confirm's two buttons are one row too`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript((entries) => {
      for (const [key, value] of entries) localStorage.setItem(key, value)
    }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: 'exzed-1d', language }))
    const title = `Group confirm ${language} ${test.info().project.name} ${Date.now()} ${Math.random().toString(36).slice(2, 6)}`
    const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'tv' } })).json()
    await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: [{ title: 'Alpha', timeToConsumeMinutes: 30, group: 'Season 1' }] } })
    try {
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: title }).click()
      await page.locator('.q-group').first().waitFor()
      await page.evaluate(() => document.fonts.ready)
      await page.locator('.q-group').first().hover()
      await page.locator('.q-group-remove').first().click()
      const buttons = page.locator('.q-pop .q-pop-actions button')
      await expect(buttons).toHaveCount(2)
      await placed(page)
      const [keep, remove] = [(await buttons.nth(0).boundingBox())!, (await buttons.nth(1).boundingBox())!]
      expect(Math.round(remove.y), 'level').toBe(Math.round(keep.y))
      expect(keep.x + keep.width, 'Keep comes first').toBeLessThan(remove.x)
    } finally {
      await page.request.delete(`/api/lists/${list.id}`)
    }
  })
}

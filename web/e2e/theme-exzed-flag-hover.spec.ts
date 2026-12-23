import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * BL-171, the Tags popover: under eX-Zed a flag's row in the Type list (Music: Live) lights as the highlight under the pointer, and its tick box, an unticked one, was drawn in `frame`,
 * which is the highlight itself on Lode and Glemt: the box vanished. Under the pointer the box is drawn in the highlight's ink, ticked or not, as the platform rows' box is.
 * In every skin and both engines.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l']

const box = (flag: Locator) =>
  flag.locator('.q-tagchoice-box').evaluate((el) => {
    const style = getComputedStyle(el)
    return { frame: style.borderTopColor, ground: style.backgroundColor }
  })

/** The skin's highlight and its ink, as the browser resolves them. */
const highlight = (page: Page) =>
  page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('div'))
    probe.style.cssText = 'background: var(--zx-hl-bg); color: var(--zx-hl-ink)'
    const { backgroundColor, color } = getComputedStyle(probe)
    probe.remove()

    return { ground: backgroundColor, ink: color }
  })

for (const skin of SKINS) {
  test(`${skin}: a flag's tick box under the pointer is drawn in the highlight's ink, ticked or not`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript((entries) => {
      for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
    }, Object.entries({ theme: 'exzed', exzedSkin: skin, reducedMotion: 'true' }))
    const title = `e2e flag-hover ${test.info().project.name} ${skin} ${Date.now()}`
    const list = (await (await page.request.post('/api/lists', { data: { title, mediaType: 'music' } })).json()) as { id: string }
    await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: [{ title: 'The Red Sea', timeToConsumeMinutes: 40 }] } })

    try {
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: title }).click()
      await page.getByRole('button', { name: 'Edit The Red Sea' }).click()
      await page.locator('.q-pop').getByRole('button', { name: /^Type:/ }).click()
      const listbox = page.getByRole('listbox')
      await listbox.waitFor()
      const flag = listbox.locator('.q-tagchoice-flag').first()
      const lit = await highlight(page)

      for (const ticked of [false, true]) {
        if (ticked) await flag.click()
        await page.mouse.move(2, 2)
        await flag.hover()
        await expect.poll(() => flag.evaluate((el) => getComputedStyle(el).backgroundColor), { message: `the row is the highlight (ticked: ${ticked})` }).toBe(lit.ground)
        const { frame, ground } = await box(flag)
        expect(frame, `the box's frame (ticked: ${ticked})`).toBe(lit.ink)
        expect(ground === lit.ground && frame === lit.ground, `the box is told from the row (ticked: ${ticked})`).toBe(false)
      }
    } finally {
      await page.request.delete(`/api/lists/${list.id}`)
    }
  })
}

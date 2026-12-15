import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * H-043 (Phase 61, task 61.5): even sizes, in Quantum, read from the rendered page. The done box measures 20 x 20 and sits 13px from a row's top (a row is 46), a row's meter is 14 tall and a
 * header's 18, the half-ticked box's dash is centred on whole pixels in its 18px interior, and no text renders at 12.5px. eX-Zed keeps its own sizes (identity compare, not this spec).
 */
async function settle(page: Page) {
  await page.waitForFunction(() => document.getAnimations().length === 0)
}

/** Every element that draws text at 12.5px: a selector path for each, for the failure message. */
const textAt125 = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = []
    for (const element of document.querySelectorAll<HTMLElement>('body *')) {
      if (![...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())) continue
      if (parseFloat(getComputedStyle(element).fontSize) === 12.5) found.push(`${element.tagName.toLowerCase()}.${[...element.classList].join('.')}`)
    }

    return found
  })

test('the done box is 20 x 20, 13px from the top of a 46px row; a half-ticked box has a centred 10 x 2 dash; the list header’s meter is 18, a Home row’s 14; no text is 12.5px', async ({ page }) => {
  const title = `e2e even sizes ${Date.now()}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'tv' } })).json()
  const items = ['Alpha', 'Beta', 'Gamma'].map((name) => ({ title: name, timeToConsumeMinutes: 30, group: 'Season 1' }))
  expect((await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })).ok()).toBe(true)

  try {
    await page.setViewportSize({ width: 1600, height: 900 })
    await page.goto('/')
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark-orange'))
    await expect(page.getByRole('heading', { name: 'My Lists' })).toBeVisible({ timeout: 15_000 })
    await settle(page)

    // Home: a row's meter is 14 tall, and nothing is 12.5px.
    const row = page.locator('.q-home-row', { hasText: title })
    expect((await row.locator('.q-meter').boundingBox())!.height).toBe(14)
    expect(await textAt125(page), 'Home').toEqual([])

    await page.getByRole('button', { name: q.appHeader.settings, exact: true }).click()
    await page.locator('.q-settings-body').waitFor()
    await settle(page)
    expect(await textAt125(page), 'Settings').toEqual([])

    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-item').first().waitFor()
    await settle(page)

    // The list: the header's meter is 18, a row's box is 20 x 20 and 13px from the row's top.
    expect((await page.locator('.q-list-head .q-meter').first().boundingBox())!.height).toBe(18)
    const item = page.locator('.q-item', { hasText: 'Alpha' })
    const itemBox = (await item.boundingBox())!
    const square = (await item.getByRole('checkbox').locator('> span').boundingBox())!
    expect([square.width, square.height]).toEqual([20, 20])
    expect(square.y - itemBox.y).toBe(13)
    expect(await textAt125(page), 'the list').toEqual([])

    // A half-ticked group box: the dash is centred on whole pixels, the same space either side in the 18px interior.
    await item.getByRole('checkbox').click()
    const group = page.locator('.q-group', { hasText: 'Season 1' }).getByRole('checkbox')
    await expect(group).toHaveAttribute('aria-checked', 'mixed')
    const dash = await group.locator('> span').evaluate((node) => {
      const style = getComputedStyle(node, '::after')
      return [style.left, style.top, style.width, style.height]
    })
    expect(dash).toEqual(['4px', '8px', '10px', '2px'])
  } finally {
    await page.request.delete(`/api/lists/${list.id}`)
  }
})

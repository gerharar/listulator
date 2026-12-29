import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * NEW clears for what was on screen (H-062, 72.4l): a row below the view stays new until the reader gets to it, a label
 * stays while the list is open, and a folded group with something new in it is opened and stays so. Real writes against
 * the dev server, the list removed in a `finally`.
 */
async function withList(page: Page, items: { title: string; group?: string }[], fresh: { title: string; group?: string }[], run: (list: { id: string; title: string }) => Promise<void>) {
  const title = `e2e seen ${Date.now()}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'movie' } })).json()
  try {
    await page.request.post(`/api/lists/${list.id}/items/import`, { data: { items } })
    await page.request.post(`/api/lists/${list.id}/items/import`, { data: { items: fresh, arrived: true } })
    await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
    await run({ id: list.id, title })
  } finally {
    await page.request.delete(`/api/lists/${list.id}`)
  }
}

const stillNew = async (page: Page, id: string) => (await (await page.request.get(`/api/lists/${id}`)).json()).stats.newItems as number
const badges = (page: Page) => page.locator('.q-item').getByText(q.marks.newItem, { exact: true })

test('a new row below the view stays new until it has been on screen; its label stays until the list is closed', async ({ page }) => {
  const old = Array.from({ length: 60 }, (_, i) => ({ title: `Old ${i + 1}` }))
  await withList(page, old, [{ title: 'Late one' }, { title: 'Late two' }], async ({ id, title }) => {
    await page.goto('/')
    const row = page.locator('.q-home-row', { hasText: title })
    await expect(row).toContainText(q.marks.newCount(2))
    await row.click()
    await page.locator('.q-item').first().waitFor()

    // Out of view: two seconds are not enough, nor are twenty.
    await page.waitForTimeout(2000)
    expect(await stillNew(page, id)).toBe(2)

    await page.locator('.q-list-body').evaluate((body) => (body.scrollTop = body.scrollHeight))
    await expect.poll(() => stillNew(page, id), { timeout: 5000 }).toBe(0)
    await expect(badges(page)).toHaveCount(2)

    await page.keyboard.press('Escape')
    await expect(row).not.toContainText(q.marks.newCount(2))
    await row.click()
    await page.locator('.q-item').first().waitFor()
    await page.locator('.q-list-body').evaluate((body) => (body.scrollTop = body.scrollHeight))
    await expect(page.locator('.q-item', { hasText: 'Late two' })).toBeVisible()
    await expect(badges(page)).toHaveCount(0)
  })
})

test('a folded group with something new is opened, and is still open at the next visit', async ({ page }) => {
  const old = ['One', 'Two'].flatMap((group) => [1, 2, 3].map((i) => ({ title: `${group} ${i}`, group })))
  await withList(page, old, [{ title: 'Two new', group: 'Two' }], async ({ id, title }) => {
    await page.goto('/')
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify(['One', 'Two'])), `list:${id}:collapsed`)
    const row = page.locator('.q-home-row', { hasText: title })
    await row.click()

    await expect(page.locator('.q-item', { hasText: 'Two new' })).toBeVisible()
    await expect(page.locator('.q-item', { hasText: 'One 1' })).toHaveCount(0)
    await expect.poll(() => stillNew(page, id), { timeout: 5000 }).toBe(0)

    await page.keyboard.press('Escape')
    await row.click()
    await expect(page.locator('.q-item', { hasText: 'Two 1' })).toBeVisible()
  })
})

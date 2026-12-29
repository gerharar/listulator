import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * NEW clears for what was on screen (H-062, 72.4l): a row below the view stays new until the reader gets to it, a label
 * stays while the list is open, and a folded group with something new in it is opened and stays so. Real writes against
 * the dev server, the list removed in a `finally`.
 */
async function withList(page: Page, items: { title: string; group?: string }[], fresh: { title: string; group?: string }[], run: (list: { id: string; title: string }) => Promise<void>) {
  const title = `e2e seen ${Date.now()} ${Math.random().toString(36).slice(2, 6)}`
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

test('“2 New” goes to each new item in turn, falls as each is seen, and goes at none', async ({ page }) => {
  const old = ['One', 'Two', 'Three'].flatMap((group) => Array.from({ length: 30 }, (_, i) => ({ title: `${group} ${i + 1}`, group })))
  await withList(page, old, [{ title: 'Two new', group: 'Two' }, { title: 'Three new', group: 'Three' }], async ({ id, title }) => {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    const button = page.locator('.q-next-new')
    await expect(button).toHaveText(q.list.filter.nextNew(2))

    await button.click()
    await expect(page.locator('.q-item', { hasText: 'Two new' })).toBeInViewport({ ratio: 1 })
    await expect.poll(() => stillNew(page, id), { timeout: 5000 }).toBe(1)
    await expect(button).toHaveText(q.list.filter.nextNew(1))

    await button.click()
    await expect(page.locator('.q-item', { hasText: 'Three new' })).toBeInViewport({ ratio: 1 })
    await expect.poll(() => stillNew(page, id), { timeout: 5000 }).toBe(0)
    await expect(button).toHaveCount(0)
  })
})

test('no button on a list whose new rows are all in view when it opens', async ({ page }) => {
  await withList(page, [{ title: 'Old' }], [{ title: 'Fresh' }], async ({ id, title }) => {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-item').first().waitFor()

    await expect(page.locator('.q-next-new')).toHaveCount(0)
    await expect.poll(() => stillNew(page, id), { timeout: 5000 }).toBe(0)
    await expect(page.locator('.q-next-new')).toHaveCount(0)
  })
})

for (const theme of ['quantum', 'exzed', 'moebius'] as const) {
  test(`${theme}: the button is drawn as Hide Done, its words kept at 800px`, async ({ page }) => {
    const old = Array.from({ length: 60 }, (_, i) => ({ title: `Old ${i + 1}` }))
    await page.addInitScript((value) => localStorage.setItem('theme', value), theme)
    await withList(page, old, [{ title: 'Late' }], async ({ title }) => {
      for (const width of [1440, 800]) {
        await page.setViewportSize({ width, height: 700 })
        await page.goto('/')
        await page.locator('.q-home-row', { hasText: title }).click()
        const button = page.locator('.q-next-new')
        await expect(button).toBeVisible()
        await page.mouse.move(0, 0)
        const look = (selector: string) =>
          page.locator(selector).evaluate((el) => {
            const at = getComputedStyle(el)

            return [at.height, at.color, at.backgroundColor, at.borderTopColor, at.borderTopWidth, at.font]
          })

        expect(await look('.q-next-new'), `${width}px`).toEqual(await look('.q-hide-done:not(.q-next-new)'))
        expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `${width}px: the words fit`).toBe(true)
        const box = (await button.boundingBox())!
        expect(box.x + box.width, `${width}px: inside the window`).toBeLessThanOrEqual(width)
      }
    })
  })
}


// X-062, in every theme: a toolbar that wraps for "8 New" is a line shorter when the button goes, and the rows stay where they are on the screen.
for (const theme of ['quantum', 'exzed', 'moebius'] as const) {
  test(`${theme}: the rows do not move when the button goes and the wrapped toolbar is one line shorter`, async ({ page }) => {
    const old = ['One', 'Two', 'Three'].flatMap((group) => Array.from({ length: 30 }, (_, i) => ({ title: `${group} ${i + 1}`, group })))
    await page.addInitScript((value) => localStorage.setItem('theme', value), theme)
    await withList(page, old, [{ title: 'Two new', group: 'Two' }], async ({ id, title }) => {
      // The width at which this theme's toolbar is two lines with the button and one without.
      await page.setViewportSize({ width: theme === 'exzed' ? 700 : 800, height: 700 })
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: title }).click()
      const button = page.locator('.q-next-new')
      const bar = page.locator('.q-filterbar')
      await expect(button).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      const tall = (await bar.boundingBox())!.height

      await button.click()
      const row = page.locator('.q-item', { hasText: 'Two new' })
      await expect(row).toBeInViewport({ ratio: 1 })
      const at = (await row.boundingBox())!.y

      await expect.poll(() => stillNew(page, id), { timeout: 5000 }).toBe(0)
      await expect(button).toHaveCount(0)
      expect((await bar.boundingBox())!.height, 'the toolbar did lose a line').toBeLessThan(tall - 20)
      expect((await row.boundingBox())!.y, 'the row is where it was').toBeCloseTo(at, 0)
    })
  })
}

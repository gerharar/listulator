import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * The start-up check can finish while the reader is in a list (H-062, 72.4k): the new items go in, and the row at the top of
 * the view, the open window and what is typed in it stay as they were. Only the source's answer is stubbed, and held back
 * until the reader is where the test wants them; the list and the add are real, removed in a `finally`.
 */
const NEW = ['Arrived one', 'Arrived two', 'Arrived three', 'Arrived four', 'Arrived five']

async function withOpenList(page: Page, perGroup: number, run: (add: () => Promise<void>) => Promise<void>) {
  const title = `e2e add while open ${Date.now()}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'movie' } })).json()
  const items = ['First', 'Second', 'Third'].flatMap((group) => Array.from({ length: perGroup }, (_, i) => ({ title: `${group} ${i + 1}`, group })))
  await page.request.post(`/api/lists/${list.id}/items/import`, { data: { items } })

  try {
    let release!: () => void
    const held = new Promise<void>((resolve) => (release = resolve))
    // Only this list is shown to Home, with a source to check.
    await page.route('**/api/lists', async (route) => {
      if (route.request().method() !== 'GET') return route.continue()
      const all = (await (await route.fetch()).json()) as { id: string }[]

      return route.fulfill({ json: all.filter((entry) => entry.id === list.id).map((entry) => ({ ...entry, externalRef: 'e2e:open', status: 'ongoing' })) })
    })
    await page.route(`**/api/lists/${list.id}/refresh`, async (route) => {
      await held

      return route.fulfill({ json: { newItems: NEW.map((name) => ({ title: name, group: 'First' })), upstreamCount: items.length + NEW.length, existingCount: items.length, dismissedCount: 0 } })
    })
    await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
    // The suite starts with the check at start switched off (playwright.config.ts): here it is the point.
    await page.addInitScript(() => {
      localStorage.setItem('updates:auto', 'true')
      localStorage.setItem('reducedMotion', 'true')
    })
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-item').first().waitFor()

    await run(async () => {
      release()
      await expect(page.locator('.q-toast')).toContainText(q.home.updateApplied(NEW.length, title))
      await expect.poll(async () => (await (await page.request.get(`/api/lists/${list.id}`)).json()).items.length).toBe(items.length + NEW.length)
    })
  } finally {
    await page.request.delete(`/api/lists/${list.id}`)
  }
}

/** Puts a row's top at a set place in the view and says where it is. */
async function scrollTo(page: Page, name: string) {
  const row = page.locator('.q-item').filter({ has: page.getByText(name, { exact: true }) })
  await page.locator('.q-list-body').evaluate((body) => (body.scrollTop = body.scrollHeight / 3))
  await expect
    .poll(async () => {
      await page.locator('.q-list-body').evaluate((body) => {
        if (body.querySelector('.q-item') === null) body.scrollTop += 1
      })

      return row.count()
    })
    .toBe(1)
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }))

  return row
}

/** Where the row is inside the scroller. (The "were added" band above it goes with 72.4l, and then this is the screen.) */
const top = (row: ReturnType<Page['locator']>) =>
  row.evaluate((el) => Math.round(el.getBoundingClientRect().top - el.closest('.q-list-body')!.getBoundingClientRect().top))

for (const [size, perGroup] of [['a short list', 20], ['a long list, drawn as a window', 90]] as const) {
  test(`items arriving above the view leave the row the reader is at where it was, in ${size}`, async ({ page }) => {
    await withOpenList(page, perGroup, async (add) => {
      const row = await scrollTo(page, 'Second 5')
      const before = await top(row)

      await add()

      // The add is above: the First group grew.
      await expect.poll(async () => Math.abs((await top(row)) - before)).toBeLessThanOrEqual(1)
    })
  })
}

test('items arriving while a row’s Edit window is open leave the window, what is typed and the cursor alone', async ({ page }) => {
  await withOpenList(page, 20, async (add) => {
    await scrollTo(page, 'Second 5')
    await page.getByRole('button', { name: q.list.itemActions.edit('Second 5') }).click()
    const field = page.locator('.q-pop input').first()
    await field.fill('Half typed')
    await expect(field).toBeFocused()

    await add()

    await expect(field).toHaveValue('Half typed')
    await expect(field).toBeFocused()
  })
})

import { expect, test } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * The update flow end to end (tasks 10.25, 10.22c, H-062): opening checks nothing here; Home's ⟳ looks at every list with
 * a source and adds what is new, saying so; the list shows NEW rows; and the list's own check adds the next one. The
 * source's answers are stubbed in the browser (no network to a real source); the import and the seen markers are real writes
 * against the dev server, removed in a `finally`.
 */
test('a check from Home adds what is new; the list’s own check adds the next', async ({ page }) => {
  const title = `e2e list-updates ${Date.now()}`
  const created = await page.request.post('/api/lists', {
    data: { title, mediaType: 'tv', source: 'api', externalRef: 'e2e:fake' },
  })
  expect(created.ok()).toBe(true)
  const list = await created.json()
  await page.request.post(`/api/lists/${list.id}/items/import`, {
    data: { source: 'import', items: [{ title: 'Alpha', timeToConsumeMinutes: 30 }] },
  })

  try {
    let answer = [
      { title: 'Beta', timeToConsumeMinutes: 30 },
      { title: 'Gamma', timeToConsumeMinutes: 30 },
    ]
    await page.route(`**/api/lists/${list.id}/refresh`, (route) =>
      route.fulfill({
        json: { newItems: answer, upstreamCount: 3, existingCount: 1, dismissedCount: 0 },
      }),
    )
    // Other lists in the dev database with a source are not this test's business.
    await page.route(/\/api\/lists\/(?!.*e2e)[^/]+\/refresh$/, (route, request) =>
      request.url().includes(list.id)
        ? route.fallback()
        : route.fulfill({ json: { newItems: [], upstreamCount: 0, existingCount: 0, dismissedCount: 0 } }),
    )

    await page.goto('/')
    const row = page.locator('.q-home-row', { hasText: title })
    await expect(row).toBeVisible()
    await expect(row).not.toContainText(q.marks.newCount(2))

    await page.locator('.q-home-actions').getByRole('button', { name: q.home.checkForUpdates }).click()
    await expect(page.locator('.q-toast')).toContainText(q.home.updateApplied(2, title))
    await expect(row).toContainText(q.marks.newCount(2))
    await expect(page.locator('.q-banner', { hasText: title })).toHaveCount(0)
    const saved = await (await page.request.get(`/api/lists/${list.id}`)).json()
    expect(saved.stats.newItems).toBe(2)

    // In the list: NEW rows, seen after a second on screen; the labels stay until the list is closed (H-062).
    await row.click()
    const actions = page.locator('.q-list-actions')
    await expect(page.locator('.q-item').filter({ hasText: 'Beta' }).getByText(q.marks.newItem)).toBeVisible()
    await expect(page.locator('.q-item').filter({ hasText: 'Alpha' }).getByText(q.marks.newItem)).toBeHidden()
    await expect(page.locator('.q-banner')).toHaveCount(0)
    await expect.poll(async () => (await (await page.request.get(`/api/lists/${list.id}`)).json()).stats.newItems).toBe(0)
    await expect(page.getByText(q.marks.newItem, { exact: true })).toHaveCount(2)

    // The list's own check adds at once.
    answer = [{ title: 'Delta', timeToConsumeMinutes: 30 }]
    await actions.getByRole('button', { name: q.home.checkForUpdates }).click()
    await expect(page.locator('.q-toast')).toContainText(q.list.updates.appliedToast(1))
    await expect(page.locator('.q-item').filter({ hasText: 'Delta' }).getByText(q.marks.newItem)).toBeVisible()
    expect((await (await page.request.get(`/api/lists/${list.id}`)).json()).items).toHaveLength(4)

    // ✕ closes the layer.
    await actions.getByRole('button', { name: 'Close' }).click()
    await expect(page.getByRole('heading', { name: q.home.title })).toBeVisible()
  } finally {
    await page.request.delete(`/api/lists/${list.id}`)
  }
})

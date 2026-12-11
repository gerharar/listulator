import { expect, test, type Page } from '@playwright/test'

/**
 * The check at start (58.6, the owner's request of 2026-12-10), in the browser, in both engines and both themes. The source's answers are stubbed (no network to a real
 * source, no write to the database): a list with a new item upstream gets its band on its own, with no press of ⟳; a source that errors says nothing; nothing is applied.
 */
const summary = (id: string, title: string, externalRef: string | null, status: string | null = 'ongoing') => ({
  id,
  title,
  description: null,
  mediaType: 'tv',
  source: 'api',
  externalRef,
  status,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  stats: { totalItems: 3, consumedItems: 1, newItems: 0, completionPercent: 33, timeRemainingMinutes: 90, lastConsumedAt: null },
})

const LISTS = [summary('A', 'Alpha show', 'e2e:a'), summary('B', 'Bravo show', 'e2e:b'), summary('C', 'Charlie show', 'e2e:c', 'complete'), summary('D', 'Delta by hand', null)]

async function open(page: Page, theme: 'quantum' | 'exzed', answers: { a: 'new' | 'error' | 'offline'; b: 'new' | 'error' | 'offline' }) {
  const asked: string[] = []
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  await page.route('**/api/lists', (route) => route.fulfill({ json: LISTS }))
  for (const [id, answer] of [['A', answers.a], ['B', answers.b], ['C', 'new'], ['D', 'new']] as const) {
    await page.route(`**/api/lists/${id}/refresh`, (route) => {
      asked.push(id)
      if (answer === 'offline') return route.abort('internetdisconnected')
      if (answer === 'error') return route.fulfill({ status: 502, json: { error: { message: 'Source is down' } } })

      return route.fulfill({ json: { newItems: [{ title: 'Brand new', externalRef: `e2e:${id}:1` }], upstreamCount: 4, existingCount: 3, dismissedCount: 0 } })
    })
  }
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
    } catch {
      return
    }
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', ...(theme === 'exzed' ? { theme: 'exzed', exzedSkin: 'exzed-1d' } : {}) }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()

  return asked
}

for (const theme of ['quantum', 'exzed'] as const) {
  test.describe(`${theme}: the check at start`, () => {
    test('a list with a new item upstream gets its band with no press, and nothing is asked of a Complete list or one with no source', async ({ page }) => {
      const asked = await open(page, theme, { a: 'new', b: 'new' })

      await expect(page.locator('.q-banner', { hasText: 'Alpha show' })).toBeVisible()
      await expect(page.locator('.q-banner', { hasText: 'Bravo show' })).toBeVisible()
      expect(asked.sort()).toEqual(['A', 'B'])
      // Nothing was applied: the list still shows its own count.
      await expect(page.locator('.q-home-row', { hasText: 'Alpha show' })).toBeVisible()
    })

    test('says nothing when a source errors: no toast, and the other list still gets its band', async ({ page }) => {
      await open(page, theme, { a: 'error', b: 'new' })

      await expect(page.locator('.q-banner', { hasText: 'Bravo show' })).toBeVisible()
      await page.waitForTimeout(600)
      await expect(page.locator('.q-toast')).toHaveCount(0)
      await expect(page.locator('.q-banner', { hasText: 'Alpha show' })).toHaveCount(0)
    })

    test('a second start within the day asks nothing again (at most once a day, 58.7)', async ({ page }) => {
      const asked = await open(page, theme, { a: 'new', b: 'new' })
      await expect(page.locator('.q-banner', { hasText: 'Alpha show' })).toBeVisible()
      expect(asked).toHaveLength(2)

      await page.reload()
      await page.locator('.q-home-row').first().waitFor()
      await page.waitForTimeout(600)

      expect(asked).toHaveLength(2)
    })

    test('a start where every source was out of reach leaves the day open: the next start asks again', async ({ page }) => {
      const asked = await open(page, theme, { a: 'offline', b: 'offline' })
      await expect.poll(() => asked.length).toBe(2)
      await page.waitForTimeout(300)

      await page.reload()

      await expect.poll(() => asked.length).toBe(4)
    })

    test('says nothing when every source is out of reach: no band, no toast', async ({ page }) => {
      const asked = await open(page, theme, { a: 'offline', b: 'offline' })

      await expect.poll(() => asked.length).toBe(2)
      await page.waitForTimeout(600)
      await expect(page.locator('.q-toast')).toHaveCount(0)
      await expect(page.locator('.q-banner')).toHaveCount(0)
    })
  })
}

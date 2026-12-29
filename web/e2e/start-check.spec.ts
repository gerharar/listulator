import { expect, test, type Page } from '@playwright/test'

/**
 * The check at start (58.6, the owner's request of 2026-12-10), in the browser, in both engines and both themes. The source's answers are stubbed (no network to a real
 * source, no write to the database): a list with a new item upstream gets it added on its own, with no press of ⟳, and a toast says so (H-062); a source that errors says nothing.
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

async function open(page: Page, theme: 'quantum' | 'exzed', answers: { a: 'new' | 'error' | 'offline'; b: 'new' | 'error' | 'offline' }, auto: 'true' | 'false' = 'true') {
  const asked: string[] = []
  const added: string[] = []
  await page.route('**/api/lists/*/items/import', (route) => {
    added.push(new URL(route.request().url()).pathname.split('/')[3]!)

    // As the real one does when the list lacks all of it: what was sent is what arrived.
    return route.fulfill({ status: 201, json: route.request().postDataJSON().items })
  })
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
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', 'updates:auto': auto, ...(theme === 'exzed' ? { theme: 'exzed', exzedSkin: 'exzed-1d' } : {}) }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()

  return Object.assign(asked, { added })
}

for (const theme of ['quantum', 'exzed'] as const) {
  test.describe(`${theme}: the check at start`, () => {
    test('new items upstream are added with no press and a toast says so; nothing is asked of a Complete list or one with no source', async ({ page }) => {
      const asked = await open(page, theme, { a: 'new', b: 'new' })

      await expect(page.locator('.q-toast')).toContainText('Added 2 new items to 2 lists')
      expect([...asked].sort()).toEqual(['A', 'B'])
      expect([...asked.added].sort()).toEqual(['A', 'B'])
      await expect(page.locator('.q-banner')).toHaveCount(0)
    })

    test('says nothing of a source that errors: the other list is still added to and named', async ({ page }) => {
      const asked = await open(page, theme, { a: 'error', b: 'new' })

      await expect(page.locator('.q-toast')).toContainText('Added 1 new item to “Bravo show”')
      expect(asked.added).toEqual(['B'])
    })

    test('with the switch off in Settings, a start asks nothing at all, and says nothing', async ({ page }) => {
      const asked = await open(page, theme, { a: 'new', b: 'new' }, 'false')
      await page.waitForTimeout(800)

      expect([...asked]).toEqual([])
      await expect(page.locator('.q-banner')).toHaveCount(0)
      await expect(page.locator('.q-toast')).toHaveCount(0)
    })

    test('Settings → Updates has the box, ticked by default, and unticking it is kept for the next start', async ({ page }) => {
      await open(page, theme, { a: 'new', b: 'new' }, 'true')
      await page.getByRole('button', { name: 'Settings' }).click()
      const box = page.getByRole('checkbox', { name: 'Add new items to my lists at start' })
      await expect(box).toBeChecked()
      const geometry = await box.evaluate((input) => {
        const line = input.closest('.q-settings-line')!.getBoundingClientRect()
        const help = input.closest('.q-settings-line')!.querySelector('button')!.getBoundingClientRect()
        const label = input.closest('label')!.getBoundingClientRect()

        return { help: help.left >= label.right - 1, sameRow: Math.abs(help.top + help.height / 2 - (line.top + line.height / 2)) < 4 }
      })
      expect(geometry).toEqual({ help: true, sameRow: true })

      await box.uncheck()
      await expect.poll(() => page.evaluate(() => localStorage.getItem('updates:auto'))).toBe('false')
      await box.check()
      await expect.poll(() => page.evaluate(() => localStorage.getItem('updates:auto'))).toBe('true')
    })

    test('a second start within the day asks nothing again (at most once a day, 58.7)', async ({ page }) => {
      const asked = await open(page, theme, { a: 'new', b: 'new' })
      await expect(page.locator('.q-toast')).toBeVisible()
      // Both lists are asked, one after the other (BL-210).
      await expect.poll(() => asked.length).toBe(2)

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

    test('says nothing when every source is out of reach', async ({ page }) => {
      const asked = await open(page, theme, { a: 'offline', b: 'offline' })

      await expect.poll(() => asked.length).toBe(2)
      await page.waitForTimeout(600)
      await expect(page.locator('.q-toast')).toHaveCount(0)
      await expect(page.locator('.q-banner')).toHaveCount(0)
    })
  })
}

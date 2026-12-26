import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * H-054 (BL-257, task 67.1), in both engines: the right button held on the background hides everything in front of it, the header included, and
 * letting go brings it back. A press on the header or a window does nothing; reduced motion has no fade. Reads only: nothing is written.
 */
const opacity = (page: Page, selector: string) => page.evaluate((target) => getComputedStyle(document.querySelector(target)!).opacity, selector)
const duration = (page: Page) => page.evaluate(() => getComputedStyle(document.querySelector('.q-front')!).transitionDuration)

/** The gap beside the layer, which is background. */
const BESIDE = { x: 6, y: 400 }

async function open(page: Page, preferences: Record<string, string> = {}) {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries(preferences))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Lists' })).toBeVisible({ timeout: 15_000 })
}

async function hold(page: Page, at: { x: number; y: number }) {
  await page.mouse.move(at.x, at.y)
  await page.mouse.down({ button: 'right' })
}

test('holding the right button on the background hides the app, and letting go brings it back', async ({ page }) => {
  await open(page, { reducedMotion: 'false' })
  expect(await duration(page)).toBe('0.14s')

  await hold(page, BESIDE)
  await expect.poll(() => opacity(page, '.q-front')).toBe('0')
  await page.mouse.up({ button: 'right' })
  await expect.poll(() => opacity(page, '.q-front')).toBe('1')
})

test('a release outside the window brings the app back', async ({ page }) => {
  await open(page)
  await hold(page, BESIDE)
  await expect.poll(() => opacity(page, '.q-front')).toBe('0')
  await page.mouse.move(-50, -50)
  await page.mouse.up({ button: 'right' })
  await expect.poll(() => opacity(page, '.q-front')).toBe('1')
})

test('a right press on the header or on a window hides nothing', async ({ page }) => {
  await open(page, { reducedMotion: 'true' })
  for (const target of [page.getByRole('button', { name: q.appHeader.settings, exact: true }), page.getByRole('heading', { name: 'My Lists' })]) {
    await target.hover()
    await page.mouse.down({ button: 'right' })
    expect(await opacity(page, '.q-front')).toBe('1')
    await page.mouse.up({ button: 'right' })
  }
})

test('reduced motion hides at once, with no fade', async ({ page }) => {
  await open(page, { reducedMotion: 'true' })
  expect(await duration(page)).toBe('0s')
  await hold(page, BESIDE)
  expect(await opacity(page, '.q-front')).toBe('0')
  await page.mouse.up({ button: 'right' })
  expect(await opacity(page, '.q-front')).toBe('1')
})

test('eX-Zed’s strip under the header hides with the header', async ({ page }) => {
  await open(page, { theme: 'exzed', reducedMotion: 'true' })
  const strip = ".q-backdrop > [data-slot='header']"
  await hold(page, BESIDE)
  expect(await opacity(page, '.q-front')).toBe('0')
  expect(await opacity(page, strip)).toBe('0')
  await page.mouse.up({ button: 'right' })
  expect(await opacity(page, strip)).toBe('1')
})

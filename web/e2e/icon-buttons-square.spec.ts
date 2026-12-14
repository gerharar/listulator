import { expect, test, type Locator, type Page } from '@playwright/test'
import { en } from '../src/locale/en.js'
import { q, useHomeFixture } from './fixtures.js'

/**
 * H-047 (Phase 63, task 63.1): an icon button is square: 36 × 36, as tall as `--control-h-icon` is wide (the skin button, which carries a swatch and a
 * triangle, stays 52 × 36; the sheet's ✕ was already 36 × 36). Measured in a real browser in Quantum, which is what the entry changes; eX-Zed's squares
 * are 40 × 40 and their own rules out-rank the base (its identity compare shows nothing moved).
 */
const box = (locator: Locator) => locator.evaluate((element) => {
  const { width, height } = element.getBoundingClientRect()

  return { width: Math.round(width * 100) / 100, height: Math.round(height * 100) / 100 }
})

async function home(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await useHomeFixture(page)
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Lists' })).toBeVisible({ timeout: 15_000 })
  await page.waitForFunction(() => document.getAnimations().length === 0)
}

test('the app header’s Settings and About are 36 × 36, and the skin button stays 52 × 36', async ({ page }) => {
  await home(page)

  for (const name of [q.appHeader.settings, q.appHeader.about]) {
    expect(await box(page.getByRole('button', { name, exact: true })), name).toEqual({ width: 36, height: 36 })
  }
  expect(await box(page.locator('.q-skin-btn'))).toEqual({ width: 52, height: 36 })
})

test('the ✕ of Settings, About and New List is 36 × 36', async ({ page }) => {
  await home(page)

  await page.getByRole('button', { name: q.appHeader.settings, exact: true }).click()
  await expect(page.locator('.q-layer:not(.covered) h1')).toBeVisible()
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect(await box(page.getByRole('button', { name: 'Close', exact: true })), 'Settings').toEqual({ width: 36, height: 36 })
  await page.getByRole('button', { name: 'Close', exact: true }).click()

  await page.getByRole('button', { name: q.appHeader.about, exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'About' })).toBeVisible()
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect(await box(page.getByRole('button', { name: 'Close', exact: true })), 'About').toEqual({ width: 36, height: 36 })
  await page.getByRole('button', { name: 'Close', exact: true }).click()

  await page.getByRole('button', { name: 'New List' }).click()
  await expect(page.getByRole('heading', { name: en.quantum.categoryPicker.title })).toBeVisible()
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect(await box(page.getByRole('button', { name: en.quantum.categoryPicker.closeLabel })), 'New List').toEqual({ width: 36, height: 36 })
})

test('a helper sheet’s ✕ stays 36 × 36', async ({ page }) => {
  await home(page)

  await page.getByRole('button', { name: 'Finalizer' }).click()
  await expect(page.locator('.q-sheet')).toBeVisible()
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect(await box(page.locator('.q-sheet .q-icon-btn'))).toEqual({ width: 36, height: 36 })
})

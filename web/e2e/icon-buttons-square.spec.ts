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

/**
 * 63.2 (H-042's unbuilt item): the list header's buttons are 36 × 36 (`--control-h-list` was 34). The ⋮ and the ✕ are always there; the refresh (a list built
 * from a source) is the same `.q-icon-btn.list`. A real list on the dev server, removed in a `finally`.
 */
test('the list header’s ⋮ and ✕ are 36 × 36', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const title = `e2e icon-buttons ${Date.now()}`
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: ${title}\ncategory: movie\nitems:\n  - { title: "One", minutes: 30 }\n  - { title: "Two", minutes: 30 }\n` } })
  expect(made.status()).toBe(201)
  const id = (await made.json()).id as string

  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-item').first().waitFor()
    await page.waitForFunction(() => document.getAnimations().length === 0)

    const actions = page.locator('.q-list-actions')
    expect(await box(actions.getByRole('button', { name: 'List Actions', exact: true })), '⋮').toEqual({ width: 36, height: 36 })
    expect(await box(actions.getByRole('button', { name: 'Close', exact: true })), '✕').toEqual({ width: 36, height: 36 })
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

/**
 * 63.3 (H-047, the correction of 2026-12-13): an icon button in a group with a 40px control is 40 × 40 (`lg`), so the two share their top and bottom: Home's refresh
 * beside New List, and Preview's ✕ beside Add This List. The layer heads' lone ✕ stay 36.
 */
test('Home’s refresh is 40 × 40 and shares its top and bottom with New List', async ({ page }) => {
  await home(page)

  const refresh = page.getByRole('button', { name: q.home.checkForUpdates })
  const create = page.getByRole('button', { name: 'New List' })
  const [a, b] = await Promise.all([refresh.evaluate((e) => e.getBoundingClientRect().toJSON()), create.evaluate((e) => e.getBoundingClientRect().toJSON())])

  expect({ width: a.width, height: a.height }).toEqual({ width: 40, height: 40 })
  expect(a.top, 'top').toBeCloseTo(b.top, 1)
  expect(a.bottom, 'bottom').toBeCloseTo(b.bottom, 1)
})

test('Preview’s ✕ is 40 × 40 and shares its top and bottom with Add This List', async ({ page }) => {
  const items = Array.from({ length: 4 }, (_, index) => ({ title: `Entry ${index + 1}`, timeToConsumeMinutes: 30, year: 2000 }))
  const entries = ['movie', 'tv', 'game'].map((category) => ({ externalRef: `canonical:lists/${category}/nl.yaml`, title: `NL ${category}`, category, itemCount: 4 }))

  await page.setViewportSize({ width: 1440, height: 900 })
  await useHomeFixture(page)
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries, reachable: true } }))
  await page.route('**/api/media-types/*/expansion**', (route) => route.fulfill({ json: { itemCount: 4, status: 'complete', items } }))
  await page.goto('/')
  await page.getByRole('button', { name: 'New List' }).click()
  await page.locator('.q-vault-card').first().click()
  await expect(page.locator('.q-preview-row')).toHaveCount(4)
  await page.waitForFunction(() => document.getAnimations().length === 0)

  const close = page.locator('.q-preview-actions').getByRole('button', { name: en.quantum.preview.closeLabel })
  const add = page.locator('.q-preview-actions .q-btn.primary')
  const [a, b] = await Promise.all([close.evaluate((e) => e.getBoundingClientRect().toJSON()), add.evaluate((e) => e.getBoundingClientRect().toJSON())])

  expect({ width: a.width, height: a.height }).toEqual({ width: 40, height: 40 })
  expect(a.top, 'top').toBeCloseTo(b.top, 1)
  expect(a.bottom, 'bottom').toBeCloseTo(b.bottom, 1)
})

test('a helper sheet’s ✕ stays 36 × 36', async ({ page }) => {
  await home(page)

  await page.getByRole('button', { name: 'Finalizer' }).click()
  await expect(page.locator('.q-sheet')).toBeVisible()
  await page.waitForFunction(() => document.getAnimations().length === 0)
  expect(await box(page.locator('.q-sheet .q-icon-btn'))).toEqual({ width: 36, height: 36 })
})

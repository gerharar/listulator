import { expect, test, type Page } from '@playwright/test'
import { q, useHomeFixture } from './fixtures.js'

/**
 * H-043 (Phase 61, task 61.4): the gutter is 28 and a layer's width follows the screen, in Quantum. The left edge of every layer's head, toolbar, banner and first column, and of a sheet's head, is 28px from
 * the window's inner edge (the layer's, inside its 2px border); a layer is `clamp(1080, screen - 360, 1280)` wide, 1080 at a 1440 screen and 1280 at 1920, a list and a Preview as wide as the rest; a List Vault
 * row is 46 tall. Each edge is the element's own (its first column), read from the rendered page, in a real browser. eX-Zed keeps its own gutters and width (identity compare, not this spec).
 */
const GUTTER = 28

/** Left of the first element matching `selector`, from the inner edge of the front layer (or of the sheet). */
async function edge(page: Page, selector: string): Promise<number> {
  await page.waitForFunction(() => document.getAnimations().length === 0)

  return page.evaluate((target) => {
    const frames = [...document.querySelectorAll<HTMLElement>('.q-layer:not(.covered), .q-sheet')]
    const frame = frames[frames.length - 1]!
    const element = frame.querySelector<HTMLElement>(target)
    if (!element) throw new Error(`nothing matches ${target}`)
    const scale = frame.offsetWidth > 0 ? frame.getBoundingClientRect().width / frame.offsetWidth : 1

    return Math.round(((element.getBoundingClientRect().left - frame.getBoundingClientRect().left) / scale - frame.clientLeft) * 100) / 100
  }, selector)
}

const widthOfFront = (page: Page) =>
  page.evaluate(() => {
    const layers = [...document.querySelectorAll<HTMLElement>('.q-layer:not(.covered)')]

    return Math.round(layers[layers.length - 1]!.getBoundingClientRect().width * 100) / 100
  })

async function openHome(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 })
  await useHomeFixture(page)
  const entry = (kind: string, n: number) => ({ externalRef: `canonical:lists/${kind}/${n}.yaml`, title: `${kind} list ${n}`, category: kind, itemCount: 4, totalMinutes: 600 + n * 60, status: 'ongoing', tracked: false })
  const library = [entry('movie', 0), entry('movie', 1), entry('game', 0)]
  const items = Array.from({ length: 4 }, (_, index) => ({ title: `Entry ${index + 1}`, timeToConsumeMinutes: 30, year: 2000 }))
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [library[0]], reachable: true } }))
  await page.route('**/api/library', (route) => route.fulfill({ json: { entries: library, reachable: true } }))
  await page.route('**/api/media-types/*/expansion**', (route) => route.fulfill({ json: { itemCount: 4, status: 'complete', items } }))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Lists' })).toBeVisible({ timeout: 15_000 })
  // Home's loading view has that heading too, and no rows: what `edge` reads must be drawn first, as it does not wait (BL-249).
  await page.locator('.q-help-row').waitFor()
}

test('a layer is clamp(1080, screen - 360, 1280) wide, whatever the layer is: Home, Settings and a list', async ({ page }) => {
  const title = `e2e gutter width ${Date.now()}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'game' } })).json()
  expect((await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: [{ title: 'One', timeToConsumeMinutes: 30 }] } })).ok()).toBe(true)

  try {
    for (const [screen, wanted] of [[1440, 1080], [1600, 1240], [1920, 1280], [2560, 1280]] as const) {
      await page.setViewportSize({ width: screen, height: 900 })
      await page.goto('/')
      await expect(page.getByRole('heading', { name: 'My Lists' })).toBeVisible({ timeout: 15_000 })
      expect(await widthOfFront(page), `Home at ${screen}`).toBe(wanted)

      await page.getByRole('button', { name: q.appHeader.settings, exact: true }).click()
      await page.locator('.q-settings-body').waitFor()
      await page.waitForFunction(() => document.getAnimations().length === 0)
      expect(await widthOfFront(page), `Settings at ${screen}`).toBe(wanted)

      await page.goto('/')
      await page.locator('.q-home-row', { hasText: title }).click()
      await page.locator('.q-item').first().waitFor()
      await page.waitForFunction(() => document.getAnimations().length === 0)
      // A list stands on a whole pixel on each side: 1px less at an odd window width, which these are not.
      expect(await widthOfFront(page), `the list at ${screen}`).toBe(wanted)
    }
  } finally {
    await page.request.delete(`/api/lists/${list.id}`)
  }
})

test('the head, body, filter bar and first column start 28 from the edge: Home, a sheet, Settings, About', async ({ page }) => {
  await openHome(page, 1440)
  expect(await edge(page, '.q-home-head > :not(.q-plate)'), 'Home head').toBe(GUTTER)
  expect(await edge(page, '.q-help-row > *'), 'Home help row').toBe(GUTTER)
  expect(await edge(page, '.q-home-body .q-kicker-bar'), 'Home list').toBe(GUTTER)

  await page.getByRole('button', { name: 'Finalizer' }).click()
  await page.locator('.q-sheet').waitFor()
  expect(await edge(page, '.q-sheet-head > :not(.q-plate)'), 'a sheet’s head').toBe(GUTTER)
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: q.appHeader.settings, exact: true }).click()
  await page.locator('.q-settings-body').waitFor()
  expect(await edge(page, '.q-settings-head > :not(.q-plate)'), 'Settings head').toBe(GUTTER)
  expect(await edge(page, '.q-settings-body > *'), 'Settings body').toBe(GUTTER)

  await page.goto('/')
  await page.getByRole('button', { name: 'About', exact: true }).click()
  await page.locator('.q-about-body').waitFor()
  expect(await edge(page, '.q-about-head > :not(.q-plate)'), 'About head').toBe(GUTTER)
  expect(await edge(page, '.q-about-body > *'), 'About body').toBe(GUTTER)
})

test('the picker, Create, the List Vault and the Preview start 28 from the edge, and a Vault row is 46', async ({ page }) => {
  await openHome(page, 1440)
  await page.getByRole('button', { name: q.home.newList }).click()
  await page.locator('.q-tile').first().waitFor()
  expect(await edge(page, '.q-picker-head > :not(.q-plate)'), 'picker head').toBe(GUTTER)
  expect(await edge(page, '.q-picker-body > *'), 'picker body').toBe(GUTTER)

  await page.locator('.q-tile').first().click()
  await page.getByRole('tab', { name: q.createList.handTab }).waitFor()
  expect(await edge(page, '.q-create-head > :not(.q-plate)'), 'Create head').toBe(GUTTER)
  expect(await edge(page, '.q-create-body > *'), 'Create body').toBe(GUTTER)

  await page.goto('/')
  await page.getByRole('button', { name: q.home.newList }).click()
  await page.getByRole('button', { name: q.vaultShelf.browse }).click()
  await page.locator('.q-vb-cat', { hasText: 'Movies' }).click()
  await page.locator('.q-vb-row').first().waitFor()
  expect(await edge(page, '.q-vb-head > :not(.q-plate)'), 'Vault head').toBe(GUTTER)
  expect(await edge(page, '.q-vb-cat .q-vb-name'), 'Vault categories').toBe(GUTTER)
  expect(await edge(page, '.q-vb-foot > *'), 'Vault foot').toBe(GUTTER)
  const rows = await page.locator('.q-vb-row').evaluateAll((all) => all.map((row) => row.getBoundingClientRect().height))
  expect(rows.length).toBeGreaterThan(0)
  for (const height of rows) expect(height, 'a Vault row').toBeCloseTo(46, 1)

  await page.locator('.q-vb-row', { hasText: 'movie list 0' }).click()
  await page.locator('.q-preview-row').first().waitFor()
  expect(await edge(page, '.q-preview-head > :not(.q-plate)'), 'Preview head').toBe(GUTTER)
  expect(await edge(page, '.q-preview-row .tt, .q-preview-row .title'), 'Preview first column').toBe(GUTTER)
  expect(await widthOfFront(page), 'the Preview is as wide as every layer').toBe(1080)
})

test('a list: the head, the filter bar and the first column (the handle) start 28 from the edge', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const title = `e2e gutter list ${Date.now()}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'game' } })).json()
  const items = ['One', 'Two', 'Three'].map((name) => ({ title: name, timeToConsumeMinutes: 30, group: 'Part 1' }))
  expect((await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })).ok()).toBe(true)

  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-item').first().waitFor()
    expect(await edge(page, '.q-list-head > :not(.q-plate)'), 'list head').toBe(GUTTER)
    expect(await edge(page, '.q-filterbar > *'), 'filter bar').toBe(GUTTER)
    expect(await edge(page, '.q-list-body .q-group .q-handle'), 'a group head’s handle').toBe(GUTTER)
    expect(await edge(page, '.q-list-body .q-item .q-handle'), 'an item’s handle').toBe(GUTTER + 26)
  } finally {
    await page.request.delete(`/api/lists/${list.id}`)
  }
})

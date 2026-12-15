import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { q, useHomeFixture } from './fixtures.js'

/**
 * H-042 (Phase 61, task 61.1): Quantum has three control heights, not eight: `control-h` 40 (buttons, fields, tabs), `toolbar-h` 36 (icon buttons, the small fields, and the Add
 * button beside them) and `control-sm` 32 (chips, toggles, facets, the status picker, ghost and `.sm` buttons, a toast's or strip's button). The values are design's own
 * (`bundle.css` of the design system, 2026-12-14). Measured in a real browser, in Quantum, as layout height (the covered layers' shrink does not count), over every screen a
 * control lives on. Exempt, each for its reason: the row's and the rail's controls (their row sets the height), the tag column's chips and (?) at 20, in-line text toggles, the
 * skin button and the tiles and rows, which are not control heights. The covered layer's tab (`--tab-h` 34) is design's own value for a tab on a covered layer (bundle.css
 * `.q-layer-tab`), not a control height, and a covered layer is not measured here at all. eX-Zed draws its own heights (identity compare, not this spec).
 */
interface Tier {
  /** What it is, for the failure message. */
  name: string
  selector: string
  height: number
}

/** First match wins, so an exception goes before its kind. */
const TIERS: readonly Tier[] = [
  // 36: the small fields, and the Add button beside them ("a button beside a field takes the field's height").
  { name: 'Add button beside the .sm fields', selector: '.q-add-item .q-btn', height: 36 },
  { name: 'small field', selector: '.q-input.sm, .q-filter-input, .q-platpanel-search', height: 36 },
  // 32: small buttons, ghost, chips, toggles, facets, the status picker, the toolbar's toggles.
  { name: 'small button', selector: '.q-btn.sm, .q-btn.ghost, .q-toast .q-btn, .q-error-strip .q-btn', height: 32 },
  { name: 'chip or toggle', selector: '.q-chip', height: 32 },
  { name: 'facet or toolbar toggle', selector: '.q-facet-summary, .q-hide-done, .q-fold, .q-status-picker button', height: 32 },
  // 40: buttons, fields, tabs.
  { name: 'tab', selector: '[role="tab"]', height: 40 },
  { name: 'button', selector: '.q-btn', height: 40 },
  { name: 'field', selector: 'input.q-input, button.q-input', height: 40 },
]

/** Controls whose height is not one of the three: their row, rail or column sets it, or they are not a control height (see the header). */
const EXEMPT =
  '.q-icon-btn, .q-skin-btn, .q-layer-tab, .q-done, .q-handle, .q-rail-toggle, .q-rail-entry, .q-help, .q-plat, .q-platpanel-token, .q-platpanel-row, .q-vb-sort, .q-vb-cat, .q-vb-row, .q-about-toggle, .q-home-row, .q-tile, .q-vault-card, .q-preview-group, .q-filter-clear, .q-key button, .q-key-info, .q-ends-half, .q-chev'

/** The heights this task retires. Nothing that is a control measures one of them. */
const RETIRED = [29, 31, 33, 34, 35, 37, 42]

interface Reading {
  label: string
  height: number
  wanted: number | null
}

/** Every visible control not inside a covered layer: its layout height (the covered layers' scale taken out), and the tier it belongs to. */
async function readControls(page: Page): Promise<Reading[]> {
  await page.waitForFunction(() => document.getAnimations().length === 0)

  return page.evaluate(
    ({ tiers, exempt }) => {
      const controls = [...document.querySelectorAll<HTMLElement>('button, input, select, [role="tab"]')].filter(
        (element) => !(element as HTMLInputElement).type?.match(/^(checkbox|radio|hidden)$/) && !element.closest('.q-layer.covered'),
      )

      return controls.flatMap((element) => {
        const rect = element.getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0 || getComputedStyle(element).visibility === 'hidden') return []
        // A transform's scale shows in the rect and not in the layout box: undo it, read off the layer (1,000 px wide, so a rounded offsetWidth barely moves it; a button's own would be 0.5% off).
        const layer = element.closest<HTMLElement>('.q-layer')
        const scale = layer && layer.offsetWidth > 0 ? layer.getBoundingClientRect().width / layer.offsetWidth : 1
        const height = Math.round((rect.height / scale) * 100) / 100
        if (element.matches(exempt)) return []
        const tier = tiers.find((candidate) => element.matches(candidate.selector))
        const label = `${element.tagName.toLowerCase()}.${[...element.classList].join('.')}${element.getAttribute('role') === 'tab' ? '[tab]' : ''} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 24)}"`

        return [{ label, height, wanted: tier?.height ?? null }]
      })
    },
    { tiers: TIERS.map(({ selector, height }) => ({ selector, height })), exempt: EXEMPT },
  )
}

/** The failures: a control off its tier, and a control that is none of the tiers and measures a retired height. */
function failures(readings: readonly Reading[]): string[] {
  const seen = new Set<string>()

  return readings.flatMap(({ label, height, wanted }) => {
    const bad = wanted !== null ? (Math.abs(height - wanted) > 0.06 ? `${label}: ${height}, wanted ${wanted}` : null) : RETIRED.some((retired) => Math.abs(retired - height) < 0.5) ? `${label}: ${height}, a retired height` : null
    if (bad === null || seen.has(bad)) return []
    seen.add(bad)

    return [bad]
  })
}

async function home(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await useHomeFixture(page)
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Lists' })).toBeVisible({ timeout: 15_000 })
}

test('Home and the helper sheets: the help row is 32, New List is 40', async ({ page }) => {
  await home(page)
  expect(failures(await readControls(page))).toEqual([])

  await page.getByRole('button', { name: 'Finalizer' }).click()
  await expect(page.locator('.q-sheet')).toBeVisible()
  expect(failures(await readControls(page))).toEqual([])
})

test('Settings: the choice chips are 32', async ({ page }) => {
  await home(page)
  await page.getByRole('button', { name: q.appHeader.settings, exact: true }).click()
  await expect(page.locator('.q-layer:not(.covered) h1')).toBeVisible()
  expect(failures(await readControls(page))).toEqual([])
})

test('New List: the tabs and the fields and buttons are 40, the small fields 36', async ({ page }) => {
  await home(page)
  await page.getByRole('button', { name: q.home.newList }).click()
  await page.locator('.q-tile').first().click()
  await expect(page.getByRole('tab', { name: q.createList.handTab })).toBeVisible()
  expect(failures(await readControls(page)), 'search').toEqual([])

  await page.getByRole('tab', { name: q.createList.handTab }).click()
  await expect(page.getByLabel(q.addByHand.titleLabel, { exact: true })).toBeVisible()
  expect(failures(await readControls(page)), 'by hand').toEqual([])
})

async function makeList(request: APIRequestContext, title: string): Promise<string> {
  const list = await (await request.post('/api/lists', { data: { title, mediaType: 'game' } })).json()
  const items = Array.from({ length: 12 }, (_, n) => ({ title: `Entry ${n}`, timeToConsumeMinutes: 30, group: `Part ${n < 6 ? 1 : 2}`, tags: [n % 2 === 0 ? 'PC' : 'PS3'] }))
  const imported = await request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })
  expect(imported.ok()).toBe(true)

  return list.id as string
}

test('a list: the filter field and the Add row are 36, the toolbar’s toggles and facets 32', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const title = `e2e control-heights ${Date.now()}`
  const id = await makeList(page.request, title)

  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-item').first().waitFor()
    expect(failures(await readControls(page)), 'the list').toEqual([])
    // The split Up / Down button is two half-height buttons in one 32px box.
    expect(await page.locator('.q-ends').evaluate((element) => element.getBoundingClientRect().height), 'the Up / Down split').toBe(32)

    await page.getByRole('button', { name: 'List Actions', exact: true }).click()
    await page.locator('.q-pop').getByRole('button', { name: 'Edit List' }).click()
    await expect(page.getByRole('button', { name: 'Ongoing', exact: true })).toBeVisible()
    expect(failures(await readControls(page)), 'the edit popover').toEqual([])
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

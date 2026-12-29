import { expect, test, type Locator, type Page } from '@playwright/test'
import { en } from '../src/locale/en.js'
import { useHomeFixture } from './fixtures.js'

/** BL-263, X-059: a scrolling box cuts what is drawn outside it, so a row's keyboard ring has to be inside every box that clips it, all four sides. */
async function whole(row: Locator) {
  return row.evaluate((element) => {
    const style = getComputedStyle(element)
    const reach = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth)
    const own = element.getBoundingClientRect()
    const over = { left: 0, right: 0, top: 0, bottom: 0 }
    for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) {
      if (getComputedStyle(box).overflow === 'visible') continue
      const at = box.getBoundingClientRect()
      const left = at.left + box.clientLeft
      const top = at.top + box.clientTop
      over.left = Math.max(over.left, left - (own.left - reach))
      over.right = Math.max(over.right, own.right + reach - (left + box.clientWidth))
      over.top = Math.max(over.top, top - (own.top - reach))
      over.bottom = Math.max(over.bottom, own.bottom + reach - (top + box.clientHeight))
    }
    // A sub-pixel is layout's rounding, not a cut.
    const cut = Object.fromEntries(Object.entries(over).map(([side, by]) => [side, by < 0.5 ? 0 : by]))

    return { drawn: style.outlineStyle, over: cut }
  })
}

const WHOLE = { drawn: 'solid', over: { left: 0, right: 0, top: 0, bottom: 0 } }

async function open(page: Page, theme: string, height: number) {
  await page.setViewportSize({ width: 1184, height })
  await page.addInitScript(
    (entries) => {
      for (const [key, value] of entries) localStorage.setItem(key, value)
    },
    Object.entries({ theme, exzedSkin: 'exzed-1d', moebiusSkin: 'moebius-01', reducedMotion: 'true', language: 'en' }),
  )
}

/** Focus as the keyboard gives it: a key first, then the element. */
async function focus(page: Page, target: Locator) {
  // Let go first: a clicked element keeps the focus it has, and that one is the pointer's.
  await target.blur()
  await page.keyboard.press('a')
  await target.focus()
}

for (const theme of ['quantum', 'exzed', 'moebius'] as const) {
  test(`${theme}: the focus rings of the List Vault are whole`, async ({ page }) => {
    await open(page, theme, 460)
    await useHomeFixture(page)
    await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
    // One list in every category, so that all of them can be picked and the column scrolls at this height.
    const categories = ['movie', 'tv', 'game', 'book', 'comics', 'music', 'mega']
    await page.route('**/api/library', (route) =>
      route.fulfill({
        json: { entries: categories.map((category) => ({ externalRef: `canonical:lists/${category}/1.yaml`, title: 'A list', category, itemCount: 3, totalMinutes: 60, status: 'complete', tracked: false })), reachable: true },
      }),
    )
    await page.goto('/')
    await page.getByRole('button', { name: en.quantum.home.newList }).click()
    await page.getByRole('button', { name: en.quantum.vaultShelf.browse }).click()
    await page.locator('.q-vb-count').first().waitFor()
    await page.evaluate(() => document.fonts.ready)

    const picked = page.locator('.q-vb-cat:not(.empty)')
    // The last, the first, then one in the middle of the scrolled column.
    for (const at of [(await picked.count()) - 1, 0, 3]) {
      await picked.nth(at).click()
      await focus(page, picked.nth(at))
      expect(await whole(picked.nth(at)), `category ${at}`).toEqual(WHOLE)
    }
    if (theme === 'exzed') {
      // X-059: the ring stands 4px off the column's rule.
      const gap = await picked.nth(3).evaluate((row) => {
        const column = row.closest('.q-vb-column') as HTMLElement

        return column.getBoundingClientRect().right - parseFloat(getComputedStyle(column).borderRightWidth) - (row.getBoundingClientRect().right + 4)
      })
      expect(gap).toBeCloseTo(4, 0)
    }
    // The table at the full height: in a window this short a focused row is scrolled flush to the pane's edge.
    await page.setViewportSize({ width: 1184, height: 700 })
    const row = page.locator('.q-vb-row').first()
    await focus(page, row)
    expect(await whole(row), 'a table row').toEqual(WHOLE)
    const time = page.locator('.q-vb-headrow .q-vb-sort').last()
    await focus(page, time)
    expect(await whole(time), 'the Time heading').toEqual(WHOLE)
  })

  // X-059, item 3: eX-Zed's. Quantum's and Moebius's rail entries are cut too and wait for an answer.
  if (theme === 'exzed') test(`${theme}: the focus ring of a jump rail entry is whole`, async ({ page }) => {
    await open(page, theme, 700)
    const title = `Rail ring ${theme} ${test.info().project.name} ${Date.now()}`
    const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'movie' } })).json()
    try {
      const items = ['One', 'Two', 'Three'].map((group) => ({ title: group, group, timeToConsumeMinutes: 30 }))
      await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: title }).click()
      const entry = page.locator('.q-rail-entry').first()
      await entry.waitFor()
      await page.evaluate(() => document.fonts.ready)
      await focus(page, entry)
      expect(await whole(entry)).toEqual(WHOLE)
    } finally {
      await page.request.delete(`/api/lists/${list.id}`)
    }
  })
}

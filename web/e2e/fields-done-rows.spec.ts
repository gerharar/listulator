import { expect, test, type Locator, type Page } from '@playwright/test'
import { q, useHomeFixture } from './fixtures.js'

/**
 * H-042 (Phase 61, task 61.2): a field you type in has a `rule` border (3:1; `line` was 1.4:1) and sits on the surface it is on, with no wash of its own; an open combo field does not change its
 * border; a done row has no background. Computed in a real browser in Quantum: the colours are read from the page's own tokens (a probe element painted with `var(--rule)` and `var(--card)`), so every skin
 * is right the same way and nothing here copies a colour. eX-Zed draws its own (identity compare, not this spec).
 */
const paint = (page: Page, border: string, ground: string) =>
  page.evaluate(
    ({ border, ground }) => {
      const probe = document.createElement('div')
      probe.style.cssText = `position:absolute;visibility:hidden;border:1px solid ${border};background:${ground}`
      document.body.append(probe)
      const style = getComputedStyle(probe)
      const painted = { border: style.borderTopColor, ground: style.backgroundColor }
      probe.remove()

      return painted
    },
    { border, ground },
  )

const look = (field: Locator) =>
  field.evaluate((element) => {
    const style = getComputedStyle(element)

    return { border: style.borderTopColor, width: style.borderTopWidth, ground: style.backgroundColor }
  })

test('a field is `rule` at the edge and on the surface: New List’s query, with nothing in it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await useHomeFixture(page)
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  await page.goto('/')
  await page.getByRole('button', { name: q.home.newList }).click()
  await page.locator('.q-tile').first().click()
  await page.getByRole('tab', { name: q.createList.handTab }).click()

  const expected = await paint(page, 'var(--rule)', 'var(--card)')
  const field = page.getByLabel(q.addByHand.titleLabel, { exact: true })
  await expect(field).toBeVisible()
  const seen = await look(field)

  expect(seen.border, 'the border is `rule`').toBe(expected.border)
  expect(seen.width).toBe('1px')
  expect(seen.ground, 'the ground is the surface').toBe(expected.ground)
})

test('a list: the filter and the Add row’s fields are `rule` on the surface, an open platform field keeps its border, and a done row has no background', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const title = `e2e fields ${Date.now()}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'game' } })).json()
  const items = ['One', 'Two', 'Three'].map((name) => ({ title: name, timeToConsumeMinutes: 30, tags: ['PC'] }))
  expect((await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })).ok()).toBe(true)

  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-item').first().waitFor()
    await page.waitForFunction(() => document.getAnimations().length === 0)

    const expected = await paint(page, 'var(--rule)', 'var(--card)')
    for (const [name, field] of [
      ['the filter', page.locator('.q-filter-input')],
      ['the Add row’s title', page.locator('.q-add-item .q-input.sm').first()],
      ['the Add row’s year', page.locator('.q-add-item-year')],
    ] as const) {
      const seen = await look(field)
      expect(seen.border, `${name}: the border is \`rule\``).toBe(expected.border)
      expect(seen.ground, `${name}: the ground is the surface`).toBe(expected.ground)
    }

    // An open combo field (the Add row's Platform) draws the same edge as when shut.
    const platform = page.locator('.q-add-plat')
    const shut = await look(platform)
    await platform.click()
    await expect(platform).toHaveClass(/\bopen\b/)
    await page.mouse.move(0, 0)
    expect((await look(platform)).border, 'open: the border does not change').toBe(shut.border)
    expect(shut.border).toBe(expected.border)
    await page.keyboard.press('Escape')

    // A done row has no background: tick the first one.
    await page.locator('.q-item').first().locator('.q-done').click()
    const done = page.locator('.q-item.is-done').first()
    await expect(done).toBeVisible()
    await page.mouse.move(0, 0)
    await page.waitForFunction(() => document.getAnimations().length === 0)
    expect(await done.evaluate((row) => getComputedStyle(row).backgroundColor), 'a done row has no background').toBe('rgba(0, 0, 0, 0)')
  } finally {
    await page.request.delete(`/api/lists/${list.id}`)
  }
})

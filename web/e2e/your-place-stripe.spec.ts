import { expect, test, type Page } from '@playwright/test'
import { q, useHomeFixture } from './fixtures.js'

/**
 * H-042 (Phase 61, task 61.3): the left stripe means *your place* and nothing else, in Quantum. The List Vault's current category and a pulsing row draw the same 3px bar (`c-current`'s `bar`, the accent);
 * a completed group head draws none; a hover is never a stripe, and the jump rail's stub (the last hover that took `c-current`) is the `hover` wash. Computed in a real browser; every colour is read from the page's own
 * tokens (a probe painted with `var(--accent)` or `var(--hover)`), so each skin is right the same way. eX-Zed draws its own look (identity compare, not this spec).
 */
const probe = (page: Page, css: string) =>
  page.evaluate((declaration) => {
    const element = document.createElement('div')
    element.style.cssText = `position:absolute;visibility:hidden;${declaration}`
    document.body.append(element)
    const style = getComputedStyle(element)
    const painted = { background: style.backgroundColor, shadow: style.boxShadow }
    element.remove()

    return painted
  }, css)

const many = (group: string) => Array.from({ length: 14 }, (_, i) => ({ title: `${group} ep ${i + 1}`, timeToConsumeMinutes: 30, group }))

test('a completed group head draws no bar, and the rail’s stub takes the `hover` wash', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const title = `e2e stripe ${Date.now()}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'tv' } })).json()
  const items = [...many('Season 1'), ...many('Season 2')]
  expect((await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })).ok()).toBe(true)

  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    const group = page.locator('.q-group', { hasText: 'Season 1' })
    await group.waitFor()

    // Tick the group's box: every item in it is done, and the head is `complete`.
    await group.locator('.q-done').click()
    await expect(group).toHaveClass(/complete/)
    await page.waitForFunction(() => document.getAnimations().length === 0)
    const bar = await group.evaluate((element) => {
      const style = getComputedStyle(element, '::before')

      return { content: style.content, width: style.width, background: style.backgroundColor }
    })
    expect(bar.content, 'no pseudo-element at all, so no bar').toBe('none')
    expect(bar.width).not.toBe('3px')

    // The rail's stub, on hover: the `hover` wash (7.5%), not `fill` (8%) and never a stripe.
    // The skin is set here, not left to what another spec running beside this one has saved: in light-bone the two washes are the same colour.
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark-orange'))
    const [hover, fill] = [await probe(page, 'background:var(--hover)'), await probe(page, 'background:var(--fill)')]
    expect(hover.background, 'the two washes differ in this skin, or the check below says nothing').not.toBe(fill.background)
    await page.getByRole('button', { name: q.list.rail.hide }).click()
    const stub = page.locator('.q-rail-stub')
    await expect(stub).toBeVisible()
    await stub.hover()
    await expect.poll(() => stub.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(hover.background)
    expect(await stub.evaluate((element) => getComputedStyle(element).boxShadow), 'a hover is never a stripe').toBe('none')
  } finally {
    await page.request.delete(`/api/lists/${list.id}`)
  }
})

test('the Vault’s current category draws the 3px accent bar, and a hovered category draws none', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await useHomeFixture(page)
  const entry = (kind: string, n: number) => ({ externalRef: `canonical:lists/${kind}/${n}.yaml`, title: `${kind} list ${n}`, category: kind, itemCount: 10 + n, totalMinutes: 600 + n * 60, status: 'ongoing', tracked: false })
  const library = [entry('movie', 0), entry('movie', 1), entry('game', 0)]
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [library[0]], reachable: true } }))
  await page.route('**/api/library', (route) => route.fulfill({ json: { entries: library, reachable: true } }))
  await page.goto('/')
  await page.getByRole('button', { name: q.home.newList }).click()
  await page.getByRole('button', { name: q.vaultShelf.browse }).click()
  await page.locator('.q-vb-cat', { hasText: 'Movies' }).click()
  const accent = (await probe(page, 'box-shadow:inset 3px 0 0 var(--accent)')).shadow
  const current = page.locator('.q-vb-cat.on')
  await expect(current).toHaveCount(1)
  expect(await current.evaluate((element) => getComputedStyle(element).boxShadow), 'the current category: the 3px accent bar').toBe(accent)

  // A category that is not the current one, hovered: no bar.
  const other = page.locator('.q-vb-cat:not(.on):not(.empty)').first()
  await other.hover()
  expect(await other.evaluate((element) => getComputedStyle(element).boxShadow), 'a hovered category').toBe('none')
})

test('a pulsing row draws the same 3px bar in the accent, and a hovered row draws none', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const title = `e2e stripe pulse ${Date.now()}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'game' } })).json()
  const items = ['One', 'Two', 'Three'].map((name) => ({ title: name, timeToConsumeMinutes: 30, tags: ['PC'] }))
  expect((await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })).ok()).toBe(true)

  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-item').first().waitFor()
    await page.waitForFunction(() => document.getAnimations().length === 0)
    const accent = (await probe(page, 'box-shadow:inset 3px 0 0 var(--accent)')).shadow

    // A pulsing row: held at the start of its animation, so the lit step is read and not raced.
    const row = page.locator('.q-item', { hasText: 'Two' })
    await row.evaluate((element) => {
      element.classList.remove('pulse')
      void (element as HTMLElement).offsetWidth
      element.classList.add('pulse')
    })
    const lit = await row.evaluate((element) => {
      const animation = element.getAnimations().find((a) => (a as CSSAnimation).animationName === 'q-rowPulse')!
      animation.pause()
      animation.currentTime = 100

      return getComputedStyle(element).boxShadow
    })
    expect(lit, 'a pulsing row: the same bar as the current category').toBe(accent)

    // A hovered row (not pulsing): no bar.
    await row.evaluate((element) => element.getAnimations().forEach((a) => a.cancel()))
    const quiet = page.locator('.q-item', { hasText: 'Three' })
    await quiet.hover()
    expect(await quiet.evaluate((element) => getComputedStyle(element).boxShadow), 'a hovered row').toBe('none')
  } finally {
    await page.request.delete(`/api/lists/${list.id}`)
  }
})

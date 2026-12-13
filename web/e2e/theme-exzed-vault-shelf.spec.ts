import { expect, test, type Locator, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * eX-Zed's List Vault section on New List and the first run (X-014, Quantum's H-033; the design system's VaultShelf card), task 57.15b, in six skins and both engines. Structure, order and copy are
 * Quantum's (57.15a); this pins how eX-Zed draws it: a 2px `frame` rule across the window body 32px under the tile grid and 24px of space after it; the heading an `h2` at 24px, weight 400, plain `ink`
 * (never the title gradient); the description 16px on 24px lines in `ink2`, 16px under the heading, at most 960px; the lane 16px under it, bracketed secondaries in `ctl` 8px apart on the gutter; the
 * caption 24px under the lane and 8px above the cards, 16px on 24px in `ink2`, not italic; the cards in `repeat(auto-fit, minmax(360px, 1fr))` with 16px gaps (three across at 1440, one per row in a
 * narrow window), each a 2px `frame` box with its title in `ink` and its line in `ink2`. The library is stubbed; nothing is written.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const
const ENTRIES = ['movie', 'tv', 'book'].map((category, n) => ({ externalRef: `canonical:lists/${category}/shelf-${n}.yaml`, title: `Shelf ${category} ${n}`, category, itemCount: 10 + n }))

async function firstRun(page: Page, skin: string, width = 1440) {
  await page.setViewportSize({ width, height: 1700 })
  await page.route('**/api/lists', (route) => route.fulfill({ json: [] }))
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: ENTRIES, reachable: true } }))
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
    } catch {
      return
    }
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: skin }))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: q.categoryPicker.firstRunTitle })).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.q-vault-card')).toHaveCount(3)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(() => document.getAnimations().length === 0)
  await page.mouse.move(0, 0)
}

const token = (page: Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), name)
const css = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`
const colour = async (page: Page, name: string) => css(await token(page, name))
const style = (locator: Locator, props: string[]) => locator.evaluate((element, names) => Object.fromEntries(names.map((name) => [name, getComputedStyle(element).getPropertyValue(name)])), props)
const box = (locator: Locator) =>
  locator.evaluate((element) => {
    const { left, top, width, height, right, bottom } = element.getBoundingClientRect()

    return { left, top, width, height, right, bottom }
  })

for (const skin of SKINS) {
  test.describe(skin, () => {
    test('the rule: 2px frame across the window body, 32px under the tiles, with 24px of space after it', async ({ page }) => {
      await firstRun(page, skin)
      const [tiles, section, heading] = await Promise.all([box(page.locator('.q-tiles')), box(page.locator('.q-vault')), box(page.locator('.q-vault-label'))])

      expect(await style(page.locator('.q-vault'), ['border-top-width', 'border-top-style', 'border-top-color', 'padding-top'])).toEqual({
        'border-top-width': '2px',
        'border-top-style': 'solid',
        'border-top-color': await colour(page, '--zx-frame'),
        'padding-top': '24px',
      })
      expect(section.top - tiles.bottom, '32px under the tile grid').toBe(32)
      expect([section.left, section.right], 'across the window body, inside its gutters').toEqual([tiles.left, tiles.right])
      expect(heading.top - section.top, 'the rule and 24px of space').toBe(26)
    })

    test('the heading is an h2 of the subtitle role (59.5, X-018): 16px at weight 400 on a 24px line, the subtitle fill clipped to the letters; not a kicker', async ({ page }) => {
      await firstRun(page, skin)
      const h2 = page.locator('.q-vault-label')

      expect(await h2.evaluate((node) => node.tagName)).toBe('H2')
      const read = await style(h2, ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-transform', 'color', 'background-image'])
      expect({ ...read, 'background-image': undefined }).toEqual({
        'font-size': '16px',
        'font-weight': '400',
        'line-height': '24px',
        'letter-spacing': 'normal',
        'text-transform': 'none',
        color: 'rgba(0, 0, 0, 0)',
        'background-image': undefined,
      })
      expect(read['background-image'], 'the three-band fill').toContain('linear-gradient')
    })

    test('the description is 16px on 24px lines in ink2, 16px under the heading, and runs to the section’s edges (no cap: D67, H-021)', async ({ page }) => {
      await firstRun(page, skin)
      const [heading, line, section] = await Promise.all([box(page.locator('.q-vault-label')), box(page.locator('.q-vault-line')), box(page.locator('.q-vault'))])

      expect(await style(page.locator('.q-vault-line'), ['font-size', 'line-height', 'font-weight', 'color'])).toEqual({ 'font-size': '16px', 'line-height': '24px', 'font-weight': '400', color: await colour(page, '--zx-ink2') })
      expect(line.top - heading.bottom).toBe(16)
      expect(await page.locator('.q-vault-line').evaluate((node) => getComputedStyle(node).maxWidth), 'no cap').toBe('none')
      expect(line.width, 'the section’s full width').toBeCloseTo(section.width, 0)
      expect(line.width, 'a window wide enough that a 960px cap would have shown').toBeGreaterThan(960)
    })

    test('the lane is 16px under the description: [Browse List Vault] then [Try A Sample List], bracketed secondaries in ctl, 8px apart, the first on the gutter', async ({ page }) => {
      await firstRun(page, skin)
      const [line, lane, section] = await Promise.all([box(page.locator('.q-vault-line')), box(page.locator('.q-vault-actions')), box(page.locator('.q-vault'))])
      const buttons = page.locator('.q-vault-actions .q-btn')
      await expect(buttons).toHaveText(['Browse List Vault', 'Try A Sample List'])
      const [first, second] = await Promise.all([box(buttons.first()), box(buttons.last())])

      expect(lane.top - line.bottom).toBe(16)
      expect(await style(page.locator('.q-vault-actions'), ['column-gap', 'justify-content'])).toMatchObject({ 'column-gap': '8px' })
      expect(second.left - first.right, '8px apart').toBe(8)
      expect(first.left, 'the first one’s box is on the gutter').toBe(section.left)
      for (const button of await buttons.all()) expect((await style(button, ['color'])).color, 'in ctl').toBe(await colour(page, '--zx-ctl'))
    })

    test('the caption is 24px under the lane and 8px above the cards, 16px on 24px in ink2, not italic', async ({ page }) => {
      await firstRun(page, skin)
      const [lane, caption, cards] = await Promise.all([box(page.locator('.q-vault-actions')), box(page.locator('.q-vault-caption')), box(page.locator('.q-vault-cards'))])

      expect(await style(page.locator('.q-vault-caption'), ['font-size', 'line-height', 'font-weight', 'font-style', 'color'])).toEqual({
        'font-size': '16px',
        'line-height': '24px',
        'font-weight': '400',
        'font-style': 'normal',
        color: await colour(page, '--zx-ink2'),
      })
      expect(caption.top - lane.bottom).toBe(24)
      expect(cards.top - caption.bottom).toBe(8)
    })

    test('the cards: three across a 1440px window with 16px gaps, each a 2px frame box with its title in ink and its line in ink2', async ({ page }) => {
      await firstRun(page, skin)
      const cards = page.locator('.q-vault-card')
      const [a, b, c] = await Promise.all([box(cards.nth(0)), box(cards.nth(1)), box(cards.nth(2))])

      expect([a.top, b.top], 'one row').toEqual([c.top, c.top])
      expect([b.left - a.right, c.left - b.right], '16px gaps').toEqual([16, 16])
      expect(await style(page.locator('.q-vault-cards'), ['column-gap', 'row-gap'])).toEqual({ 'column-gap': '16px', 'row-gap': '16px' })
      expect(await style(cards.first(), ['border-top-width', 'border-top-style', 'border-top-color'])).toEqual({ 'border-top-width': '2px', 'border-top-style': 'solid', 'border-top-color': await colour(page, '--zx-frame') })
      expect(await style(cards.first(), ['padding-top', 'padding-left', 'row-gap']), 'the card’s 14px and 16px of padding inside the frame, 8px between its two lines').toEqual({ 'padding-top': '14px', 'padding-left': '16px', 'row-gap': '8px' })
      expect(await style(cards.first().locator('.q-vault-title'), ['color', 'font-size', 'font-weight'])).toEqual({ color: await colour(page, '--zx-ink'), 'font-size': '16px', 'font-weight': '400' })
      expect(await style(cards.first().locator('.q-vault-meta'), ['color', 'font-size', 'font-weight'])).toEqual({ color: await colour(page, '--zx-ink2'), 'font-size': '16px', 'font-weight': '400' })
    })

    test('a card whose title wraps (never cut) makes its row of cards as tall as it is (D66)', async ({ page }) => {
      await firstRun(page, skin)
      const cards = page.locator('.q-vault-card')
      const before = (await box(cards.nth(1))).height
      await cards.first().locator('.q-vault-title').evaluate((node) => {
        node.textContent = 'A list name that is long enough to wrap onto a second and a third line in a card of this width, because a name is the answer'
      })
      const [a, b, c] = await Promise.all([box(cards.nth(0)), box(cards.nth(1)), box(cards.nth(2))])

      expect(a.height, 'the title wraps, so the card grows').toBeGreaterThan(before)
      expect([b.height, c.height], 'the others in the row stretch to it').toEqual([a.height, a.height])
      expect(await style(cards.first().locator('.q-vault-title'), ['white-space', 'text-overflow']), 'wrapped, not cut').toMatchObject({ 'white-space': 'normal', 'text-overflow': 'clip' })
    })

    test('the sentence that says the sample failed stays under the lane, in the theme’s 16px on 24px, in ink', async ({ page }) => {
      await page.route('**/api/lists/from-source', (route) => route.fulfill({ status: 500, json: { message: 'no' } }))
      await firstRun(page, skin)

      await page.getByRole('button', { name: 'Try A Sample List' }).click()

      const failed = page.locator('.q-vault-failed')
      await expect(failed).toBeVisible()
      const [lane, sentence, caption] = await Promise.all([box(page.locator('.q-vault-actions')), box(failed), box(page.locator('.q-vault-caption'))])
      expect(await style(failed, ['font-size', 'line-height', 'color'])).toEqual({ 'font-size': '16px', 'line-height': '24px', color: await colour(page, '--zx-ink') })
      expect(sentence.top - lane.bottom, '8px under the lane').toBe(8)
      expect(caption.top - sentence.bottom, 'the caption 24px under it').toBe(24)
    })

    test('in a narrow window the cards are one per row, and nothing overlaps', async ({ page }) => {
      await firstRun(page, skin, 760)
      const cards = page.locator('.q-vault-card')
      const [a, b, c] = await Promise.all([box(cards.nth(0)), box(cards.nth(1)), box(cards.nth(2))])

      expect([a.left, b.left]).toEqual([c.left, c.left])
      expect([b.top - a.bottom, c.top - b.bottom], 'one per row, 16px apart').toEqual([16, 16])
    })
  })
}

test('New List has the same section, with Browse List Vault alone on its lane (no sample button there)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1700 })
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: ENTRIES, reachable: true } }))
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
    } catch {
      return
    }
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: 'exzed-1d' }))
  await page.goto('/')
  await page.getByRole('button', { name: q.home.newList }).click()
  await expect(page.locator('.q-vault-card')).toHaveCount(3)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(() => document.getAnimations().length === 0)

  await expect(page.locator('.q-vault-actions .q-btn')).toHaveText(['Browse List Vault'])
  const [tiles, section, lane, caption] = await Promise.all([box(page.locator('.q-tiles')), box(page.locator('.q-vault')), box(page.locator('.q-vault-actions')), box(page.locator('.q-vault-caption'))])
  expect(section.top - tiles.bottom).toBe(32)
  expect(caption.top - lane.bottom).toBe(24)
  expect((await style(page.locator('.q-vault-label'), ['font-size']))['font-size']).toBe('16px')
})

import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * The List Vault section (H-033, Quantum, task 57.15a), in a real browser: a 2px rule 28px under the tiles, the heading, the description 8px under it, the buttons on a lane of their own 14px
 * under the description, the caption 22px under the lane and 8px above the cards. At a 640px card nothing shares the buttons' line. The library is stubbed (the shelf must not depend on a
 * live manifest) and nothing is written. The first run is the empty list set, answered here; New List is the picker over Home.
 */
const ENTRIES = ['movie', 'tv', 'book'].map((category, n) => ({ externalRef: `canonical:lists/${category}/section-${n}.yaml`, title: `Section ${category}`, category, itemCount: 10 + n }))

async function firstRun(page: Page, width: number) {
  await page.setViewportSize({ width, height: 1100 })
  await page.route('**/api/lists', (route) => route.fulfill({ json: [] }))
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: ENTRIES, reachable: true } }))
  await page.addInitScript(() => {
    try {
      localStorage.setItem('skin', 'dark-orange')
      localStorage.setItem('reducedMotion', 'true')
    } catch {
      // Without storage the first run picks a skin of its own, and the measures are the same in every one.
    }
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: q.categoryPicker.firstRunTitle })).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.q-vault-card')).toHaveCount(3)
  await page.waitForFunction(() => document.getAnimations().length === 0)
}

const rect = (page: Page, selector: string) => page.locator(selector).evaluate((node) => {
  const { top, bottom, left, right } = node.getBoundingClientRect()

  return { top, bottom, left, right }
})

/** The boxes of the named elements, by name, so each is there (the array form is possibly undefined under noUncheckedIndexedAccess). */
const rects = async <K extends string>(page: Page, selectors: Record<K, string>) => {
  const found = await Promise.all(Object.entries<string>(selectors).map(async ([name, selector]) => [name, await rect(page, selector)] as const))

  return Object.fromEntries(found) as Record<K, Awaited<ReturnType<typeof rect>>>
}

for (const width of [1440, 700]) {
  test(`at ${width}px wide the section is the rule, the heading, the description, the lane, the caption and the cards, spaced as H-033 draws them`, async ({ page }) => {
    await firstRun(page, width)
    const { tiles, section, heading, line, lane, caption, cards } = await rects(page, {
      tiles: '.q-tiles',
      section: '.q-vault',
      heading: '.q-vault-label',
      line: '.q-vault-line',
      lane: '.q-vault-actions',
      caption: '.q-vault-caption',
      cards: '.q-vault-cards',
    })

    expect(section.top - tiles.bottom, 'the rule is 28px under the tiles').toBe(28)
    expect(await page.locator('.q-vault').evaluate((node) => getComputedStyle(node).borderTopWidth), 'and 2px').toBe('2px')
    expect(heading.top - section.top, 'the heading is 2px of rule and 20px of space in').toBe(22)
    expect(line.top - heading.bottom, 'the description is 8px under the heading').toBe(8)
    expect(lane.top - line.bottom, 'the lane is 14px under the description').toBe(14)
    expect(caption.top - lane.bottom, 'the caption is 22px under the lane').toBe(22)
    expect(cards.top - caption.bottom, 'and the cards 8px under the caption').toBe(8)
    expect(await page.locator('.q-vault-label').evaluate((node) => ({ tag: node.tagName, size: getComputedStyle(node).fontSize, weight: getComputedStyle(node).fontWeight }))).toEqual({ tag: 'H2', size: '20px', weight: '700' })
    expect(line.right - line.left, 'the description runs to the section’s edges, with no cap (H-021)').toBe(section.right - section.left)
  })
}

test('at a 640px card the buttons are alone on their line: the description is above the lane and the caption below it', async ({ page }) => {
  await firstRun(page, 700)
  const { line, lane, caption } = await rects(page, { line: '.q-vault-line', lane: '.q-vault-actions', caption: '.q-vault-caption' })

  expect(line.bottom, 'the description ends before the lane starts').toBeLessThanOrEqual(lane.top)
  expect(caption.top, 'the caption starts after the lane ends').toBeGreaterThanOrEqual(lane.bottom)
  for (const button of await page.locator('.q-vault-actions .q-btn').all()) {
    const b = (await button.boundingBox())!
    expect(b.y).toBeGreaterThanOrEqual(lane.top)
    expect(b.y + b.height).toBeLessThanOrEqual(lane.bottom)
  }
})

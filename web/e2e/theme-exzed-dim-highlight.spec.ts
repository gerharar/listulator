import { expect, test, type Locator, type Page } from '@playwright/test'
import { en } from '../src/locale/en.js'

/**
 * Design's D70 (2026-11-30, task 57.16 follow-up): the dim highlight (`acc-dim`) is always a different block from the highlight (`acc`), so a hovered control never looks picked.
 * On 1L Lotus `tokens.json` had `acc-dim` = `acc` (both black), so a hovered toggle chip, tab or ghost toolbar button was drawn exactly like a picked one; `acc-dim` there is now
 * normal blue `#0000d7`, with `acc-ink` (normal white) on it. The dark skins are as they were. The same token also draws a drop target's group head and the row pulse's second step
 * (pinned by their own specs, which read the token). In both engines.
 * Design's tokens of 2026-12-10 (X-021) swap Lotus's blue and black: `acc` is bright blue `#0000ff`, and `acc-dim` is black `#000000`, so the two are still different blocks.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const
const ACC_DIM = { 'exzed-1d': '#d7d700', 'exzed-1a': '#d7d700', 'exzed-1b': '#d7d7d7', 'exzed-1c': '#d7d700', 'exzed-1e': '#d7d700', 'exzed-1l': '#000000' } as const

async function boot(page: Page, skin: string) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: skin }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

const token = (page: Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), name)
const rgbOf = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`
const background = (locator: Locator) => locator.evaluate((element) => getComputedStyle(element).backgroundColor)

for (const skin of SKINS) {
  test.describe(skin, () => {
    test('the dim highlight is the colour design gives it, and not the highlight', async ({ page }) => {
      await boot(page, skin)

      expect(await token(page, '--zx-acc-dim')).toBe(ACC_DIM[skin])
      expect(await token(page, '--zx-acc-dim'), 'a hovered control must not look picked').not.toBe(await token(page, '--zx-acc'))
    })

    test('a hovered toggle chip is not drawn as a picked one', async ({ page }) => {
      await boot(page, skin)
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const chips = page.locator('.q-chip.choice:not(.skin)')
      await chips.first().waitFor()
      const unpicked = chips.and(page.locator('[aria-pressed="false"]')).first()
      const picked = chips.and(page.locator('[aria-pressed="true"]')).first()

      await unpicked.hover()
      const hovered = await background(unpicked)
      await page.mouse.move(0, 0)
      const pressed = await background(picked)

      expect(hovered, 'hover is the dim block').toBe(rgbOf(ACC_DIM[skin]))
      expect(hovered, 'and it is not the picked block').not.toBe(pressed)
    })

    test('a hovered tab is not drawn as the active one', async ({ page }) => {
      await boot(page, skin)
      await page.getByRole('button', { name: en.quantum.home.newList }).click()
      await page.locator('.q-tile').first().click()
      await page.getByRole('tab', { name: en.quantum.createList.handTab }).click()
      const tabs = page.locator('.q-tabs button')
      await tabs.first().waitFor()
      const inactive = tabs.and(page.locator('[aria-selected="false"]')).first()
      const active = tabs.and(page.locator('[aria-selected="true"]'))

      await inactive.hover()
      const hovered = await background(inactive)
      await page.mouse.move(0, 0)
      const selected = await background(active)

      expect(hovered, 'hover is the dim block').toBe(rgbOf(ACC_DIM[skin]))
      expect(hovered, 'and it is not the active block').not.toBe(selected)
    })

    test('Hide Done under the pointer is not drawn as Hide Done pressed', async ({ page }) => {
      // A list of its own (a real write on the dev server, removed in the `finally`).
      const title = `Dim highlight ${skin} ${Date.now()}`
      const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: ${title}\ncategory: movie\nitems:\n  - { title: "Item 001", minutes: 30 }\n  - { title: "Item 002", minutes: 30 }\n` } })
      expect(made.status()).toBe(201)
      const id = (await made.json()).id as string
      try {
        await boot(page, skin)
        await page.locator('.q-home-row', { hasText: title }).click()
        await page.locator('.q-item').first().waitFor()
        const control = page.locator('.q-hide-done').first()

        await control.hover()
        const hovered = await background(control)
        await control.click()
        await page.mouse.move(0, 0)
        await expect(control).toHaveAttribute('aria-pressed', 'true')
        const pressed = await background(control)

        expect(hovered, 'hover is the dim block').toBe(rgbOf(ACC_DIM[skin]))
        expect(hovered, 'and it is not the pressed block').not.toBe(pressed)
      } finally {
        await page.request.delete(`/api/lists/${id}`)
      }
    })
  })
}

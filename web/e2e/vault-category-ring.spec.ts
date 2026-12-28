import { expect, test } from '@playwright/test'
import { en } from '../src/locale/en.js'
import { useHomeFixture } from './fixtures.js'

/** BL-263: the categories' column scrolls, so it clips what is drawn outside a row. A row's keyboard ring has to lie inside it, all four sides. */
// eX-Zed is not here yet: its picked row is a block in the ring's own colour, so how to draw the ring there is still to be chosen.
for (const theme of ['quantum', 'moebius'] as const) {
  test(`${theme}: the focus ring of a List Vault category is whole`, async ({ page }) => {
    await page.setViewportSize({ width: 1184, height: 700 })
    await useHomeFixture(page)
    await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
    await page.route('**/api/library', (route) =>
      route.fulfill({ json: { entries: [{ externalRef: 'canonical:lists/book/1.yaml', title: 'A list', category: 'book', itemCount: 3, totalMinutes: 60, status: 'complete', tracked: false }], reachable: true } }),
    )
    await page.addInitScript(
      (entries) => {
        for (const [key, value] of entries) localStorage.setItem(key, value)
      },
      Object.entries({ theme, exzedSkin: 'exzed-1d', reducedMotion: 'true', language: 'en' }),
    )
    await page.goto('/')
    await page.getByRole('button', { name: en.quantum.home.newList }).click()
    await page.getByRole('button', { name: en.quantum.vaultShelf.browse }).click()
    await page.locator('.q-vb-count').first().waitFor()
    await page.locator('.q-vb-cat:not(.empty)').first().click()
    // A key, so that the focus counts as the keyboard's.
    await page.keyboard.press('Home')

    const ring = await page.locator('.q-vb-cat:focus-visible').evaluate((row) => {
      const style = getComputedStyle(row)
      const reach = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth)
      const own = row.getBoundingClientRect()
      const clip = row.closest('.q-vb-cats')!.getBoundingClientRect()

      return {
        drawn: style.outlineStyle,
        over: {
          left: Math.max(0, clip.left - (own.left - reach)),
          right: Math.max(0, own.right + reach - clip.right),
          top: Math.max(0, clip.top - (own.top - reach)),
          bottom: Math.max(0, own.bottom + reach - clip.bottom),
        },
      }
    })
    expect(ring).toEqual({ drawn: 'solid', over: { left: 0, right: 0, top: 0, bottom: 0 } })
  })
}

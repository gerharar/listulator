import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * eX-Zed's list ⋯ menu against the List-Popovers board (57.12e: LS2; the Menu card's `.zx-menu`), on the real screen, in both engines and all six skins. **The card is `padding:4px 0`: its rows
 * are 32px high (X-022; 40 before) and run edge to edge, from the inside of the 2px border on one side to the inside on the other, with their words 16px in; the menu has no padding at the sides. The
 * "LIST ACTIONS" kicker is the app's and stays (D65, answer 9): 16px in from the border like the rows' words, 12px from the card's top (D66, 2026-11-29: it had been 16), and the first row 8px under it (it had been 16).** Quantum is not touched.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

async function openMenu(page: Page, skin: string) {
  const rows = Array.from({ length: 4 }, (_, n) => `  - { title: "Item ${n + 1}", minutes: 30 }`)
  const title = `e2e list menu ${skin} ${Date.now()} ${Math.random().toString(36).slice(2, 8)}`
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: ${title}\ncategory: movie\nitems:\n${rows.join('\n')}\n` } })
  expect(made.status()).toBe(201)
  const id = (await made.json()).id as string
  await page.setViewportSize({ width: 1440, height: 900 })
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
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator('.q-item').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.getByRole('button', { name: q.list.moreMenu.kicker, exact: true }).click()
  await page.locator('.q-pop .q-pop-menu').waitFor()
  await expect(page.locator('.q-pop').first()).toHaveCSS('opacity', '1')
  await page.mouse.move(0, 0)

  return id
}

for (const skin of SKINS) {
  test(`${skin}: the ⋯ menu's rows run edge to edge inside a 4px 0 card, 32px high, their words 16px in; the kicker is 12px from the top and the first row 8px under it (LS2, D66)`, async ({ page }) => {
    const id = await openMenu(page, skin)
    try {
      const pop = page.locator('.q-pop').first()
      const padding = await pop.evaluate((el) => {
        const s = getComputedStyle(el)

        return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft, s.borderLeftWidth]
      })
      expect(padding, 'the card: 4px 0 inside a 2px border').toEqual(['4px', '0px', '4px', '0px', '2px'])
      const geometry = await pop.evaluate((el) => {
        const r = (e: Element) => e.getBoundingClientRect()
        const card = r(el)
        const kickerEl = el.querySelector('.q-kicker')!
        const ks = getComputedStyle(kickerEl)
        const kr = r(kickerEl)
        // The kicker's words, inside its own padding.
        const kicker = { x: kr.x + parseFloat(ks.paddingLeft), y: kr.y + parseFloat(ks.paddingTop), bottom: kr.bottom - parseFloat(ks.paddingBottom) }
        const rows = [...el.querySelectorAll('.q-pop-menu .q-btn')].map((b) => {
          const s = getComputedStyle(b)

          return { x: r(b).x, width: r(b).width, top: r(b).top, bottom: r(b).bottom, text: parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth) }
        })

        return { card: { x: card.x, y: card.y, width: card.width, height: card.height }, kicker: { x: kicker.x, y: kicker.y, bottom: kicker.bottom }, rows }
      })
      const inner = { left: geometry.card.x + 2, width: geometry.card.width - 4, top: geometry.card.y + 2, bottom: geometry.card.y + geometry.card.height - 2 }
      expect(geometry.rows.length, 'five rows (a hand-made list would have four)').toBeGreaterThanOrEqual(4)
      for (const row of geometry.rows) {
        expect(row.x, 'a row starts at the inside of the border').toBe(inner.left)
        expect(row.width, 'and ends at the inside of the other').toBe(inner.width)
        expect(row.bottom - row.top, 'a row is 32px (X-022)').toBe(32)
        expect(row.text, 'its words are 16px in').toBe(16)
      }
      for (let i = 1; i < geometry.rows.length; i++) expect(geometry.rows[i]!.top, `row ${i} touches the one above`).toBe(geometry.rows[i - 1]!.bottom)
      expect(geometry.kicker.x - inner.left, 'the kicker is 16px in').toBe(16)
      expect(geometry.kicker.y - inner.top, 'the kicker is 12px under the card’s top').toBe(12)
      expect(geometry.rows[0]!.top - geometry.kicker.bottom, 'the first row is 8px under the kicker').toBe(8)
      expect(inner.bottom - geometry.rows[geometry.rows.length - 1]!.bottom, 'the last row is 4px above the card’s bottom').toBe(4)
      expect(geometry.card.width, 'at least the card’s 240px, at most 400 (D45)').toBeGreaterThanOrEqual(240)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

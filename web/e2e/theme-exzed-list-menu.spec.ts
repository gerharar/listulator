import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * eX-Zed's list ⋯ menu and its skin menu are one drawing (X-038 8, BL-219; the owner, 2026-12-19, board Menus-Boxed-X038), on the real screen, in both engines and all six skins. **The card has 16px of
 * padding inside its 2px border; the "LIST ACTIONS" kicker, then 16px (its 8px margin and the card's 8px gap), then the rows: 32px boxes with a 2px `frame` edge, 12px of padding, `ctl` words,
 * 8px apart, the card's width less the padding. Under the pointer a row is the `acc` block (edge and fill), its words `acc-ink`.** It was edge to edge (LS2, D66; X-022 point 3), which was wrong
 * against Quantum, where both menus are stacked boxed rows. The width stays 240 to 400px (D45). Quantum is not touched.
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

const colour = (page: Page, name: string) =>
  page.evaluate((n) => {
    const probe = document.createElement('i')
    probe.style.color = `var(${n})`
    document.body.append(probe)
    const found = getComputedStyle(probe).color
    probe.remove()

    return found
  }, name)

/** The open menu popover's drawing, read the same way for both menus. */
const drawing = (page: Page) =>
  page.locator('.q-pop').first().evaluate((el) => {
    const r = (e: Element) => e.getBoundingClientRect()
    const card = r(el)
    const style = getComputedStyle(el)
    const kicker = r(el.querySelector('.q-kicker')!)
    const rows = [...el.querySelectorAll('.q-pop-menu button')]
    const first = getComputedStyle(rows[0]!)

    return {
      padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft],
      border: style.borderLeftWidth,
      kickerAt: [kicker.x - card.x, kicker.y - card.y],
      firstRowUnderKicker: r(rows[0]!).top - kicker.bottom,
      gaps: rows.slice(1).map((row, at) => r(row).top - r(rows[at]!).bottom),
      heights: rows.map((row) => r(row).height),
      inset: rows.map((row) => [r(row).left - card.left, card.right - r(row).right]),
      row: [first.borderTopWidth, first.borderTopStyle, first.paddingLeft, first.paddingRight, first.fontSize],
      width: card.width,
    }
  })

const BOXED = { padding: ['16px', '16px', '16px', '16px'], border: '2px', firstRowUnderKicker: 16, row: ['2px', 'solid', '12px', '12px', '16px'] }

for (const skin of SKINS) {
  test(`${skin}: the ⋯ menu's rows are boxed and 8px apart, drawn as the skin menu's (X-038 8)`, async ({ page }) => {
    const id = await openMenu(page, skin)
    try {
      const frame = await colour(page, '--zx-frame')
      const rows = page.locator('.q-pop').first().locator('.q-pop-menu button')
      const actions = await drawing(page)
      expect(actions).toMatchObject(BOXED)
      expect(actions.gaps.length, 'five rows (a hand-made list would have four)').toBeGreaterThanOrEqual(3)
      for (const gap of actions.gaps) expect(gap).toBe(8)
      for (const height of actions.heights) expect(height).toBe(32)
      for (const inset of actions.inset) expect(inset, 'inset by the card’s border and padding').toEqual([18, 18])
      expect(actions.width, 'at least the card’s 240px, at most 400 (D45)').toBeGreaterThanOrEqual(240)
      expect(actions.width).toBeLessThanOrEqual(400)
      for (const row of await rows.all()) {
        expect(await row.evaluate((el) => [getComputedStyle(el).borderTopColor, getComputedStyle(el).color])).toEqual([frame, await colour(page, '--zx-ctl')])
      }
      await rows.first().hover()
      const acc = await colour(page, '--zx-acc')
      expect(await rows.first().evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).borderTopColor, getComputedStyle(el).color])).toEqual([acc, acc, await colour(page, '--zx-acc-ink')])

      // The skin menu is the one drawing: the same card, the same boxes, the same spacing.
      await page.keyboard.press('Escape')
      await page.locator('.q-skin-btn').click()
      await page.locator('.q-pop .q-pop-menu .q-zx-swatch').first().waitFor()
      await expect(page.locator('.q-pop').first()).toHaveCSS('opacity', '1')
      await page.mouse.move(0, 0)
      const skins = await drawing(page)
      expect(skins).toMatchObject(BOXED)
      expect(skins.kickerAt, 'the kickers stand alike').toEqual(actions.kickerAt)
      for (const gap of skins.gaps) expect(gap).toBe(8)
      for (const height of skins.heights) expect(height).toBe(32)

      // A row too long for the 400px cap wraps inside its box, which grows: nothing is cut (51.13; the height is exzed-owner-look.css's).
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: q.list.moreMenu.kicker, exact: true }).click()
      await page.locator('.q-pop .q-pop-menu button').first().waitFor()
      const long = await rows.first().evaluate((el) => {
        el.textContent = 'Sehr lange Aktion für diese Liste, die niemals in eine einzige Zeile passen wird'
        const box = el as HTMLElement

        return { height: box.getBoundingClientRect().height, cut: box.scrollHeight - box.clientHeight, sideways: box.scrollWidth - box.clientWidth }
      })
      expect(long.height, 'the box grows').toBeGreaterThan(32)
      expect([long.cut, long.sideways], 'and holds all its words').toEqual([0, 0])
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

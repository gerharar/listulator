import { expect, test, type Locator, type Page } from '@playwright/test'
import { en } from '../src/locale/en.js'
import { useHomeFixture } from './fixtures.js'

/**
 * eX-Zed's List Vault rows (51.8, X-007; design's Row card and the Vault board), on the real screen, in both engines and all six skins. **The category column is 2px `frame` on its right with 8px above its
 * first row; a category is a 32px row (16px sides, 8px between its name and its plain count) that takes the highlight on hover, and the picked one is the highlight itself (no stripe, no bold, no chip
 * round its count); an empty category is `ink2` and takes nothing. The pane's caption is `lab`, its head row 2px `frame` under it with 32px sort buttons (the sorted one `ink`, the others `lab`), and
 * its rows are 32px flat grid rows (name, status tag, items, time at 80 / 80px with 16px between, the status column as wide as the language's longest tag, 140px in English) that take the highlight on hover; the numbers are `ink2`, 16px, right-aligned.**
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

const entry = (category: string, n: number) => ({
  externalRef: `canonical:lists/${category}/${n}.yaml`,
  title: `${category === 'book' ? 'Book' : 'Movie'} list ${n}`,
  category,
  itemCount: 10 + n,
  totalMinutes: 600 + n * 60,
  status: n % 2 === 0 ? 'complete' : 'ongoing',
  tracked: false,
})

async function openVault(page: Page, skin: string) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await useHomeFixture(page)
  const library = [...Array.from({ length: 6 }, (_, n) => entry('book', n)), ...Array.from({ length: 3 }, (_, n) => entry('movie', n))]
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [library[0]], reachable: true } }))
  await page.route('**/api/library', (route) => route.fulfill({ json: { entries: library, reachable: true } }))
  await page.addInitScript((entries) => {
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: skin }))
  await page.goto('/')
  await page.getByRole('button', { name: 'New List' }).click()
  await page.getByRole('button', { name: en.quantum.vaultShelf.browse }).click()
  await page.locator('.q-vb-count').first().waitFor()
  await page.waitForFunction(() => document.getAnimations().length === 0)
  await page.evaluate(() => document.fonts.ready)
}

const token = (page: Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), name)
const css = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`
const style = (locator: Locator, props: string[]) => locator.evaluate((element, names) => Object.fromEntries(names.map((name) => [name, getComputedStyle(element).getPropertyValue(name)])), props)

// X-023 (1), design 2026-12-10: the family's 4px gap, not a space (a space is 16px in the ZX font): "Changelog" is 9 x 16, then 4px, then the 16px arrow = 164px, in every skin.
// The box is 166: the link family's 2px of padding on the right (the hover highlight's margin beyond the arrow, the owner's find at Checkpoint G2) is part of it, and design's 164
// is the words, the gap and the arrow (HANDOFF-STATUS, 58.10, asks design whether the box should be 164).
for (const skin of SKINS) {
  test(`${skin}: the Changelog link is 164px of words, gap and arrow, the arrow 4px after the "g", plus the family's 2px highlight margin (X-023)`, async ({ page }) => {
    await openVault(page, skin)
    const read = await page.locator('.q-vb-changelog').evaluate((link) => {
      const box = link.getBoundingClientRect()
      const arrow = link.querySelector('span')!.getBoundingClientRect()
      const css = getComputedStyle(link)

      return { content: box.width - parseFloat(css.paddingRight), margin: css.paddingRight, gap: arrow.left - (box.left + 9 * 16), fontSize: css.fontSize, letterSpacing: css.letterSpacing, arrowWidth: arrow.width }
    })

    // The gap within a layout unit (1/64px): WebKit on Linux reads 3.984375 (BL-226).
    const { gap, ...rest } = read
    expect(rest).toEqual({ content: 164, margin: '2px', fontSize: '16px', letterSpacing: 'normal', arrowWidth: 16 })
    expect(gap, 'the arrow 4px after the "g"').toBeCloseTo(4, 1)
  })
}

for (const skin of SKINS) {
  test(`${skin}: a category's count stands at the row's right end, 16px from the column's rule and at least 24px after the name; the column keeps its width (X-050 item 4, X-055)`, async ({ page }) => {
    await openVault(page, skin)
    await page.mouse.move(0, 0)
    const read = await page.evaluate(() => {
      const column = document.querySelector('.q-vb-column')!.getBoundingClientRect()
      const rule = column.right - 2
      const rows = [...document.querySelectorAll('.q-vb-cat')].map((row) => {
        const name = row.querySelector('.q-vb-name')!.getBoundingClientRect()
        const count = row.querySelector('.q-vb-count')!.getBoundingClientRect()

        return { text: row.textContent, countToRule: rule - count.right, gap: count.left - name.right, content: name.width + 24 + count.width }
      })

      return { width: column.width, rows }
    })

    for (const row of read.rows) {
      expect(row.countToRule, `${row.text}: the count is 16px from the rule`).toBeCloseTo(16, 1)
      expect(row.gap, `${row.text}: at least 24px between name and count`).toBeGreaterThanOrEqual(24 - 0.1)
    }
    // The column is as wide as its longest row (H-020, D28): "Documentaries" and its count, 24px between, 16px at the right and the rule; its 8px at the left hang outside (X-055), so the width is as before.
    expect(read.width, 'the column keeps its width').toBe(266)
    // The longest row keeps exactly its 24px; a shorter one has more, so the counts line up in one column.
    expect(Math.min(...read.rows.map((row) => row.gap)), 'the longest row keeps its 24px').toBeCloseTo(24, 1)
    expect(Math.max(...read.rows.map((row) => row.gap)), 'a shorter row has more').toBeGreaterThan(24)
  })
}

for (const skin of SKINS) {
  test(`${skin}: the Vault's category column, table head and rows are the board's flat 32px lines with the highlight on hover, the picked category the highlight itself`, async ({ page }) => {
    await openVault(page, skin)
    const [ink, ink2, lab, frame, acc, accInk] = (await Promise.all(['--zx-ink', '--zx-ink2', '--zx-lab', '--zx-frame', '--zx-acc', '--zx-acc-ink'].map((n) => token(page, n)))).map((hex) => css(hex))
    await page.mouse.move(0, 0)

    // The column.
    const column = page.locator('.q-vb-column')
    expect(await style(column, ['border-right-width', 'border-right-style', 'border-right-color'])).toEqual({
      'border-right-width': '2px',
      'border-right-style': 'solid',
      'border-right-color': frame,
    })
    // The 8px above the first category is the scrolling list's (H-036, 58.3: the column is a flex column with the Changelog foot pinned under it).
    expect(await style(page.locator('.q-vb-cats'), ['padding-top'])).toEqual({ 'padding-top': '8px' })
    const book = page.locator('.q-vb-cat', { hasText: 'Books' })
    expect(await style(book, ['height', 'padding-left', 'padding-right', 'column-gap', 'font-size', 'font-weight', 'color'])).toEqual({
      height: '32px',
      'padding-left': '8px',
      'padding-right': '16px',
      'column-gap': '24px',
      'font-size': '16px',
      'font-weight': '400',
      color: ink,
    })
    expect(await style(book.locator('.q-vb-count'), ['border-top-width', 'font-size', 'padding-left']), 'a plain count, no chip').toEqual({ 'border-top-width': '0px', 'font-size': '16px', 'padding-left': '0px' })

    // Hover on an unpicked category: the highlight.
    await book.hover()
    expect(await style(book, ['background-color', 'color'])).toEqual({ 'background-color': acc, color: accInk })
    await page.mouse.move(0, 0)

    // Pick one: the highlight itself, plain weight, no stripe.
    await book.click()
    await expect(book).toHaveClass(/\bon\b/)
    await page.mouse.move(0, 0)
    expect(await style(book, ['background-color', 'color', 'font-weight', 'box-shadow'])).toEqual({ 'background-color': acc, color: accInk, 'font-weight': '400', 'box-shadow': 'none' })
    expect((await style(book.locator('.q-vb-count'), ['color'])).color).toBe(accInk)

    // An empty category: ink2, no hover.
    const empty = page.locator('.q-vb-cat.empty').first()
    expect((await style(empty, ['color'])).color).toBe(ink2)
    await empty.hover()
    expect((await style(empty, ['background-color']))['background-color']).toBe('rgba(0, 0, 0, 0)')
    await page.mouse.move(0, 0)

    // The pane: the caption in lab, the head row ruled in frame, 32px sort buttons.
    expect(await style(page.locator('.q-vb-caption'), ['color', 'font-size', 'font-weight'])).toEqual({ color: lab, 'font-size': '16px', 'font-weight': '400' })
    const head = page.locator('.q-vb-headrow')
    expect(await style(head, ['padding-left', 'padding-right', 'column-gap', 'border-bottom-width', 'border-bottom-color', 'grid-template-columns'])).toMatchObject({
      'padding-left': '8px',
      'padding-right': '8px',
      'column-gap': '16px',
      'border-bottom-width': '2px',
      'border-bottom-color': frame,
    })
    const columns = (await style(head, ['grid-template-columns']))['grid-template-columns']!.split(' ').map((width) => Math.round(parseFloat(width)))
    // The status column is as wide as the language's longest tag (Checkpoint H, 2026-12-02): "COMPLETE" in English, 8 x 16 + 12 = 140. theme-exzed-vault-status.spec.ts has ru and de.
    expect(columns.slice(1), 'status 140, items 80, time 80').toEqual([140, 80, 80])
    const sorts = page.locator('.q-vb-sort')
    expect((await style(sorts.first(), ['height', 'font-size', 'letter-spacing']))).toEqual({ height: '32px', 'font-size': '16px', 'letter-spacing': 'normal' })
    expect((await style(page.locator('.q-vb-sort.on'), ['color'])).color, 'the sorted column is ink').toBe(ink)
    expect((await style(sorts.nth(1), ['color'])).color, 'the others are lab').toBe(lab)

    // The rows.
    const row = page.locator('.q-vb-row').first()
    expect(await style(row, ['height', 'border-bottom-width', 'padding-left', 'column-gap', 'font-size'])).toEqual({ height: '32px', 'border-bottom-width': '0px', 'padding-left': '8px', 'column-gap': '16px', 'font-size': '16px' })
    expect(await style(row.locator('.q-vb-rowname'), ['color', 'font-size', 'font-weight'])).toEqual({ color: ink, 'font-size': '16px', 'font-weight': '400' })
    expect(await style(row.locator('.q-vb-items'), ['color', 'font-size', 'font-weight', 'text-align'])).toEqual({ color: ink2, 'font-size': '16px', 'font-weight': '400', 'text-align': 'right' })
    await row.hover({ position: { x: 200, y: 16 } })
    expect(await style(row, ['background-color', 'color'])).toEqual({ 'background-color': acc, color: accInk })
    expect((await style(row.locator('.q-vb-items'), ['color'])).color).toBe(accInk)
  })
}

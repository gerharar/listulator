import { expect, test, type Locator, type Page } from '@playwright/test'
import { de } from '../src/locale/de.js'
import { en } from '../src/locale/en.js'
import { ru } from '../src/locale/ru.js'
import { useHomeFixture } from './fixtures.js'

/**
 * eX-Zed's List Vault against the Vault board (57.12c: VT1 to VT4 and D65 answer 2), on the real screen, in both engines and all six skins. **The body is the window's width less 24px each side and
 * ends 24px above its bottom; a category's words and the Changelog start 24px in, level with the title, its row 16px in (X-055) and the column's rule stops short of the window's edge (VT1); the pane is `16px 0 0 24px`; the rows start 8px under the
 * head rule (VT2); in the empty, loading and out-of-reach panes the headline is 16px `ink` on 24px lines, the words under it 8px below and capped at 960px (VT3, VT4); the sort arrow is 8px
 * from its word (VT4).** Quantum is not touched.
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

type Phase = 'ready' | 'loading' | 'out'

async function openVault(page: Page, skin: string, phase: Phase, language = 'en') {
  await page.setViewportSize({ width: 1440, height: 900 })
  await useHomeFixture(page)
  const library = [...Array.from({ length: 6 }, (_, n) => entry('book', n)), ...Array.from({ length: 3 }, (_, n) => entry('movie', n))]
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [library[0]], reachable: true } }))
  await page.route('**/api/library', (route) => {
    if (phase === 'loading') return new Promise<void>(() => undefined)

    return route.fulfill({ json: phase === 'out' ? { entries: [], reachable: false } : { entries: library, reachable: true } })
  })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: skin, language }))
  await page.goto('/')
  const words = { en, de, ru }[language as 'en' | 'de' | 'ru'].quantum
  await page.getByRole('button', { name: words.home.newList }).click()
  await page.getByRole('button', { name: words.vaultShelf.browse }).click()
  // While loading a count is drawn hidden (room only), so wait for the pane's words instead.
  await page.locator(phase === 'loading' ? '.q-vb-empty-title' : '.q-vb-count').first().waitFor()
  await page.waitForFunction(() => document.getAnimations().length === 0)
  await page.evaluate(() => document.fonts.ready)
  await page.mouse.move(0, 0)
}

const token = (page: Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), name)
const css = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`
const style = (locator: Locator, props: string[]) => locator.evaluate((element, names) => Object.fromEntries(names.map((name) => [name, getComputedStyle(element).getPropertyValue(name)])), props)
const box = async (locator: Locator) => (await locator.boundingBox())!

for (const skin of SKINS) {
  test.describe(`with the theme exzed, skin ${skin}`, () => {
    test('the body is 24px in from the window on both sides and 24px above its bottom; a category’s words start 24px in and the pane is 16px 4px 0 24px (VT1, X-055, X-059)', async ({ page }) => {
      await openVault(page, skin, 'ready')
      await page.locator('.q-vb-cat', { hasText: 'Books' }).click()
      await page.locator('.q-vb-row').first().waitFor()
      await page.mouse.move(0, 0)
      const vb = await box(page.locator('.q-vb'))
      const body = await box(page.locator('.q-vb-body'))
      expect(body.x - vb.x, 'left').toBe(24)
      expect(vb.x + vb.width - (body.x + body.width), 'right').toBe(24)
      expect(vb.y + vb.height - (body.y + body.height), 'bottom').toBe(24)
      const first = await box(page.locator('.q-vb-cat').first())
      expect(first.x - vb.x, 'a category row hangs 8px out of the body').toBe(16)
      const name = await box(page.locator('.q-vb-cat').first().locator('.q-vb-name'))
      expect(name.x - vb.x, 'its words start 24px in').toBe(24)
      expect((await box(page.locator('.q-vb-changelog'))).x - vb.x, 'the Changelog starts there too').toBe(24)
      expect(await style(page.locator('.q-vb-pane'), ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'])).toEqual({
        'padding-top': '16px',
        'padding-right': '4px',
        'padding-bottom': '0px',
        'padding-left': '24px',
      })
      // X-059: the 4px is the rings' room, taken back by the margin, so nothing in the pane moves.
      expect(await style(page.locator('.q-vb-pane'), ['margin-right'])).toEqual({ 'margin-right': '-4px' })
    })

    test('a count is ink2 and at least 24px from its name; on the picked row and under the pointer it takes the row’s ink (X-055)', async ({ page }) => {
      await openVault(page, skin, 'ready')
      await page.locator('.q-vb-cat', { hasText: 'Books' }).click()
      await page.locator('.q-vb-row').first().waitFor()
      await page.mouse.move(0, 0)
      const ink2 = css(await token(page, '--zx-ink2'))
      const picked = page.locator('.q-vb-cat', { hasText: 'Books' })
      const other = page.locator('.q-vb-cat', { hasText: 'Movies' })
      const color = async (locator: Locator) => (await style(locator, ['color']))['color']
      expect(await color(other.locator('.q-vb-count')), 'at rest').toBe(ink2)
      expect(await color(picked.locator('.q-vb-count')), 'picked').toBe(await color(picked))
      await other.hover()
      expect(await color(other.locator('.q-vb-count')), 'under the pointer').toBe(await color(other))
      for (const row of await page.locator('.q-vb-cat').all()) {
        // The name's own words, not its box, which a flex row may stretch.
        const gap = await row.evaluate((element) => {
          const range = document.createRange()
          range.selectNodeContents(element.querySelector('.q-vb-name')!)

          return element.querySelector('.q-vb-count')!.getBoundingClientRect().left - range.getBoundingClientRect().right
        })
        expect(gap, await row.innerText()).toBeGreaterThanOrEqual(24)
      }
    })

    test('the rows start 8px under the head rule (VT2), and the sort arrow is 8px from its word (VT4)', async ({ page }) => {
      await openVault(page, skin, 'ready')
      await page.locator('.q-vb-cat', { hasText: 'Books' }).click()
      await page.locator('.q-vb-row').first().waitFor()
      await page.mouse.move(0, 0)
      const head = await box(page.locator('.q-vb-headrow'))
      const row = await box(page.locator('.q-vb-row').first())
      expect(row.y - (head.y + head.height), 'head rule to the first row').toBe(8)
      const sorted = page.locator('.q-vb-colhead').first()
      const label = await box(sorted.locator('.q-vb-collabel'))
      const arrow = await box(sorted.locator('.q-vb-arrow'))
      expect(arrow.x - (label.x + label.width), 'a name column: the arrow after the word').toBe(8)
      await page.locator('.q-vb-colhead.number .q-vb-sort').first().click()
      await page.mouse.move(0, 0)
      const number = page.locator('.q-vb-colhead.number', { has: page.locator('.q-vb-arrow') }).first()
      const nLabel = await box(number.locator('.q-vb-collabel'))
      const nArrow = await box(number.locator('.q-vb-arrow'))
      expect(nLabel.x - (nArrow.x + nArrow.width), 'a number column: the arrow before the word').toBe(8)
    })

    for (const phase of ['ready', 'loading', 'out'] as const) {
      test(`${phase}: the headline is 16px on 24px lines in the two-band fill (X-018), the words under it 8px below and capped at 960px, ink2 (VT3, VT4)`, async ({ page }) => {
        await openVault(page, skin, phase)
        const ink2 = css(await token(page, '--zx-ink2'))
        const title = page.locator('.q-vb-empty-title')
        const line = page.locator('.q-vb-empty-line')
        expect(await style(title, ['font-size', 'line-height', 'font-weight', 'color'])).toEqual({ 'font-size': '16px', 'line-height': '24px', 'font-weight': '400', color: 'rgba(0, 0, 0, 0)' })
        expect((await style(title, ['background-image']))['background-image']).toContain('linear-gradient')
        expect(await style(line, ['font-size', 'line-height', 'max-width', 'color'])).toEqual({ 'font-size': '16px', 'line-height': '24px', 'max-width': '960px', color: ink2 })
        const t = await box(title)
        const l = await box(line)
        expect(l.y - (t.y + t.height), 'headline to its words').toBe(8)
      })
    }
  })
}

/** X-055: the column stays as wide as it was (the 16px its words moved pay for the wider gap), and no name is cut. German's is as narrow as English's since the column says "Dokus" (BL-264). */
for (const [language, width] of [['en', 266], ['de', 266], ['ru', undefined]] as const) {
  test(`with the theme exzed in ${language}: the category column ${width ? `is ${width}px wide` : 'cuts no name'} (X-055)`, async ({ page }) => {
    await openVault(page, 'exzed-1d', 'ready', language)
    if (width) expect((await box(page.locator('.q-vb-column'))).width).toBe(width)
    const cut = await page.locator('.q-vb-name').evaluateAll((all) => all.filter((name) => name.scrollWidth > name.clientWidth).map((name) => name.textContent))
    expect(cut).toEqual([])
  })
}

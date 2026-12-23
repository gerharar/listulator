import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

const text = q.list.itemActions

/**
 * eX-Zed's item notes card (ⓘ) against the List-Popovers board (57.12g: LS5), on the real screen, in both engines and all six skins. **The card is 480px with 16px of padding and 16px between its
 * parts; the item's title is 16px on 24px lines in `ink`, plain; the rules (under the title and between the two notes) are 2px `frame`, never a 1px hairline; the kickers are `lab`, 8px over their
 * note, which is 16px on 24px lines in `ink`; the ✎ on "Your note" is a 32x32 button in `ctl` drawn as the row's pixel pencil, the highlight on hover.** Quantum is not touched.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

async function openCard(page: Page, skin: string) {
  const title = `e2e info card ${skin} ${Date.now()} ${Math.random().toString(36).slice(2, 8)}`
  const yaml = ['title: ' + title, 'category: movie', 'items:', '  - { title: "Heat", minutes: 170, notes: "A note from the curator, long enough to wrap onto a second line of the card, as a real one would." }', '  - { title: "Ronin", minutes: 120 }', ''].join('\n')
  const made = await page.request.post('/api/lists/from-file', { data: { yaml } })
  expect(made.status()).toBe(201)
  const id = (await made.json()).id as string
  const { items } = await (await page.request.get(`/api/lists/${id}`)).json()
  const heat = items.find((item: { title: string }) => item.title === 'Heat')
  await page.request.patch(`/api/lists/${id}/items/${heat.id}`, { data: { userNote: 'My own note.\nA second line.' } })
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
  await page.locator('.q-item', { hasText: 'Heat' }).hover()
  await page.getByRole('button', { name: text.noteFor(text.notes, 'Heat') }).click()
  await page.locator('.q-pop .q-info').waitFor()
  await expect(page.locator('.q-pop').first()).toHaveCSS('opacity', '1')
  await page.mouse.move(0, 0)

  return id
}

const token = (page: Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), name)
const rgb = (hex: string) => `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`

for (const skin of SKINS) {
  test(`${skin}: the notes card is 480px with 16px padding and gaps, plain 16px/24px text in ink, 2px frame rules, lab kickers 8px over their note (LS5)`, async ({ page }) => {
    const id = await openCard(page, skin)
    try {
      const [ink, frame, lab] = (await Promise.all(['--zx-ink', '--zx-frame', '--zx-lab'].map((n) => token(page, n)))).map(rgb)
      const read = await page.evaluate(() => {
        const r = (e: Element) => e.getBoundingClientRect()
        const s = (e: Element) => getComputedStyle(e)
        const pop = document.querySelector('.q-pop')!
        const info = pop.querySelector('.q-info')!
        const kids = [...info.children]
        const kickers = [...info.querySelectorAll('.q-kicker')]
        const texts = [...info.querySelectorAll('.q-info-text')]
        const head = info.querySelector('.q-info-head')!

        return {
          pop: { width: r(pop).width, padding: [s(pop).paddingTop, s(pop).paddingRight, s(pop).paddingBottom, s(pop).paddingLeft] },
          gap: s(info).rowGap,
          title: { size: s(info.querySelector('.q-info-title')!).fontSize, weight: s(info.querySelector('.q-info-title')!).fontWeight, line: s(info.querySelector('.q-info-title')!).lineHeight, color: s(info.querySelector('.q-info-title')!).color },
          texts: texts.map((t) => ({ size: s(t).fontSize, weight: s(t).fontWeight, line: s(t).lineHeight, color: s(t).color })),
          rules: [...info.querySelectorAll('hr')].map((h) => ({ height: r(h).height, border: s(h).borderTopWidth, bg: s(h).backgroundColor, inset: [r(h).left - r(pop).left, r(pop).right - r(h).right] })),
          kickers: kickers.map((k) => ({ size: s(k).fontSize, line: s(k).lineHeight, color: s(k).color })),
          // The kicker (or the "Your note" head) to its note.
          curatorGap: r(texts[0]!).top - r(kickers[0]!).bottom,
          yourGap: r(texts[1]!).top - r(head).bottom,
          order: kids.map((k) => (k.tagName === 'HR' ? 'hr' : k.className)),
        }
      })
      expect(read.pop.width, 'the card is 480px').toBe(480)
      expect(read.pop.padding, '16px of padding').toEqual(['16px', '16px', '16px', '16px'])
      expect(read.gap, 'the parts are 16px apart').toBe('16px')
      expect(read.title, 'the title is plain 16px on 24px lines in ink').toEqual({ size: '16px', weight: '400', line: '24px', color: ink })
      for (const t of read.texts) expect(t, 'a note is 16px on 24px lines in ink').toEqual({ size: '16px', weight: '400', line: '24px', color: ink })
      expect(read.rules.length, 'a rule under the title and one between the notes').toBe(2)
      for (const rule of read.rules) expect(rule, 'a rule is a 2px frame line, no hairline, inset 16px + the 2px border each side like the one under the title (D66)').toEqual({ height: 2, border: '0px', bg: frame, inset: [18, 18] })
      for (const k of read.kickers) expect(k, 'a kicker is 16px on a 16px line in lab').toEqual({ size: '16px', line: '16px', color: lab })
      expect(read.curatorGap, 'the curator’s note is 8px under its kicker').toBe(8)
      expect(read.yourGap, 'your note is 8px under its head').toBe(8)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })

  test(`${skin}: the ✎ on Your note is a 32x32 ctl button drawn as the row's pixel pencil, the highlight on hover (LS5)`, async ({ page }) => {
    const id = await openCard(page, skin)
    try {
      const [ctl, acc, accInk] = (await Promise.all(['--zx-ctl', '--zx-acc', '--zx-acc-ink'].map((n) => token(page, n)))).map(rgb)
      const pencil = page.locator('.q-info-head .q-icon-btn')
      const b = (await pencil.boundingBox())!
      expect([b.width, b.height], 'the button is 32x32').toEqual([32, 32])
      const rest = await pencil.evaluate((el) => {
        const s = getComputedStyle(el)
        const before = getComputedStyle(el, '::before')

        return { color: s.color, bg: s.backgroundColor, svg: getComputedStyle(el.querySelector('svg')!).display, mask: before.maskImage || before.webkitMaskImage, size: [before.width, before.height] }
      })
      expect(rest.color, 'ctl at rest').toBe(ctl)
      expect(rest.svg, 'the stock icon is not drawn').toBe('none')
      expect(rest.mask, 'the pixel pencil is a mask').toContain('url(')
      expect(rest.size, 'the drawing is 16px').toEqual(['16px', '16px'])
      await pencil.hover()
      const hover = await pencil.evaluate((el) => ({ color: getComputedStyle(el).color, bg: getComputedStyle(el).backgroundColor }))
      expect(hover, 'hovered: the highlight').toEqual({ color: accInk, bg: acc })
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

import { expect, test, type Locator, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * eX-Zed's Mega best-bet group, the "end of first 20" block and the "preview unavailable" line against the NewList-Search board (57.12n: NL11 to NL14), on the real screen, in both engines and
 * all six skins. **The group (a result row and, open, its lists) is closed by a 4px checker band, 8px under the row (16px under an open block, whose own 8px margin comes first) and 16px above
 * what follows; an open block is `padding:0 16px 8px` under a 2px rule on its left, its lists 8px apart from top and bottom with 16px between a list and its 40px [Open], the title and the dim
 * line 16px on 24px lines 8px apart, no line between lists, [See all] 8px under the last (NL11); the group's icon is the board's 16px pixel icon in `ink` (NL12); the stop block is a 2px `ink` rule
 * 16px above and 16px over its parts, 12px apart, a 16px `lab` caption, a 16px dim note on 24px lines and two 40px buttons (NL13); the "preview unavailable" line is a 16px pixel (!) and the
 * sentence in `ink2` (57.12n drew it `ctl`; D66, 2026-11-29: it only informs), 8px apart (NL14).** Quantum is not touched.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

const results = [
  { externalRef: 'mega-spec-1', title: 'Spec source one', detail: 'Group · XX', itemCount: 5, description: 'One.' },
  { externalRef: 'mega-spec-2', title: 'Spec source two', detail: 'Group · YY', itemCount: 7, description: 'Two.' },
  { externalRef: 'mega-spec-3', title: 'Spec source three', detail: 'Group · ZZ', itemCount: 9, description: 'Three.' },
]
const megaLists = [
  { externalRef: 'canonical:lists/mega/spec-1.yaml', title: 'Spec saga complete', itemCount: 34, description: 'Every film, in story order' },
  { externalRef: 'canonical:lists/mega/spec-2.yaml', title: 'Spec saga animated', itemCount: 12, description: 'The animated ones' },
  { externalRef: 'canonical:lists/mega/spec-3.yaml', title: 'Spec saga extras', itemCount: 4, description: 'The rest' },
]

async function open(page: Page, skin: string, { hasMore = false, previewable = true, theme = 'exzed' } = {}) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
    } catch {
      return
    }
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: skin }))
  if (!previewable) {
    await page.route('**/api/media-types', async (route) => {
      const response = await route.fetch()
      const types = (await response.json()) as Array<{ key: string; previewable?: boolean }>
      for (const type of types) if (type.key === 'music') type.previewable = false
      await route.fulfill({ json: types })
    })
  }
  await page.route('**/api/media-types/music/search**', (route) => route.fulfill({ json: { sources: results, ...(hasMore ? { hasMore: true, total: 30 } : {}) } }))
  await page.route('**/api/media-types/mega/search**', (route) => route.fulfill({ json: { sources: megaLists } }))
  await page.route('**/api/media-types/music/expansion**', (route) => route.fulfill({ json: { itemCount: 5 } }))
  await page.goto('/')
  await page.getByRole('button', { name: q.home.newList }).click()
  await page.locator('.q-tile', { hasText: /^Music/ }).click()
  await page.getByLabel(q.search.queryLabel('MusicBrainz'), { exact: true }).fill('spec')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.locator('.q-result').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

const style = (locator: Locator, props: string[]) => locator.evaluate((element, names) => Object.fromEntries(names.map((name) => [name, getComputedStyle(element).getPropertyValue(name)])), props)
const token = (page: Page, name: string) =>
  page.evaluate((n) => {
    const probe = document.createElement('i')
    probe.style.color = `var(${n})`
    document.body.append(probe)
    const colour = getComputedStyle(probe).color
    probe.remove()

    return colour
  }, name)
const near = (actual: number, expected: number, what: string) => expect(Math.abs(actual - expected), `${what}: ${actual} against ${expected}`).toBeLessThanOrEqual(0.75)
const box = async (locator: Locator) => (await locator.boundingBox())!

for (const skin of SKINS) {
  test(`${skin}: a closed Mega group is closed by a 4px checker band, 8px under its row and 16px above the first result (NL11)`, async ({ page }) => {
    await open(page, skin)
    const row = await box(page.locator('.q-hint'))
    const first = await box(page.locator('.q-result:not(.q-hint)').first())
    near(first.y - (row.y + row.height), 28, 'the row to the first result (8px, the 4px band, 16px)')
    const band = await page.locator('.q-hint-group').evaluate((node) => {
      const after = getComputedStyle(node, '::after')

      return { height: after.height, image: after.backgroundImage, size: after.backgroundSize, padTop: after.paddingTop, padBottom: after.paddingBottom, clip: after.backgroundClip }
    })
    expect(band.height, 'the band is 4px high').toBe('4px')
    expect([band.padTop, band.padBottom], '8px above and 16px below').toEqual(['8px', '16px'])
    expect(band.image, 'a 2px checker').toContain('repeating-conic-gradient')
    expect(band.size, 'in 4px cells').toBe('4px 4px')
    expect(band.clip, 'drawn in the 4px, not in the space round it').toBe('content-box')
  })

  test(`${skin}: an open Mega group has an indented block with lists 8px apart, no line between them, 40px [Open] and [See all] 8px under the last (NL11)`, async ({ page }) => {
    await open(page, skin)
    await page.locator('.q-hint').click()
    const more = page.locator('.q-hint-more')
    await more.waitFor()
    const [ink, ink2, frame] = await Promise.all([token(page, '--zx-ink'), token(page, '--zx-ink2'), token(page, '--zx-frame')])

    expect(await style(more, ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-left', 'margin-bottom', 'border-left-width', 'border-left-color'])).toEqual({
      'padding-top': '0px',
      'padding-right': '16px',
      'padding-bottom': '8px',
      'padding-left': '16px',
      'margin-left': '32px',
      'margin-bottom': '8px',
      'border-left-width': '2px',
      'border-left-color': frame,
    })
    const lists = page.locator('.q-hint-list')
    for (const list of await lists.all()) {
      expect(await style(list, ['padding-top', 'padding-bottom', 'column-gap', 'border-top-width', 'align-items'])).toEqual({ 'padding-top': '8px', 'padding-bottom': '8px', 'column-gap': '16px', 'border-top-width': '0px', 'align-items': 'center' })
      expect(await style(list.locator('.info'), ['display', 'flex-direction', 'row-gap'])).toEqual({ display: 'flex', 'flex-direction': 'column', 'row-gap': '8px' })
      expect(await style(list.locator('.title'), ['font-size', 'font-weight', 'line-height', 'color'])).toEqual({ 'font-size': '16px', 'font-weight': '400', 'line-height': '24px', color: ink })
      expect(await style(list.locator('.sub'), ['font-size', 'font-weight', 'line-height', 'color', 'margin-top'])).toEqual({ 'font-size': '16px', 'font-weight': '400', 'line-height': '24px', color: ink2, 'margin-top': '0px' })
      expect((await box(list.locator('.q-btn'))).height, '[Open] is a 40px button').toBe(40)
    }
    const [one, two] = [await box(lists.nth(0)), await box(lists.nth(1))]
    near(two.y - (one.y + one.height), 0, 'one list to the next: their own 8px and 8px, no line')

    const all = page.locator('.q-hint-all')
    expect(await style(all, ['padding-top', 'border-top-width'])).toEqual({ 'padding-top': '8px', 'border-top-width': '0px' })
    expect((await box(all.locator('.q-btn'))).height, '[See all] is a 40px button').toBe(40)
  })

  test(`${skin}: an open Mega group's band is 16px under its block (NL11)`, async ({ page }) => {
    await open(page, skin)
    await page.locator('.q-hint').click()
    const more = await box(page.locator('.q-hint-more'))
    const first = await box(page.locator('.q-result:not(.q-hint)').first())
    near(first.y - (more.y + more.height), 36, 'the block to the first result (its 8px margin, 8px, the 4px band, 16px)')
  })

  test(`${skin}: the group's icon is the board's 16px pixel icon in ink, 8px before its title (NL12)`, async ({ page }) => {
    await open(page, skin)
    const icon = page.locator('.q-hint-icon')
    const ink = await token(page, '--zx-ink')
    const at = await icon.evaluate((node) => {
      const style = getComputedStyle(node)
      const next = node.nextElementSibling!.getBoundingClientRect()
      const own = node.getBoundingClientRect()

      return {
        size: [own.width, own.height],
        background: style.backgroundColor,
        stroke: style.stroke,
        mask: style.webkitMaskImage || style.maskImage,
        inner: [...node.children].map((child) => getComputedStyle(child).display),
        toTitle: next.left - own.right,
      }
    })

    expect(at.size, 'a 16px icon').toEqual([16, 16])
    expect(at.background, 'in ink').toBe(ink)
    expect(at.mask, 'drawn from a pixel mask, not a stroke').toContain('svg+xml')
    expect(at.stroke, 'no stroke of its own: the sweep names a stroked svg a line icon (D46)').toBe('none')
    expect(at.inner.every((display) => display === 'none'), 'the stock drawing is hidden').toBe(true)
    near(at.toTitle, 8, 'the icon to the title')
    expect(await page.locator('.q-hint .title').evaluate((node) => getComputedStyle(node).fontWeight), 'the title is regular, as the board draws it').toBe('400')
  })

  test(`${skin}: the "end of first 20" block is a 2px ink rule 16px above and 16px over its parts, 12px apart, a 16px lab caption, a dim note and two 40px buttons (NL13)`, async ({ page }) => {
    await open(page, skin, { hasMore: true })
    const stop = page.locator('.q-search-stop')
    await stop.waitFor()
    const [ink, ink2, lab] = await Promise.all([token(page, '--zx-ink'), token(page, '--zx-ink2'), token(page, '--zx-lab')])

    expect(await style(stop, ['border-top-width', 'border-top-style', 'border-top-color', 'margin-top', 'padding-top', 'padding-left', 'row-gap', 'align-items', 'line-height'])).toEqual({
      'border-top-width': '2px',
      'border-top-style': 'solid',
      'border-top-color': ink,
      'margin-top': '16px',
      'padding-top': '16px',
      'padding-left': '0px',
      'row-gap': '12px',
      'align-items': 'flex-start',
      'line-height': '24px',
    })
    const caption = await style(page.locator('.q-search-stop-caption'), ['font-size', 'font-weight', 'line-height', 'letter-spacing', 'color'])
    expect(caption['letter-spacing'], 'no letter-spacing').toMatch(/^(0px|normal)$/)
    expect({ ...caption, 'letter-spacing': '' }).toEqual({ 'font-size': '16px', 'font-weight': '400', 'line-height': '24px', 'letter-spacing': '', color: lab })
    expect(await style(page.locator('.q-search-stop-note'), ['font-size', 'font-weight', 'line-height', 'color'])).toEqual({ 'font-size': '16px', 'font-weight': '400', 'line-height': '24px', color: ink2 })
    const buttons = page.locator('.q-search-stop-actions .q-btn')
    const [a, b] = [await box(buttons.nth(0)), await box(buttons.nth(1))]
    expect([a.height, b.height], 'two 40px buttons').toEqual([40, 40])
    near(b.x - (a.x + a.width), 8, 'between the buttons')
    const last = await box(page.locator('.q-result').last())
    near((await box(stop)).y - (last.y + last.height), 16, 'the last row to the rule')
  })

  test(`${skin}: the "preview unavailable" line is a 16px pixel (!) and the sentence in ink2, 8px apart (NL14)`, async ({ page }) => {
    await open(page, skin, { previewable: false })
    await page.locator('.q-result:not(.q-hint)').first().click()
    const line = page.locator('.q-result-more .unavailable')
    await line.waitFor()
    const ink2 = await token(page, '--zx-ink2')

    expect(await style(line, ['display', 'align-items', 'column-gap', 'color', 'font-size', 'line-height'])).toEqual({ display: 'flex', 'align-items': 'center', 'column-gap': '8px', color: ink2, 'font-size': '16px', 'line-height': '24px' })
    const mark = await line.evaluate((node) => {
      const before = getComputedStyle(node, '::before')

      return { size: [before.width, before.height], mask: before.webkitMaskImage || before.maskImage, background: before.backgroundColor }
    })
    expect(mark.size, 'a 16px mark').toEqual(['16px', '16px'])
    expect(mark.mask, 'a pixel mask').toContain('svg+xml')
    expect(mark.background, 'in the sentence’s colour').toBe(ink2)
  })
}

test('under Quantum the Mega group’s wrapper takes no part in the layout: no band, no box (NL11)', async ({ page }) => {
  await open(page, 'exzed-1d', { theme: 'quantum' })
  const at = await page.locator('.q-hint-group').evaluate((node) => ({ display: getComputedStyle(node).display, band: getComputedStyle(node, '::after').content }))

  expect(at.display).toBe('contents')
  expect(at.band, 'Quantum draws no band').toBe('none')
})

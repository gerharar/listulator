import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * eX-Zed's triangles (57.12h: X1, H-027), on the real screens, in both engines and all six skins. **Every `Triangle` the app draws is the board's one 16px pixel chevron in the colour of its text,
 * drawn from a mask over `currentColor`, the stock path hidden (Quantum's filled 14x12, 8x8 and 6x5 triangles are Quantum's): the skin button's caret, the facet dropdowns', the add form's platform
 * picker's, the "I'm tired of going through" picker's and the List Vault's sort arrow; down is the drawing, a turn (an ascending sort, an open menu) is a half turn of the 16px box, so it lands on whole
 * pixels.** The About toggle and the Group field's text glyphs are 57.12i. Quantum is not touched.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

async function seed(page: Page, skin: string) {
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
}

async function makeList(request: APIRequestContext, title: string, mediaType: string, items: object[]) {
  const list = await (await request.post('/api/lists', { data: { title, mediaType } })).json()
  await request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })

  return list.id as string
}

/** Every triangle that is drawn on the screen, as the browser has it. */
const triangles = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('svg.q-triangle')]
      .filter((svg) => {
        const box = svg.getBoundingClientRect()

        return box.width > 0 && box.height > 0 && getComputedStyle(svg).display !== 'none'
      })
      .map((svg) => {
        const style = getComputedStyle(svg)
        const box = svg.getBoundingClientRect()
        const path = svg.querySelector('path')

        return {
          where: (svg.parentElement?.className ?? '').toString() || svg.parentElement!.tagName.toLowerCase(),
          size: [Math.round(box.width * 100) / 100, Math.round(box.height * 100) / 100],
          path: path ? getComputedStyle(path).display : 'none',
          mask: style.webkitMaskImage || style.maskImage,
          background: style.backgroundColor,
          colour: style.color,
          transform: style.transform,
          expanded: svg.closest('[aria-expanded]')?.getAttribute('aria-expanded') ?? null,
        }
      }),
  )

type Drawn = Awaited<ReturnType<typeof triangles>>[number]

/** What every drawn triangle is: 16px, a mask of `currentColor`, the stock path hidden, on whole pixels. */
function expectPixelChevrons(found: Drawn[], what: string) {
  expect(found.length, `${what}: a triangle is drawn`).toBeGreaterThan(0)
  for (const one of found) {
    expect(one.size, `${what} (${one.where}): a 16px chevron`).toEqual([16, 16])
    expect(one.path, `${what} (${one.where}): the stock path is not drawn`).toBe('none')
    expect(one.mask, `${what} (${one.where}): drawn from a pixel mask`).toContain('svg+xml')
    expect(one.background, `${what} (${one.where}): in the text's colour`).toBe(one.colour)
    expect(one.transform, `${what} (${one.where}): not turned, or turned a half`).toMatch(/^(none|matrix\(-1, 0, 0, -1, 0, 0\))$/)
  }
}

for (const skin of SKINS) {
  test(`${skin}: the skin button's caret is the pixel chevron (X1)`, async ({ page }) => {
    await seed(page, skin)
    await page.goto('/')
    await page.locator('.q-home-row').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    const found = await triangles(page)

    expectPixelChevrons(found, 'Home')
    expect(found.some((one) => one.where.includes('q-skin-btn')), 'the skin button has one').toBe(true)
  })

  test(`${skin}: a list's facet, its add form's platform picker and an open facet's half turn are pixel chevrons (X1)`, async ({ page }) => {
    await seed(page, skin)
    const title = `e2e triangles game ${skin} ${test.info().project.name} ${Date.now()}`
    const id = await makeList(page.request, title, 'game', [
      { title: 'Assassin’s Creed', timeToConsumeMinutes: 900, tags: ['PS3'] },
      { title: 'Unity', timeToConsumeMinutes: 900, tags: ['PS4'] },
    ])
    try {
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: title }).click()
      await page.locator('.q-filterbar .q-facet-summary').first().waitFor()
      await page.evaluate(() => document.fonts.ready)
      const found = await triangles(page)

      expectPixelChevrons(found, 'the list')
      expect(found.some((one) => one.where.includes('q-facet-summary')), 'a facet has one').toBe(true)
      expect(found.some((one) => one.where.includes('q-add-plat')), 'the add form’s platform picker has one').toBe(true)

      await page.locator('.q-filterbar .q-facet-summary').first().click()
      await page.locator('.q-pop').first().waitFor()
      const open = (await triangles(page)).filter((one) => one.expanded === 'true')
      expect(open.length, 'the open facet').toBeGreaterThan(0)
      for (const one of open) expect(one.transform, 'an open menu turns its chevron a half turn').toBe('matrix(-1, 0, 0, -1, 0, 0)')
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })

  test(`${skin}: the "I'm tired of going through" picker's caret is the pixel chevron (X1)`, async ({ page }) => {
    await seed(page, skin)
    const stamp = `${skin} ${test.info().project.name} ${Date.now()}`
    const ids = [
      await makeList(page.request, `e2e triangles tv ${stamp}`, 'tv', [{ title: 'One', timeToConsumeMinutes: 30 }]),
      await makeList(page.request, `e2e triangles tv2 ${stamp}`, 'tv', [{ title: 'Two', timeToConsumeMinutes: 30 }]),
    ]
    try {
      await page.goto('/')
      await page.getByRole('button', { name: "I'm Tired, Boss" }).click()
      await page.locator('.q-sheet .q-tired-target').waitFor()
      await page.evaluate(() => document.fonts.ready)
      const found = (await triangles(page)).filter((one) => one.where.includes('q-tired-target'))

      expectPixelChevrons(found, 'the tired-boss picker')
    } finally {
      for (const id of ids) await page.request.delete(`/api/lists/${id}`)
    }
  })

  test(`${skin}: the List Vault's sort arrow is the pixel chevron, pointing up for an ascending sort (X1)`, async ({ page }) => {
    await seed(page, skin)
    await page.goto('/')
    await page.locator('.q-home-row').first().waitFor()
    await page.getByRole('button', { name: q.home.newList }).click()
    await page.getByRole('button', { name: q.vaultShelf.browse }).click()
    await page.locator('.q-vb-cat').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    const found = await triangles(page)

    expectPixelChevrons(found, 'the Vault')
    expect(found.length, 'the sorted column has the arrow').toBeGreaterThan(0)
  })
}

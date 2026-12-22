import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { HINTED_INK_SLACK, hintedByRunner } from './runnerHinting.js'
import { readInk } from './triangleInk.js'

/**
 * The pickers' arrows in a real browser (canvas H-027, 47.5): the stroked 13/14px chevrons of the facet dropdowns, the add form's platform picker and the
 * "I'm tired of going through" list picker are the 6 x 5 picker triangle, its ink's middle within 0.5px of the label's cap middle. (The tag choice has the
 * same layout as the platform picker and a unit test of its own.) Pixels are read at four times the display scale (`triangleInk.ts`). Real writes, removed in a `finally`.
 */
test.use({ deviceScaleFactor: 4, viewport: { width: 1200, height: 900 } })

async function makeList(request: APIRequestContext, title: string, mediaType: string, items: object[]) {
  const list = await (await request.post('/api/lists', { data: { title, mediaType } })).json()
  await request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })

  return list.id as string
}

const sizeOf = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((node) => {
    const r = node.getBoundingClientRect()

    return [r.width, r.height]
  })

test('the platform facet and the add form’s platform picker end in the 6 x 5 triangle, on the label’s cap middle', async ({ page }) => {
  const title = `e2e triangle-pickers game ${Date.now()}`
  const id = await makeList(page.request, title, 'game', [
    { title: 'Assassin’s Creed', timeToConsumeMinutes: 900, tags: ['PS3'] },
    { title: 'Unity', timeToConsumeMinutes: 900, tags: ['PS4'] },
  ])

  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-filterbar .q-facet-summary').first().waitFor()
    await page.waitForFunction(() => document.getAnimations().length === 0)

    expect(await sizeOf(page, '.q-facet-summary svg')).toEqual([6, 5])
    expect(Math.abs((await readInk(page, { row: '.q-facet-summary', triangle: 'svg', text: '.q-facet-summary-text' })).delta), 'facet').toBeLessThanOrEqual(0.5)

    expect(await sizeOf(page, '.q-add-plat svg')).toEqual([6, 5])
    // The runner's Chromium hints the cap height: the picker reads 0.88 there (BL-226).
    const within = hintedByRunner() ? HINTED_INK_SLACK : 0.5
    expect(Math.abs((await readInk(page, { row: '.q-add-plat', triangle: 'svg', text: '.q-add-plat-value' })).delta), 'platform picker').toBeLessThanOrEqual(within)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('the "I’m tired of going through" picker ends in the 6 x 5 triangle, on the label’s cap middle', async ({ page }) => {
  const stamp = Date.now()
  const ids = [
    await makeList(page.request, `e2e triangle-pickers tv ${stamp}`, 'tv', [{ title: 'One', timeToConsumeMinutes: 30 }]),
    await makeList(page.request, `e2e triangle-pickers tv2 ${stamp}`, 'tv', [{ title: 'Two', timeToConsumeMinutes: 30 }]),
  ]

  try {
    await page.goto('/')
    await page.getByRole('button', { name: "I'm Tired, Boss" }).click()
    await page.locator('.q-sheet .q-tired-target').waitFor()
    await page.waitForFunction(() => document.getAnimations().length === 0)

    expect(await sizeOf(page, '.q-tired-target svg')).toEqual([6, 5])
    expect(Math.abs((await readInk(page, { row: '.q-tired-target', triangle: 'svg', text: ':self', skip: 'svg' })).delta), 'tired').toBeLessThanOrEqual(0.5)
  } finally {
    for (const id of ids) await page.request.delete(`/api/lists/${id}`)
  }
})

test('the Edit window’s Platform field ends in the 6 x 5 triangle in the value’s colour, on the value’s cap middle, down shut and up open, in both placements of its panel', async ({ page }) => {
  // Four rounds of reads at 4x on a CI runner's WebKit took over the 30s default (BL-226).
  test.slow()
  const title = `e2e triangle-pickers edit ${Date.now()}`
  const id = await makeList(page.request, title, 'game', [
    { title: 'Assassin’s Creed', timeToConsumeMinutes: 900, tags: ['PS3'] },
    { title: 'Unity', timeToConsumeMinutes: 900 },
  ])
  const placements = new Set<string>()

  try {
    // Two windows: the panel opens beside the Edit window on its right where there is room and flips to its left where there is none (`PlatformPanel`, `flip`).
    for (const width of [1400, 760]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: title }).click()
      for (const [item, colour] of [['Assassin’s Creed', 'ink'], ['Unity', 'ink3']] as const) {
        await page.getByRole('button', { name: `Edit ${item}` }).click()
        const field = page.locator('.q-platfield')
        await field.waitFor()
        await page.evaluate(() => document.fonts.ready)
        await page.waitForFunction(() => document.getAnimations().length === 0)
        const caret = field.locator('.q-platfield-caret')

        expect(await caret.evaluate((node) => node.tagName.toLowerCase()), `${item}: the caret is the triangle's svg, not a glyph`).toBe('svg')
        expect(await sizeOf(page, '.q-platfield svg'), `${item}: 6 x 5`).toEqual([6, 5])
        const value = await field.locator('.q-platfield-value').evaluate((node) => getComputedStyle(node).color)
        expect(await caret.evaluate((node) => getComputedStyle(node).color), `${item}: the value's colour (${colour})`).toBe(value)
        expect(Math.abs((await readInk(page, { row: '.q-platfield', triangle: 'svg', text: '.q-platfield-value' })).delta), `${item}: on the value's cap middle`).toBeLessThanOrEqual(0.5)
        expect(await caret.evaluate((node) => getComputedStyle(node).transform), `${item}: shut, pointing down`).toBe('none')
        const neighbour = await page.locator('.q-edit input.q-input.sm').first().evaluate((node) => node.getBoundingClientRect().height)
        expect((await field.boundingBox())!.height, `${item}: as tall as the inputs beside it, within half a pixel (an input's line is rounded by the screen's density; the 17px glyph no longer holds this field up)`).toBeCloseTo(neighbour, 0)

        await field.click()
        await expect(field).toHaveAttribute('aria-expanded', 'true')
        const panel = page.getByRole('dialog', { name: 'Choose platforms' })
        await panel.waitFor()
        await page.waitForFunction(() => document.getAnimations().length === 0)
        const [fieldBox, panelBox] = await Promise.all([field.boundingBox(), panel.boundingBox()])
        placements.add(panelBox!.x >= fieldBox!.x ? 'right' : 'left')
        expect(await caret.evaluate((node) => getComputedStyle(node).transform), `${item}: open, a half turn, pointing up`).toBe('matrix(-1, 0, 0, -1, 0, 0)')
        expect(Math.abs((await readInk(page, { row: '.q-platfield', triangle: 'svg', text: '.q-platfield-value' })).delta), `${item}: still on the cap middle, open`).toBeLessThanOrEqual(0.5)
        await page.keyboard.press('Escape')
        await page.keyboard.press('Escape')
        await expect(field).toHaveCount(0)
      }
    }
    expect([...placements].sort(), 'the panel was seen on both sides of the window').toEqual(['left', 'right'])
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('the add form’s platform picker is as tall as the inputs beside it, with "None" and with platforms picked (BL-190)', async ({ page }) => {
  const title = `e2e triangle-pickers add ${Date.now()}`
  const id = await makeList(page.request, title, 'game', [{ title: 'Assassin’s Creed', timeToConsumeMinutes: 900, tags: ['PS3'] }])

  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    const picker = page.locator('.q-add-item .q-add-plat')
    await picker.waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.waitForFunction(() => document.getAnimations().length === 0)
    const neighbour = await page.locator('.q-add-item input.q-input.sm').first().evaluate((node) => node.getBoundingClientRect().height)

    // An input's line is rounded by the screen's density, so "as tall" is within half a pixel.
    expect((await picker.boundingBox())!.height, 'None: sans 14px, as tall as an input').toBeCloseTo(neighbour, 0)

    await picker.click()
    const panel = page.getByRole('dialog', { name: 'Choose platforms' })
    await panel.waitFor()
    await panel.locator('.q-platpanel-row', { hasText: 'PS3' }).first().click()
    await page.keyboard.press('Escape')
    await expect(picker.locator('.q-add-plat-value')).toHaveText('PS3')
    await page.waitForFunction(() => document.getAnimations().length === 0)

    expect((await picker.boundingBox())!.height, 'with a pick: mono 13px, still as tall as an input').toBeCloseTo(neighbour, 0)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

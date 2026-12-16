import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * BL-204, design's X-020 Q1 and X-036 (`c-drag`): eX-Zed has no fade, so a carried row, or a carried group's head, is drawn through a 1px checker in its own colours on the paper. 1px, because the 2px one of
 * X-020 is the size of a font pixel and kept or dropped whole pixels; at 1px every glyph keeps half of itself wherever it sits. Nothing else is masked: not the rows around it, and not the one that holds the
 * drop line. Quantum keeps its fade and takes no mask.
 */
const EXZED = ['exzed-1d', 'exzed-1a', 'exzed-1l']

async function openList(page: Page, stored: Record<string, string>) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries({ reducedMotion: 'true', ...stored }))
  const title = `e2e carried row ${test.info().project.name} ${Date.now()} ${Math.random().toString(36).slice(2, 7)}`
  const { id } = (await (await page.request.post('/api/lists', { data: { title, mediaType: 'movie' } })).json()) as { id: string }
  const items = ['Heat', 'Ronin', 'Collateral'].map((name) => ({ title: name, timeToConsumeMinutes: 120, group: 'Main' }))
  await page.request.post(`/api/lists/${id}/items/import`, { data: { source: 'manual', items } })
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  const heat = page.locator('.q-item', { hasText: 'Heat' })
  await heat.waitFor()
  // The skin asked for is the skin on the page: eX-Zed draws a random one where none is stored.
  if (stored['exzedSkin']) await expect(page.locator('html')).toHaveAttribute('data-theme', stored['exzedSkin'])
  await page.evaluate(() => document.fonts.ready)

  return { id, heat, ronin: page.locator('.q-item', { hasText: 'Ronin' }), group: page.locator('.q-group', { hasText: 'Main' }) }
}

const look = (target: Locator) =>
  target.evaluate((element) => {
    const style = getComputedStyle(element)
    const image = style.getPropertyValue('mask-image') || style.getPropertyValue('-webkit-mask-image')

    return {
      dithered: image.includes('repeating-conic-gradient'),
      masked: image !== 'none' && image !== '',
      size: style.getPropertyValue('mask-size') || style.getPropertyValue('-webkit-mask-size'),
      opacity: style.opacity,
      ground: style.backgroundColor,
    }
  })

/**
 * How many pixels of `target` are drawn, i.e. differ from its own top left corner (the ground). An icon button is read `inset` to its 16px drawing: the list's rules run along a group head's button, and the
 * carried head dithers them too, which would count as the glyph.
 */
async function ink(page: Page, target: Locator, inset = 0) {
  const box = (await target.boundingBox())!
  const png = (await page.screenshot({ clip: { x: box.x + inset, y: box.y + inset, width: box.width - 2 * inset, height: box.height - 2 * inset } })).toString('base64')

  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data: pixels } = context.getImageData(0, 0, image.width, image.height)
    let drawn = 0
    for (let at = 0; at < pixels.length; at += 4) if ([0, 1, 2].some((channel) => Math.abs(pixels[at + channel]! - pixels[channel]!) > 64)) drawn += 1

    return drawn
  }, png)
}

/** A row button's drawing is 16px in its 32px box. */
const ICON = 8

/** Picks a row or a group up by its handle; `over` carries it to a place, `drop` brings it back and lets go, which moves nothing. */
async function pickUp(page: Page, handle: Locator) {
  const from = (await handle.boundingBox())!
  const [x, y] = [from.x + from.width / 2, from.y + from.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 200, y + 4, { steps: 6 })

  return {
    over: async (dy: number) => page.mouse.move(x + 200, y + dy, { steps: 6 }),
    drop: async () => {
      await page.mouse.move(x, y, { steps: 6 })
      await page.mouse.up()
    },
  }
}

const whole = { dithered: false, masked: false }
/** Carried: dithered at full strength, on the ground it had at rest (no hover block under the pointer that holds it). */
const carried = (rest: { ground: string }) => ({ dithered: true, masked: true, size: '2px 2px', opacity: '1', ground: rest.ground })

for (const skin of EXZED) {
  test(`eX-Zed, ${skin}: a carried row is dithered, and only it; the drop line and its row are whole`, async ({ page }) => {
    const { id, heat, ronin, group } = await openList(page, { theme: 'exzed', exzedSkin: skin })
    try {
      const rest = await look(heat)
      expect(rest, 'at rest').toMatchObject(whole)
      const glyphs = { 'the title': [heat.locator('.title'), 0], 'the ✎': [heat.locator('.q-icon-btn.row.edit'), ICON] } as const
      await page.mouse.move(0, 0)
      const drawn = new Map<string, number>()
      for (const [name, [glyph, inset]] of Object.entries(glyphs)) drawn.set(name, await ink(page, glyph, inset))

      const carry = await pickUp(page, heat.locator('.q-handle'))
      await carry.over(40)
      await expect(ronin.locator('.q-dropline')).toBeVisible()
      expect(await look(heat), 'the carried row').toEqual(carried(rest))
      expect(await look(ronin), 'the row with the drop line').toMatchObject(whole)
      for (const [name, [glyph, inset]] of Object.entries(glyphs)) {
        const share = (await ink(page, glyph, inset)) / drawn.get(name)!
        expect(share, `${name}: the share still drawn`).toBeGreaterThan(0.4)
        expect(share, `${name}: the share still drawn`).toBeLessThan(0.6)
      }
      expect(await look(ronin.locator('.q-dropline')), 'the drop line').toMatchObject(whole)
      expect(await look(group), 'its group’s head').toMatchObject(whole)
      await carry.drop()
      expect(await look(heat), 'put down').toMatchObject(whole)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })

  test(`eX-Zed, ${skin}: a carried group head is dithered too`, async ({ page }) => {
    const { id, group } = await openList(page, { theme: 'exzed', exzedSkin: skin })
    try {
      const rest = await look(group)
      expect(rest, 'at rest').toMatchObject(whole)
      await page.mouse.move(0, 0)
      const drawn = await ink(page, group.locator('.q-group-rename'), ICON)

      const carry = await pickUp(page, group.locator('.q-handle'))
      await expect(group).toHaveClass(/dragging/)
      expect(await look(group), 'the carried head').toEqual(carried(rest))
      const share = (await ink(page, group.locator('.q-group-rename'), ICON)) / drawn
      expect(share, 'the head’s ✎: the share still drawn').toBeGreaterThan(0.4)
      expect(share, 'the head’s ✎: the share still drawn').toBeLessThan(0.6)
      await carry.drop()
      expect(await look(group), 'put down').toMatchObject(whole)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

test('Quantum keeps its fade and takes no mask', async ({ page }) => {
  const { id, heat } = await openList(page, { theme: 'quantum', skin: 'dark-orange' })
  try {
    const carry = await pickUp(page, heat.locator('.q-handle'))
    await expect(heat).toHaveClass(/dragging/)
    expect(await look(heat)).toMatchObject({ ...whole, opacity: '0.4' })
    await carry.drop()
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

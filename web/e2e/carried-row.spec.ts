import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * BL-204, design's X-020 Q1 ("`c-drag` is the dither, option A", board `Drag-Options`): eX-Zed has no fade, so a carried row, or a carried group's head, is drawn through the 2px checker (every other
 * pixel) in its own colours on the paper. Nothing else is: not the rows around it, and not the one that holds the drop line. Quantum keeps its fade and takes no mask.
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
const carried = (rest: { ground: string }) => ({ dithered: true, masked: true, size: '4px 4px', opacity: '1', ground: rest.ground })

for (const skin of EXZED) {
  test(`eX-Zed, ${skin}: a carried row is dithered, and only it; the drop line and its row are whole`, async ({ page }) => {
    const { id, heat, ronin, group } = await openList(page, { theme: 'exzed', exzedSkin: skin })
    try {
      const rest = await look(heat)
      expect(rest, 'at rest').toMatchObject(whole)

      const carry = await pickUp(page, heat.locator('.q-handle'))
      await carry.over(40)
      await expect(ronin.locator('.q-dropline')).toBeVisible()
      expect(await look(heat), 'the carried row').toEqual(carried(rest))
      expect(await look(ronin), 'the row with the drop line').toMatchObject(whole)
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

      const carry = await pickUp(page, group.locator('.q-handle'))
      await expect(group).toHaveClass(/dragging/)
      expect(await look(group), 'the carried head').toEqual(carried(rest))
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

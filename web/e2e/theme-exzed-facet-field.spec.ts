import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * eX-Zed's facet dropdowns (57.12j: D65 answer 3, X-012; it reverses 51.3's chip look), on the real screen, in both engines and all six skins. **The button is a Field: a 40px box with a 2px `frame`
 * border on the `paper`, its label `ink` and its pixel chevron `ctl`, `0 8px` of padding; under the pointer it is the highlight block, picked it is the highlight block, and open an unpicked one is
 * lit with an `acc` border; it stops at 320px (20 characters) and the label is cut with an ellipsis. Its popover is 480px wide, its left edge on the button's left edge and its tail centred on the button,
 * and when there is no room to the right it is flipped to the button's right edge.** Quantum's chip and its 180px cap are as they were.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

async function seed(page: Page, skin: string, width: number, theme = 'exzed') {
  await page.setViewportSize({ width, height: 900 })
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
    } catch {
      return
    }
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: skin }))
}

async function makeList(request: APIRequestContext, title: string, mediaType: string, items: object[]) {
  const list = await (await request.post('/api/lists', { data: { title, mediaType } })).json()
  await request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })

  return list.id as string
}

/** One facet value whose name is longer than a 320px button holds in this font. A second pick is counted ("2 of 3", H-034), so the cap is reached by one long name, as it is meant to be. */
const LONG = ['Portuguese Brazilian European subtitled']
const gameItems = (tags: string[]) => tags.map((tag, n) => ({ title: `Game ${n}`, timeToConsumeMinutes: 60, group: 'Main', tags: [tag] }))
const musicItems = [['Album'], ['Mini'], ['Compilation'], ['Album', 'Live']].map((tags, n) => ({ title: `Track ${n}`, timeToConsumeMinutes: 4, group: 'Side', tags }))

async function openList(page: Page, id: string, title: string) {
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator('.q-filterbar .q-facet-summary').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  void id
}

const token = (page: Page, name: string) =>
  page.evaluate((n) => {
    const probe = document.createElement('i')
    probe.style.color = `var(${n})`
    document.body.append(probe)
    const colour = getComputedStyle(probe).color
    probe.remove()

    return colour
  }, name)
const near = (actual: number, expected: number, what: string, within = 0.75) => expect(Math.abs(actual - expected), `${what}: ${actual} against ${expected}`).toBeLessThanOrEqual(within)

const read = (page: Page) =>
  page.locator('.q-filterbar .q-facet-summary').first().evaluate((node) => {
    const style = getComputedStyle(node)
    const chevron = node.querySelector('svg')!
    const own = node.getBoundingClientRect()

    return {
      height: own.height,
      width: own.width,
      border: [style.borderTopWidth, style.borderTopStyle, style.borderTopColor],
      background: style.backgroundColor,
      colour: style.color,
      padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft],
      chevron: [chevron.getBoundingClientRect().width, getComputedStyle(chevron).color],
    }
  })

for (const skin of SKINS) {
  test(`${skin}: the facet button is a Field: 40px, a 2px frame on the paper, ink, a ctl chevron; the highlight under the pointer, and when picked; lit when open (D65 3)`, async ({ page }) => {
    await seed(page, skin, 1440)
    const title = `e2e facet field ${skin} ${test.info().project.name} ${Date.now()}`
    const id = await makeList(page.request, title, 'game', gameItems(['PS3', 'X360', 'PC']))
    try {
      await openList(page, id, title)
      const [frame, paper, ink, ctl, acc, hlBg, hlInk] = await Promise.all(['--zx-frame', '--zx-paper', '--zx-ink', '--zx-ctl', '--zx-acc', '--zx-hl-bg', '--zx-hl-ink'].map((n) => token(page, n)))
      const button = page.locator('.q-filterbar .q-facet-summary').first()

      await page.mouse.move(0, 0)
      const rest = await read(page)
      expect(rest.height, 'a 40px box').toBe(40)
      expect(rest.border, 'a 2px frame').toEqual(['2px', 'solid', frame])
      expect(rest.background, 'on the paper').toBe(paper)
      expect(rest.colour, 'the label is ink').toBe(ink)
      expect(rest.padding, '0 8px').toEqual(['0px', '8px', '0px', '8px'])
      expect(rest.chevron, 'a 16px chevron in ctl').toEqual([16, ctl])

      await button.hover()
      const lit = await read(page)
      expect([lit.background, lit.colour], 'under the pointer: the highlight block').toEqual([hlBg, hlInk])
      expect(lit.chevron[1], 'the chevron follows the ink').toBe(hlInk)

      await page.mouse.move(0, 0)
      await button.click()
      await page.locator('.q-pop').waitFor()
      await page.mouse.move(0, 0)
      const open = await read(page)
      expect(open.border[2], 'open: the border is lit (acc)').toBe(acc)
      expect([open.background, open.colour], 'open and unpicked: still the paper and ink').toEqual([paper, ink])

      await page.getByRole('dialog').getByRole('button', { name: 'PS3', exact: true }).click()
      await page.keyboard.press('Escape')
      await page.mouse.move(0, 0)
      await expect(page.locator('.q-pop')).toHaveCount(0)
      const picked = await read(page)
      expect([picked.background, picked.colour], 'picked: the highlight block').toEqual([hlBg, hlInk])
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })

  test(`${skin}: a long label stops the button at 320px and is cut with an ellipsis (D65 3)`, async ({ page }) => {
    await seed(page, skin, 1440)
    const title = `e2e facet cap ${skin} ${test.info().project.name} ${Date.now()}`
    const id = await makeList(page.request, title, 'book', gameItems([...LONG, 'Dutch']))
    try {
      await openList(page, id, title)
      await page.locator('.q-filterbar .q-facet-summary').first().click()
      for (const name of LONG) await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
      await page.keyboard.press('Escape')
      await page.mouse.move(0, 0)
      const at = await page.locator('.q-filterbar .q-facet-summary').first().evaluate((node) => {
        const text = node.querySelector('.q-facet-summary-text')!

        return { width: node.getBoundingClientRect().width, cut: text.scrollWidth > text.clientWidth, overflow: getComputedStyle(text).textOverflow, chevron: node.querySelector('svg')!.getBoundingClientRect().width }
      })

      near(at.width, 320, 'the button')
      expect(at.cut, 'the label is cut').toBe(true)
      expect(at.overflow, 'with an ellipsis').toBe('ellipsis')
      expect(at.chevron, 'the chevron never shrinks').toBe(16)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })

  test(`${skin}: the popover is 480px, its left edge on the button's and its tail centred on it (D65 3)`, async ({ page }) => {
    await seed(page, skin, 1440)
    const title = `e2e facet pop ${skin} ${test.info().project.name} ${Date.now()}`
    const id = await makeList(page.request, title, 'game', gameItems(['PS3', 'X360', 'PC']))
    try {
      await openList(page, id, title)
      const button = page.locator('.q-filterbar .q-facet-summary').first()
      await button.click()
      await page.locator('.q-pop').waitFor()
      await page.waitForTimeout(300)
      const at = await page.evaluate(() => {
        const b = document.querySelector('.q-filterbar .q-facet-summary')!.getBoundingClientRect()
        const pop = document.querySelector('.q-pop')!.getBoundingClientRect()
        const tail = document.querySelector('.q-pop-tail')!.getBoundingClientRect()

        return { button: [b.left, b.right, b.top, b.bottom], pop: [pop.left, pop.right, pop.top, pop.width], tailCentre: tail.left + tail.width / 2, viewport: window.innerWidth }
      })

      near(at.pop[3]!, 480, 'the popover')
      expect(at.button[0]! + 480, 'there is room to the right here').toBeLessThanOrEqual(at.viewport - 8)
      near(at.pop[0]!, at.button[0]!, 'the popover’s left edge on the button’s')
      near(at.tailCentre, (at.button[0]! + at.button[1]!) / 2, 'the tail centred on the button (its staircase snaps to the 2px grid)', 2.1)
      expect(at.pop[2]!, 'below the button').toBeGreaterThanOrEqual(at.button[3]!)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })

  test(`${skin}: with no room to the right the popover is flipped to the button's right edge (D65 3)`, async ({ page }) => {
    await seed(page, skin, 840)
    const title = `e2e facet flip ${skin} ${test.info().project.name} ${Date.now()}`
    const id = await makeList(page.request, title, 'music', musicItems)
    try {
      await openList(page, id, title)
      // A window narrow enough that the last facet's 480px popover has no room to its right. (At the 1080 minimum it has room since D71 and H-034: the field shrinks, two picks are counted, not named, and the first facet's button no longer grows.)
      await page.locator('.q-filterbar .q-facet-summary').first().click()
      for (const name of ['Compilation', 'Mini']) await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
      await page.keyboard.press('Escape')
      await page.mouse.move(0, 0)
      await expect(page.locator('.q-pop')).toHaveCount(0)
      const button = page.locator('.q-filterbar .q-facet-summary').last()
      await button.click()
      await page.locator('.q-pop').waitFor()
      await page.waitForTimeout(300)
      const at = await page.evaluate(() => {
        const b = [...document.querySelectorAll('.q-filterbar .q-facet-summary')].at(-1)!.getBoundingClientRect()
        const pop = document.querySelector('.q-pop')!.getBoundingClientRect()
        const tail = document.querySelector('.q-pop-tail')!.getBoundingClientRect()

        return { button: [b.left, b.right], pop: [pop.left, pop.right, pop.width], tailCentre: tail.left + tail.width / 2, viewport: window.innerWidth }
      })

      expect(at.button[0]! + 480, 'there is no room to the right of the last facet in a window this narrow').toBeGreaterThan(at.viewport - 8)
      near(at.pop[2]!, 480, 'the popover')
      expect(at.pop[0], 'inside the window, left').toBeGreaterThanOrEqual(0)
      expect(at.pop[1], 'inside the window, right').toBeLessThanOrEqual(at.viewport)
      near(at.pop[1]!, at.button[1]!, 'the popover’s right edge on the button’s')
      near(at.tailCentre, (at.button[0]! + at.button[1]!) / 2, 'the tail still centred on the button', 2.1)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

test('under Quantum the facet button stays within its 180px cap and its popover is 360px', async ({ page }) => {
  await seed(page, 'exzed-1d', 1440, 'quantum')
  const title = `e2e facet quantum ${test.info().project.name} ${Date.now()}`
  const id = await makeList(page.request, title, 'book', gameItems([...LONG, 'Dutch']))
  try {
    await openList(page, id, title)
    await page.locator('.q-filterbar .q-facet-summary').first().click()
    for (const name of LONG) await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
    const pop = (await page.locator('.q-pop').boundingBox())!.width
    await page.keyboard.press('Escape')
    await page.mouse.move(0, 0)
    const button = (await page.locator('.q-filterbar .q-facet-summary').first().boundingBox())!.width

    expect(button, 'Quantum’s button stops at 180px').toBeLessThanOrEqual(180.75)
    near(pop, 360, 'Quantum’s popover')
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * What the owner found at his first look at eX-Zed (Phase 51.13; docs/tasks/owner-look-51-findings.md), pinned in both engines and all six skins. Quantum draws a hover as the `--hover` tint, which eX-Zed
 * maps to the paper, so any control eX-Zed has not drawn itself shows no hover at all; each of these is one such control, or a colour that Quantum's own rule left behind. Mocked routes only: nothing is written.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

const base = { description: null, externalRef: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const summary = (id: string, title: string) => ({ ...base, id, title, mediaType: 'movie', source: 'canonical', status: null, stats: { totalItems: 2, consumedItems: 0, newItems: 0, completionPercent: 0, timeRemainingMinutes: 200, lastConsumedAt: null } })
const item = (n: number, group: string | null = null) => ({ id: `i${n}`, listId: 'L1', title: `Item ${n}`, orderIndex: n, timeToConsumeMinutes: 100, timeToConsumeIsEstimated: false, consumedAt: null, source: 'canonical', year: 2000, yearUnk: 0, group, tags: null, notes: null, isNew: false })
const LIBRARY = [
  { externalRef: 'canonical:lists/movie/a.yaml', title: 'Vault One', category: 'movie', itemCount: 5 },
  { externalRef: 'canonical:lists/movie/b.yaml', title: 'Vault Two', category: 'movie', itemCount: 6 },
]

async function open(page: Page, skin: string, width = 1440, extra: Record<string, string> = {}) {
  await page.setViewportSize({ width, height: 900 })
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: LIBRARY, reachable: true } }))
  await page.route('**/api/lists', (route) => route.fulfill({ json: [summary('L1', 'One'), summary('L2', 'Two')] }))
  await page.route('**/api/lists/L1', (route) => route.fulfill({ json: { ...summary('L1', 'One'), items: [item(1, 'Group A'), item(2, 'Group B'), item(3)], groups: [{ id: 'g1', listId: 'L1', name: 'Group A', orderIndex: 0 }, { id: 'g2', listId: 'L1', name: 'Group B', orderIndex: 1 }] } }))
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
    } catch {
      return
    }
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: skin, ...extra }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

const token = (page: Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), name)
const rgbOf = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`
const style = (locator: Locator, props: string[]) => locator.evaluate((element, names) => Object.fromEntries(names.map((name) => [name, getComputedStyle(element).getPropertyValue(name)])), props)

async function openList(page: Page, skin: string) {
  await open(page, skin)
  await page.locator('.q-home-row').first().click()
  await page.locator('.q-item').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

for (const skin of SKINS) {
  test(`${skin}: the skin button's caret takes the button's colour, not Quantum's grey, when the button is lit`, async ({ page }) => {
    await open(page, skin)
    const button = page.locator('.q-skin-btn')
    const caret = page.locator('.q-skin-caret')
    const hlInk = rgbOf(await token(page, '--zx-hl-ink'))

    await page.mouse.move(0, 0)
    expect((await style(caret, ['color'])).color, 'at rest it follows the button').toBe((await style(button, ['color'])).color)
    await button.hover()
    expect((await style(button, ['color'])).color, 'the lit button is in the highlight ink').toBe(hlInk)
    expect((await style(caret, ['color'])).color, 'and so is its caret').toBe(hlInk)
  })

  test(`${skin}: Hide Done and Fold All show a hover the way a chip does`, async ({ page }) => {
    await openList(page, skin)
    const dimBg = rgbOf(await token(page, '--zx-dim-bg'))
    const dimInk = rgbOf(await token(page, '--zx-dim-ink'))
    for (const selector of ['.q-hide-done', '.q-fold']) {
      const control = page.locator(selector).first()
      await page.mouse.move(0, 0)
      const rest = await style(control, ['background-color', 'color'])
      await control.hover()
      const hover = await style(control, ['background-color', 'color'])
      expect(hover['background-color'], `${selector}: hover is the dim block`).toBe(dimBg)
      expect(hover.color, `${selector}: hover ink`).toBe(dimInk)
      expect(hover['background-color'], `${selector}: it changes`).not.toBe(rest['background-color'])
    }
  })

  test(`${skin}: a focused field's border is not the border it has at rest`, async ({ page }) => {
    await openList(page, skin)
    const field = page.locator('.q-filter-input').first()
    await page.mouse.move(0, 0)
    const rest = await style(field, ['border-top-color'])
    await field.focus()
    expect((await style(field, ['border-top-color']))['border-top-color'], 'focus changes the border colour').not.toBe(rest['border-top-color'])
  })

  test(`${skin}: I'm Tired Boss's list options are highlighted under the pointer`, async ({ page }) => {
    await open(page, skin)
    await page.getByRole('button', { name: /Tired, Boss/ }).click()
    await page.locator('.q-tired-target').click()
    const option = page.locator('.q-tired-picker .option:not(.current)').first()
    await option.waitFor()
    await page.mouse.move(0, 0)
    const rest = await style(option, ['background-color'])
    await option.hover()
    const hover = await style(option, ['background-color', 'color'])
    expect(hover['background-color'], 'hover is the highlight').toBe(rgbOf(await token(page, '--zx-hl-bg')))
    expect(hover.color).toBe(rgbOf(await token(page, '--zx-hl-ink')))
    expect(hover['background-color']).not.toBe(rest['background-color'])
  })

  test(`${skin}: Choose Your Fighter's example list cards are highlighted under the pointer`, async ({ page }) => {
    await open(page, skin)
    await page.getByRole('button', { name: 'New List', exact: true }).click()
    const card = page.locator('.q-vault-card').first()
    await card.waitFor()
    await page.mouse.move(0, 0)
    const rest = await style(card, ['background-color'])
    await card.hover()
    const hover = await style(card, ['background-color', 'color'])
    expect(hover['background-color'], 'hover is the highlight').toBe(rgbOf(await token(page, '--zx-hl-bg')))
    expect(hover.color).toBe(rgbOf(await token(page, '--zx-hl-ink')))
    expect(hover['background-color']).not.toBe(rest['background-color'])
  })
}

test('Lotus: a tile names its source in the secondary grey (X-034: `c-muted`, as in every skin)', async ({ page }) => {
  await open(page, 'exzed-1l')
  await page.getByRole('button', { name: 'New List', exact: true }).click()
  const source = page.locator('.q-tile-src').first()
  await source.waitFor()
  await page.mouse.move(0, 0)
  expect((await style(source, ['color'])).color).toBe(rgbOf(await token(page, '--zx-ink2')))
  // The name beside it is a subtitle with the two-band fill (X-018, 59.2): its colour is clear and the fill is the gradient, not the art blue's flat colour.
  const name = await style(page.locator('.q-tile-name b').first(), ['color', 'background-image'])
  expect(name.color, 'the name is drawn by its fill').toBe('rgba(0, 0, 0, 0)')
  expect(name['background-image'], 'the name has the gradient').toContain('linear-gradient')
})

/** The list screen, with a group and a game list (its items have a Platform field). */
async function openGameList(page: Page, skin: string, width = 1440) {
  await open(page, skin, width)
  await page.route('**/api/lists/L1', (route) => route.fulfill({ json: { ...summary('L1', 'One'), mediaType: 'game', items: [item(1, 'Group A'), item(2, 'Group B'), item(3)], groups: [{ id: 'g1', listId: 'L1', name: 'Group A', orderIndex: 0 }, { id: 'g2', listId: 'L1', name: 'Group B', orderIndex: 1 }] } }))
  await page.route('**/api/lists', (route) => route.fulfill({ json: [{ ...summary('L1', 'One'), mediaType: 'game' }, summary('L2', 'Two')] }))
  await page.reload()
  await page.locator('.q-home-row').first().click()
  await page.locator('.q-item').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

for (const skin of SKINS) {
  test(`${skin}: the toast is one line when the sentence fits the window, even in a small one`, async ({ page }) => {
    await open(page, skin, 640)
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div class="q-toast fixed" role="status" id="probe"><span>Item added manually</span></div>'))
    const toast = page.locator('#probe')
    await page.mouse.move(0, 0)
    const box = (await toast.boundingBox())!
    const line = (await page.locator('#probe span').boundingBox())!
    expect(line.height, 'the sentence is on one 24px line').toBe(24)
    expect(box.height, 'so the toast is the card’s 52px').toBe(52)
  })

  test(`${skin}: the list menu is wide enough for every row's label, Reorder List included`, async ({ page }) => {
    await openList(page, skin)
    await page.getByRole('button', { name: 'List Actions', exact: true }).click()
    await page.locator('.q-pop .q-btn').first().waitFor()
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.q-pop')!).opacity === '1')
    const clipped = await page.locator('.q-pop .q-pop-menu .q-btn').evaluateAll((buttons) => buttons.filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.textContent))
    expect(clipped, 'no row’s text runs past its highlight').toEqual([])
    expect((await page.locator('.q-pop').boundingBox())!.width, 'never narrower than the card’s 240px').toBeGreaterThanOrEqual(240)
  })

  test(`${skin}: the list menu is never wider than 400px, whatever a row says (D45): a longer label wraps inside its row`, async ({ page }) => {
    await openList(page, skin)
    await page.getByRole('button', { name: 'List Actions', exact: true }).click()
    await page.locator('.q-pop .q-btn').first().waitFor()
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.q-pop')!).opacity === '1')
    await page.locator('.q-pop .q-pop-menu .q-btn').first().evaluate((button) => {
      button.textContent = 'A row whose label is far longer than the menu was ever drawn for, to see where it stops'
    })
    const pop = (await page.locator('.q-pop').boundingBox())!
    expect(pop.width, 'at most 400px').toBeLessThanOrEqual(400)
    expect(pop.width, 'and a long row fills it').toBeGreaterThanOrEqual(399)
    const row = await page.locator('.q-pop .q-pop-menu .q-btn').first().evaluate((b) => ({ over: b.scrollWidth - b.clientWidth, height: b.getBoundingClientRect().height }))
    expect(row.over, 'the label does not run past its highlight').toBeLessThanOrEqual(0)
  })

  test(`${skin}: a group's bin is in the same column as an item's`, async ({ page }) => {
    await openList(page, skin)
    const group = (await page.locator('.q-group .q-group-remove').first().boundingBox())!
    const row = (await page.locator('.q-item .q-icon-btn.row.remove').first().boundingBox())!
    expect(group.x + group.width, 'right edges meet').toBe(row.x + row.width)
  })

  test(`${skin}: the Platform card is wide enough to read a platform on one line`, async ({ page }) => {
    await openGameList(page, skin)
    await page.locator('.q-item', { hasText: 'Item 1' }).locator('.q-icon-btn.edit').click()
    await page.locator('.q-platfield').click()
    await page.waitForFunction(() => document.querySelector('.q-platpanel') && getComputedStyle(document.querySelector('.q-platpanel')!).opacity === '1')
    const list = page.locator('.q-platpanel-list')
    const over = await list.evaluate((e) => e.scrollWidth - e.clientWidth)
    expect(over, 'the list does not scroll sideways').toBeLessThanOrEqual(0)
    const wrapped = await page.locator('.q-platpanel-row .q-platpanel-name').evaluateAll((names) =>
      names.filter((n) => !n.querySelector('.q-platpanel-sub') && n.getBoundingClientRect().height > 24).map((n) => n.textContent),
    )
    expect(wrapped, 'no platform name wraps').toEqual([])
  })

  // The owner's focused look, 2026-11-16 (docs/tasks/owner-look-51b-findings.md): finding 6 was fixed on the toast in 51.13, but "Item added manually" is the TOOLTIP of the hand mark.
  test(`${skin}: the hand mark's tooltip says "Item added manually" on one line`, async ({ page }) => {
    await openGameList(page, skin)
    await page.route('**/api/lists/L1', (route) => route.fulfill({ json: { ...summary('L1', 'One'), mediaType: 'game', items: [{ ...item(1, 'Group A'), source: 'manual' }, item(2, 'Group B'), item(3)], groups: [{ id: 'g1', listId: 'L1', name: 'Group A', orderIndex: 0 }, { id: 'g2', listId: 'L1', name: 'Group B', orderIndex: 1 }], snapshot: [] } }))
    await page.reload()
    await page.locator('.q-home-row').first().click()
    await page.locator('.q-item').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.locator('.q-manual').first().hover()
    const tip = page.locator('.q-tooltip')
    await tip.waitFor()
    await expect(tip).toHaveText('Item added manually')
    const lines = await tip.evaluate((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size
    })
    expect(lines, 'the sentence is on one line').toBe(1)
    const box = (await tip.boundingBox())!
    expect(box.x + box.width, 'inside the window').toBeLessThanOrEqual(1440)
  })

  for (const width of [1440, 1184]) {
    test(`${skin}: the add form's Platform picker is 560px with its tail at the field; its list does not scroll sideways and no platform name wraps, in a window ${width}px wide`, async ({ page }) => {
      await openGameList(page, skin, width)
      await page.locator('.q-add-item .q-add-plat').scrollIntoViewIfNeeded()
      await page.locator('.q-add-item .q-add-plat').click()
      await page.locator('.q-platpanel-list').waitFor()
      await page.waitForFunction(() => getComputedStyle(document.querySelector('.q-pop')!).opacity === '1')
      const over = await page.locator('.q-platpanel-list').evaluate((e) => e.scrollWidth - e.clientWidth)
      expect(over, 'the list does not scroll sideways').toBeLessThanOrEqual(0)
      const wrapped = await page.locator('.q-platpanel-row .q-platpanel-name').evaluateAll((names) =>
        names.filter((n) => !n.querySelector('.q-platpanel-sub') && n.getBoundingClientRect().height > 24).map((n) => n.textContent),
      )
      expect(wrapped, 'no platform name wraps').toEqual([])
      const pop = (await page.locator('.q-pop').boundingBox())!
      expect(pop.x, 'inside the window, left').toBeGreaterThanOrEqual(0)
      expect(pop.x + pop.width, 'inside the window, right').toBeLessThanOrEqual(width)
      expect(pop.width, 'one width wherever the picker opens (X-040)').toBe(560)
      const tail = (await page.locator('.q-pop > .q-pop-tail').boundingBox())!
      const field = (await page.locator('.q-add-item .q-add-plat').boundingBox())!
      const middle = tail.x + tail.width / 2
      expect(middle, 'the tail is at the Platform field').toBeGreaterThanOrEqual(field.x)
      expect(middle, 'the tail is at the Platform field').toBeLessThanOrEqual(field.x + field.width)
    })
  }

  test(`${skin}: the small-window notice is readable: it is filled (D49, 57.1), so the art is not behind it`, async ({ page }) => {
    await open(page, skin, 900)
    const banner = page.locator('.q-banner')
    await banner.waitFor()
    expect((await style(banner, ['background-color']))['background-color']).toBe(rgbOf(await token(page, '--zx-info')))
    const header = (await page.locator('.q-appheader').boundingBox())!
    const box = (await banner.boundingBox())!
    expect(box.y, 'under the header, not behind it').toBeGreaterThanOrEqual(header.y + header.height - 1)
    const text = (await page.locator('.q-banner > span').boundingBox())!
    expect(text.y + text.height, 'the sentence is inside the banner').toBeLessThanOrEqual(box.y + box.height)
  })
}

test('Surprise Me: the sheet keeps its height while the dials spin, whatever the length of the names that go by', async ({ page }) => {
  const long = (n: number) => `A very long list name number ${n} that cannot fit on one line of a sheet because it keeps on going and going and going`
  await open(page, 'exzed-1d', 1440, { reducedMotion: 'false' })
  await page.route('**/api/library/untracked', (route) =>
    route.fulfill({ json: { entries: [1, 2, 3, 4, 5, 6].map((n) => ({ externalRef: `canonical:lists/movie/${n}.yaml`, title: n % 2 ? long(n) : `Short ${n}`, category: 'movie', itemCount: 5 })), reachable: true } }),
  )
  await page.getByRole('button', { name: 'Surprise Me' }).click()
  await page.getByRole('button', { name: 'Spin To Win!' }).click()
  const heights = new Set<number>()
  const started = Date.now()
  while (Date.now() - started < 1800) {
    // One read for both: the dials stop ticking and the result grows its meta line in the same frame, and a runner's WebKit can be a whole step late between two calls (BL-226: it read 56, the settled sheet).
    const height = await page.evaluate(() => (document.querySelector('.q-digit.ticking') ? Math.round(document.querySelector('.q-reel-result')!.getBoundingClientRect().height) : null))
    if (height === null) break
    heights.add(height)
    await page.waitForTimeout(40)
  }
  expect(heights.size, `the result's height while spinning: ${[...heights].join(', ')}`).toBe(1)
})

for (const skin of SKINS) {
  test(`${skin}: the header's Settings and About and the refresh buttons are design's pixel icons, on whole pixels`, async ({ page }) => {
    await open(page, skin)
    await page.route('**/api/lists', (route) => route.fulfill({ json: [{ ...summary('L1', 'One'), externalRef: 'canonical:lists/movie/a.yaml' }, summary('L2', 'Two')] }))
    await page.route('**/api/lists/L1', (route) => route.fulfill({ json: { ...summary('L1', 'One'), externalRef: 'canonical:lists/movie/a.yaml', items: [item(1), item(2)], groups: [] } }))
    await page.reload()
    await page.locator('.q-home-row').first().waitFor()
    const drawn = async (button: Locator, name: string) => {
      const svg = button.locator('svg[data-pixel-icon]')
      await expect(svg, `${name}: a pixel icon, not Quantum's line icon`).toHaveCount(1)
      const box = (await svg.boundingBox())!
      expect([box.width, box.height], `${name}: 16px`).toEqual([16, 16])
      expect([box.x % 1, box.y % 1], `${name}: on whole pixels`).toEqual([0, 0])

      return svg.getAttribute('data-pixel-icon')
    }

    expect(await drawn(page.getByRole('button', { name: 'Settings' }), 'Settings')).toBe('settings')
    expect(await drawn(page.getByRole('button', { name: 'About' }), 'About'), 'About is the (?), rule 6').toBe('help')
    expect(await drawn(page.getByRole('button', { name: 'Check For Updates' }), 'Home’s refresh')).toBe('refresh')

    await page.locator('.q-home-row').first().click()
    await page.locator('.q-item').first().waitFor()
    expect(await drawn(page.locator('.q-check-btn'), 'the list’s refresh')).toBe('refresh')
    expect(await drawn(page.getByRole('button', { name: 'List Actions', exact: true }), 'the list’s more')).toBe('more')
    expect(await drawn(page.getByRole('button', { name: 'Close', exact: true }), 'the list’s close')).toBe('close')
  })
}

test('Quantum keeps its own line icons in the header and on the refresh buttons', async ({ page }) => {
  await open(page, 'exzed-1d')
  await page.evaluate(() => localStorage.setItem('theme', 'quantum'))
  await page.reload()
  await page.locator('.q-home-row').first().waitFor()
  await expect(page.locator('svg[data-pixel-icon]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Settings' }).locator('svg')).toHaveCount(1)
})

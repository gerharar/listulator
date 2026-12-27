import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test'

/**
 * H-045's addendum, "Row icons" (Phase 62, task 62.5; board `Row-icons.dc.html`, "After: ink + wash"): in Quantum a row's ⓘ, ✎, ↗ and trash, a group's rename and trash and the note card's ✎ are `ink3`
 * at rest, and `ink` over the `hover` wash in a 26px square behind the icon under the pointer, while a popover they opened is open, and on keyboard focus. The drag handle (24 wide) does the same under the
 * pointer and while its row is carried; a row under the pointer lights neither. The lit ⓘ keeps the accent. eX-Zed draws its row controls its own way and takes no wash: its handle under the pointer is an
 * `acc-ink` block with `acc` dots, as its row buttons are (X-037). In neither theme does a handle light as another row is carried past it (BL-207).
 */
const QUANTUM = ['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone', 'light-grey']
const EXZED = ['exzed-1d', 'exzed-1l']

async function makeList(request: APIRequestContext) {
  const title = `e2e row icons ${test.info().project.name} ${Date.now()} ${Math.random().toString(36).slice(2, 7)}`
  const { id } = (await (await request.post('/api/lists', { data: { title, mediaType: 'movie' } })).json()) as { id: string }
  const items = [
    { title: 'Heat', timeToConsumeMinutes: 170, group: 'Main', externalRef: 'movie:949', notes: 'A needle in the note' },
    { title: 'Ronin', timeToConsumeMinutes: 120, group: 'Main', externalRef: 'movie:8195' },
  ]
  await request.post(`/api/lists/${id}/items/import`, { data: { source: 'import', items } })
  // The card's ✎ stands beside a note of the user's own.
  const made = (await (await request.get(`/api/lists/${id}`)).json()) as { items: { id: string; title: string }[] }
  await request.patch(`/api/lists/${id}/items/${made.items.find((item) => item.title === 'Heat')!.id}`, { data: { userNote: 'My own note' } })

  return { id, title }
}

async function openList(page: Page, stored: Record<string, string>) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries({ reducedMotion: 'true', ...stored }))
  const list = await makeList(page.request)
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: list.title }).click()
  const row = page.locator('.q-item', { hasText: 'Heat' })
  await row.waitFor()
  await page.evaluate(() => document.fonts.ready)
  const group = page.locator('.q-group', { hasText: 'Main' })

  return {
    list,
    row,
    group,
    icons: {
      'ⓘ': row.locator('.q-icon-btn.row.info'),
      '✎': row.locator('.q-icon-btn.row.edit'),
      '↗': row.locator('.q-icon-btn.row.link'),
      'trash': row.locator('.q-icon-btn.row.remove'),
      'the group’s rename': group.locator('.q-group-rename'),
      'the group’s trash': group.locator('.q-group-remove'),
    },
    handles: { 'the row’s handle': row.locator('.q-handle'), 'the group’s handle': group.locator('.q-handle') },
  }
}

const look = (target: Locator) =>
  target.evaluate((element) => {
    const style = getComputedStyle(element)

    return { colour: style.color, ground: style.backgroundColor, image: style.backgroundImage, size: style.backgroundSize, position: style.backgroundPosition, repeat: style.backgroundRepeat }
  })

/** What a declaration computes to in the skin on the page. */
const resolved = (page: Page, css: string, property: 'color' | 'background-image') =>
  page.evaluate(
    ([text, name]) => {
      const probe = document.createElement('i')
      probe.style.setProperty(name, text)
      document.body.append(probe)
      const value = getComputedStyle(probe).getPropertyValue(name)
      probe.remove()

      return value
    },
    [css, property] as const,
  )

async function looks(page: Page) {
  const clear = 'rgba(0, 0, 0, 0)'
  const image = await resolved(page, 'linear-gradient(var(--hover), var(--hover))', 'background-image')
  const ink = await resolved(page, 'var(--ink)', 'color')

  return {
    rest: { colour: await resolved(page, 'var(--ink3)', 'color'), ground: clear, image: 'none' },
    washed: { colour: ink, ground: clear, image, size: '26px 26px', position: '50% 50%', repeat: 'no-repeat' },
    accent: await resolved(page, 'var(--accent)', 'color'),
  }
}

/**
 * Keyboard focus, on which the ring and the look both hang (`:focus-visible`): a real Tab first, so that something holds keyboard focus (WebKit on a Mac tabs to buttons with Option), then on to the
 * target, which inherits it. The note card is portalled to the end of the page, so Tab
 * does not go on to it from its opener (BL-203).
 */
async function focus(page: Page, target: Locator) {
  await page.keyboard.press(test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab')
  await target.focus()
  await expect(target).toBeFocused()
  expect(await target.evaluate((element) => element.matches(':focus-visible'))).toBe(true)
}

/** Picks a row or a group up by its handle and carries it a little way; `drop` puts it back where it was. */
async function pickUp(page: Page, handle: Locator) {
  const from = (await handle.boundingBox())!
  const [x, y] = [from.x + from.width / 2, from.y + from.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 200, y + 12, { steps: 6 })

  return async () => {
    await page.mouse.move(x, y, { steps: 6 })
    await page.mouse.up()
  }
}

for (const skin of QUANTUM) {
  test.describe(`Quantum, ${skin}: row icons`, () => {
    test('are `ink3` at rest and `ink` over a 26px wash under the pointer and on keyboard focus', async ({ page }) => {
      const { list, icons } = await openList(page, { theme: 'quantum', skin })
      try {
        const { rest, washed } = await looks(page)
        for (const [name, icon] of Object.entries(icons)) {
          await page.mouse.move(0, 0)
          expect(await look(icon), `${name} at rest`).toMatchObject(rest)
          await icon.hover()
          expect(await look(icon), `${name} under the pointer`).toEqual(washed)
          await page.mouse.move(0, 0)
          await focus(page, icon)
          expect(await look(icon), `${name} focused`).toEqual(washed)
          await icon.blur()
        }
      } finally {
        await page.request.delete(`/api/lists/${list.id}`)
      }
    })

    test('keep the look while the popover they opened is open', async ({ page }) => {
      const { list, icons } = await openList(page, { theme: 'quantum', skin })
      try {
        const { washed } = await looks(page)
        for (const name of ['ⓘ', '✎', 'the group’s trash'] as const) {
          await icons[name].click()
          await page.locator('.q-pop').first().waitFor()
          await page.mouse.move(0, 0)
          await expect(icons[name]).toHaveAttribute('aria-expanded', 'true')
          await icons[name].blur()
          expect(await look(icons[name]), `${name}, open`).toEqual(washed)
          await page.keyboard.press('Escape')
          await expect(page.locator('.q-pop')).toHaveCount(0)
        }
      } finally {
        await page.request.delete(`/api/lists/${list.id}`)
      }
    })

    test('stay unlit when only the row is under the pointer; the handle lights under it and while carried', async ({ page }) => {
      const { list, row, group, icons, handles } = await openList(page, { theme: 'quantum', skin })
      try {
        const { rest, washed } = await looks(page)
        for (const under of [row.locator('.title'), group.locator('.name b')]) {
          await under.hover()
          for (const [name, control] of Object.entries({ ...icons, ...handles })) expect(await look(control), `${name}, the pointer on the row only`).toMatchObject(rest)
        }
        for (const [name, handle] of Object.entries(handles)) {
          await handle.hover()
          expect(await look(handle), `${name} under the pointer`).toEqual(washed)
          await page.mouse.move(0, 0)
          const drop = await pickUp(page, handle)
          await expect(page.locator('.dragging .q-handle')).toHaveCount(1)
          expect(await look(page.locator('.dragging .q-handle')), `${name}, carried`).toEqual(washed)
          await drop()
          await expect(page.locator('.dragging')).toHaveCount(0)
        }
      } finally {
        await page.request.delete(`/api/lists/${list.id}`)
      }
    })

    test('leave the lit ⓘ in the accent, under the pointer and open; the note card’s ✎ is a row icon too', async ({ page }) => {
      const { list, icons } = await openList(page, { theme: 'quantum', skin })
      try {
        const { rest, washed, accent } = await looks(page)
        const pencil = page.locator('.q-info-head .q-icon-btn')
        await icons['ⓘ'].click()
        await pencil.waitFor()
        await page.mouse.move(0, 0)
        await pencil.blur()
        expect(await look(pencil), 'the card’s ✎ at rest').toMatchObject(rest)
        await pencil.hover()
        expect(await look(pencil), 'the card’s ✎ under the pointer').toEqual(washed)
        await page.mouse.move(0, 0)
        await focus(page, pencil)
        expect(await look(pencil), 'the card’s ✎ focused').toEqual(washed)
        await page.keyboard.press('Escape')
        await expect(page.locator('.q-pop')).toHaveCount(0)

        await page.locator('.q-filter-input').fill('needle')
        const lit = page.locator('.q-item .q-icon-btn.row.info.lit')
        await lit.waitFor()
        await lit.blur()
        await page.mouse.move(0, 0)
        expect(await look(lit), 'lit at rest').toMatchObject({ colour: accent, image: 'none' })
        await lit.hover()
        expect(await look(lit), 'lit under the pointer').toEqual({ ...washed, colour: accent })
        await lit.click()
        await page.locator('.q-pop').first().waitFor()
        await page.mouse.move(0, 0)
        expect(await look(lit), 'lit and open').toEqual({ ...washed, colour: accent })
      } finally {
        await page.request.delete(`/api/lists/${list.id}`)
      }
    })
  })
}

/** eX-Zed (X-007) draws a row control's hover and open state itself and keeps its focus ring: none of Quantum's wash or `ink` may reach it. */
for (const skin of EXZED) {
  test(`eX-Zed, ${skin}: no wash; the handle under the pointer is its own block, not with its row and not while carried (X-037)`, async ({ page }) => {
    const { list, row, group, icons, handles } = await openList(page, { theme: 'exzed', exzedSkin: skin })
    try {
      const role = (name: string) => resolved(page, `var(--zx-${name})`, 'color')
      const [ctl, onBlock] = [await role('ctl'), await role('acc-ink')]
      // The row buttons' block: the row's ink as its ground, the row's highlight as the drawing.
      const [blockGround, blockInk] = [await role('hl-ink'), await role('hl-bg')]
      const clear = 'rgba(0, 0, 0, 0)'
      for (const [name, icon] of Object.entries(icons)) {
        await page.mouse.move(0, 0)
        await focus(page, icon)
        expect(await look(icon), `${name} focused`).toMatchObject({ colour: ctl, image: 'none' })
        await icon.blur()
      }
      for (const [name, handle] of Object.entries(handles)) {
        await (name === 'the row’s handle' ? row : group).locator(name === 'the row’s handle' ? '.title' : '.name').hover()
        expect(await look(handle), `${name}, its row under the pointer (the row is the block)`).toMatchObject({ colour: onBlock, ground: clear, image: 'none' })
        await handle.hover()
        expect(await look(handle), `${name} under the pointer`).toMatchObject({ colour: blockInk, ground: blockGround, image: 'none' })
        await page.mouse.move(0, 0)
        const drop = await pickUp(page, handle)
        const carried = await look(page.locator('.dragging .q-handle'))
        expect(carried, `${name}, carried: no wash and no block`).toMatchObject({ ground: clear, image: 'none' })
        expect([ctl, onBlock], `${name}, carried: its own colour`).toContain(carried.colour)
        await drop()
        await expect(page.locator('.dragging')).toHaveCount(0)
      }
      await icons['ⓘ'].click()
      const pencil = page.locator('.q-info-head .q-icon-btn')
      await pencil.waitFor()
      await pencil.hover()
      expect((await look(pencil)).image, 'the card’s ✎ under the pointer').toBe('none')
      await page.mouse.move(0, 0)
      await focus(page, pencil)
      expect(await look(pencil), 'the card’s ✎ focused').toMatchObject({ colour: ctl, image: 'none' })
    } finally {
      await page.request.delete(`/api/lists/${list.id}`)
    }
  })
}

for (const [theme, stored] of [['Quantum', { theme: 'quantum', skin: 'dark-orange' }], ['eX-Zed', { theme: 'exzed', exzedSkin: 'exzed-1d' }]] as const) {
  test(`${theme}: a handle passed over while a row is carried stays unlit, and none stays lit afterwards (BL-207)`, async ({ page }) => {
    const { list, row } = await openList(page, stored)
    try {
      const other = page.locator('.q-item', { hasText: 'Ronin' }).locator('.q-handle')
      await page.mouse.move(0, 0)
      const rest = await look(other)
      const from = (await row.locator('.q-handle').boundingBox())!
      const to = (await other.boundingBox())!
      const x = from.x + from.width / 2
      await page.mouse.move(x, from.y + from.height / 2)
      await page.mouse.down()
      await page.mouse.move(x, to.y + to.height / 2, { steps: 8 })
      await expect(row).toHaveClass(/dragging/)
      expect(await look(other), 'the handle under the pointer of a carry').toEqual(rest)
      await page.mouse.move(x, from.y + from.height / 2, { steps: 8 })
      await page.mouse.up()
      await page.mouse.move(0, 0)
      await expect(page.locator('.dragging')).toHaveCount(0)
      expect(await look(other), 'after the drop').toEqual(rest)
    } finally {
      await page.request.delete(`/api/lists/${list.id}`)
    }
  })
}

/** Every colour and ground an element and what is in it are painted with. */
const paint = (target: Locator) =>
  target.evaluate((element) =>
    [element, ...element.querySelectorAll('*')]
      .map((node) => {
        const style = getComputedStyle(node)

        return [style.color, style.backgroundColor, style.backgroundImage, style.borderTopColor, style.boxShadow].join()
      })
      .join('|'),
  )

/** A game list, so that a row draws every control it can: a note's ⓘ, a platform chip, and the add button on a row with no platform. */
async function openGameList(page: Page, stored: Record<string, string>) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries({ reducedMotion: 'true', ...stored }))
  const title = `e2e row icons carried ${test.info().project.name} ${Date.now()} ${Math.random().toString(36).slice(2, 7)}`
  const { id } = (await (await page.request.post('/api/lists', { data: { title, mediaType: 'game' } })).json()) as { id: string }
  const item = { timeToConsumeMinutes: 60, group: 'Main' }
  const items = [
    { ...item, title: 'Heat', tags: ['PS2'] },
    { ...item, title: 'Ronin', tags: ['PS2'], year: 1998, notes: 'A note' },
    { ...item, title: 'Collateral' },
  ]
  await page.request.post(`/api/lists/${id}/items/import`, { data: { source: 'import', items } })
  // A game's ↗ needs a page name the source has answered with, which an import does not give: the list is served with one.
  await page.route(`**/api/lists/${id}`, async (route) => {
    const body = (await (await route.fetch()).json()) as { items: { title: string; link?: unknown }[] }
    body.items.find((entry) => entry.title === 'Ronin')!.link = { url: 'https://example.com/ronin', source: 'IGDB' }
    await route.fulfill({ json: body })
  })
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  const row = (name: string) => page.locator('.q-item', { hasText: name })
  await row('Collateral').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const [ronin, group] = [row('Ronin'), page.locator('.q-group', { hasText: 'Main' })]

  return {
    id,
    carried: row('Heat'),
    year: ronin.locator('.q-year'),
    controls: {
      'ⓘ': ronin.locator('.q-icon-btn.row.info'),
      '✎': ronin.locator('.q-icon-btn.row.edit'),
      '↗': ronin.locator('.q-icon-btn.row.link'),
      'trash': ronin.locator('.q-icon-btn.row.remove'),
      'the platform chip': ronin.locator('.q-plat'),
      'the add-platform button': row('Collateral').locator('.q-tag-add'),
      'the group’s rename': group.locator('.q-group-rename'),
      'the group’s trash': group.locator('.q-group-remove'),
    },
  }
}

for (const [theme, stored] of [['Quantum', { theme: 'quantum', skin: 'dark-orange' }], ['eX-Zed', { theme: 'exzed', exzedSkin: 'exzed-1d' }]] as const) {
  test(`${theme}: nothing in a row lights as a carried row passes over it, and it lights again after the drop (BL-208)`, async ({ page }) => {
    const { id, carried, year, controls } = await openGameList(page, stored)
    try {
      const rest = new Map<string, string>()
      await page.mouse.move(0, 0)
      for (const [name, control] of Object.entries(controls)) {
        await expect(control, name).toBeVisible()
        rest.set(name, await paint(control))
      }
      const over = async (target: Locator) => {
        const box = (await target.boundingBox())!
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 })
      }
      await over(carried.locator('.q-handle'))
      await page.mouse.down()
      for (const [name, control] of Object.entries(controls)) {
        await over(control)
        await expect(carried, 'the carry').toHaveClass(/dragging/)
        expect.soft(await paint(control), `${name}, under a carry`).toBe(rest.get(name))
      }
      // The carried row's handle keeps the pointer (a finger's drag started on it); the others give it up with the rest of their rows.
      await expect(carried.locator('.q-handle')).toHaveCSS('pointer-events', 'auto')
      await expect(page.locator('.q-item', { hasText: 'Ronin' }).locator('.q-handle')).toHaveCSS('pointer-events', 'none')
      await over(year)
      await page.waitForTimeout(800)
      await expect(page.getByRole('tooltip'), 'no tooltip under a carry').toHaveCount(0)
      await page.keyboard.press('Escape')
      await page.mouse.up()
      await expect(page.locator('.dragging')).toHaveCount(0)
      await page.mouse.move(0, 0)
      await controls['✎'].hover()
      expect(await paint(controls['✎']), '✎ under the pointer after the carry').not.toBe(rest.get('✎'))
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test'

/**
 * Dragging across rows that are not drawn (Phase 25.5, BACKLOG BL-074), with real pointer events in a real browser: one item from the top of
 * a 5,000-item list to its 2,500th place, a whole group over many open groups (only it folds while it is carried), an item inside a
 * 3,000-item group, and the autoscroll with the pointer held at the edge. Each ends where it was dropped and Undo puts it back. Real
 * writes on the dev server, removed in a `finally`.
 */
const ITEM = 46
const GROUP = 47

async function makeList(request: APIRequestContext, title: string, rows: string[]) {
  const made = await request.post('/api/lists/from-file', { data: { yaml: `title: ${title}\ncategory: movie\nitems:\n${rows.join('\n')}\n` } })
  expect(made.status()).toBe(201)
  return (await made.json()).id as string
}

const loose = (count: number) => Array.from({ length: count }, (_, n) => `  - { title: "Issue ${n}", minutes: 30 }`)
const name = (k: number) => `Volume ${String(k).padStart(2, '0')}`

async function openList(page: Page, title: string) {
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator('.q-item').first().waitFor()
  // The layer's entrance animation scales what `getBoundingClientRect` reports: measure only once it is over.
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined)))
  })
}

/** The items by their place in the list, as the server holds them. */
async function titles(request: APIRequestContext, id: string) {
  const detail = await (await request.get(`/api/lists/${id}`)).json()
  return (detail.items as Array<{ title: string; orderIndex: number }>).sort((a, b) => a.orderIndex - b.orderIndex).map((item) => item.title)
}

async function groupOrder(request: APIRequestContext, id: string) {
  const detail = await (await request.get(`/api/lists/${id}`)).json()
  return (detail.groups as Array<{ name: string; orderIndex: number }>).sort((a, b) => a.orderIndex - b.orderIndex).map((entry) => entry.name)
}

const frames = (page: Page, count = 3) =>
  page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        const step = (left: number) => (left === 0 ? resolve() : requestAnimationFrame(() => step(left - 1)))
        step(n)
      }),
    count,
  )

const rowOf = (page: Page, text: string): Locator =>
  page.locator('.q-item', { has: page.getByText(text, { exact: true }) })

/**
 * Releases the pointer and reads where the moved row (or group block) is in the FIRST animation frame after the release (H-009: the drop
 * lands where it was released, in the same commit as the move and before paint, not a frame later). `selector` finds the moved element;
 * the drop line's own edge is read just before the release: its top, or its bottom for an "after" line, never above the list's top edge and never
 * below the list's bottom edge less `keep` (the room kept for what was dropped, H-014).
 */
async function releaseAndMeasure(page: Page, selector: string, keep = ITEM) {
  const lineY = await page.evaluate((room) => {
    const area = (document.querySelector('.q-list-body') as HTMLElement).getBoundingClientRect()
    // A group taller than the list pins its line to the list's edge (H-014), and what is dropped lands where that line is: the list's top edge, or
    // above the bottom edge by the room kept for what was dropped (a group 140px, an item 46px), never at the real line far below the view.
    const pin = document.querySelector('.q-droppin')
    if (pin) return pin.classList.contains('top') ? area.top : area.bottom - room
    const line = document.querySelector('.q-dropline') as HTMLElement
    const edge = line.parentElement!.getBoundingClientRect()
    return Math.min(area.bottom - room, Math.max(area.top, line.classList.contains('after') ? edge.bottom : edge.top))
  }, keep)
  await page.evaluate((sel) => {
    const w = window as unknown as { __landed: number | null }
    w.__landed = null
    window.addEventListener(
      'pointerup',
      () =>
        requestAnimationFrame(() => {
          const element = document.querySelector(sel)
          w.__landed = element ? element.getBoundingClientRect().top : -1
        }),
      { capture: true, once: true },
    )
  }, selector)
  await page.mouse.up()
  await page.waitForFunction(() => (window as unknown as { __landed: number | null }).__landed !== null)
  const landed = await page.evaluate(() => (window as unknown as { __landed: number }).__landed)

  return { lineY, landed }
}

const expectOnTheLine = ({ lineY, landed }: { lineY: number; landed: number }) =>
  expect(Math.abs(landed - lineY), `the moved block's top is ${landed}, the drop line was at ${lineY}`).toBeLessThanOrEqual(1)

const rowId = (row: Locator) => row.getAttribute('data-row-id')

const scrollTop = (page: Page) => page.evaluate(() => (document.querySelector('.q-list-body') as HTMLElement).scrollTop)

const setScroll = async (page: Page, top: number) => {
  await page.evaluate((y) => ((document.querySelector('.q-list-body') as HTMLElement).scrollTop = y), top)
  await frames(page, 4)
}

/** Presses on a handle and moves past the drag threshold: where it was pressed (`grab`) and where the pointer is left, a little below. */
async function pickUp(page: Page, handle: Locator) {
  const from = (await handle.boundingBox())!
  const x = from.x + from.width / 2
  const y = from.y + from.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 6, y + 30, { steps: 4 })
  return { x: x + 6, y: y + 30, grab: { x, y } }
}

/** The drop point: a row's lower or upper part, to the right of the handle. */
async function pointOn(row: Locator, part: 'upper' | 'lower') {
  const box = (await row.boundingBox())!
  return { x: box.x + 160, y: part === 'upper' ? box.y + 6 : box.y + box.height - 6 }
}

test('one item is dragged from the top of 5,000 to its 2,500th place, and Undo puts it back', async ({ page }) => {
  test.setTimeout(120_000)
  const title = `e2e list-drag item ${Date.now()}`
  const id = await makeList(page.request, title, loose(5000))

  try {
    await openList(page, title)
    const movedId = await rowId(rowOf(page, 'Issue 0'))
    const pointer = await pickUp(page, rowOf(page, 'Issue 0').locator('.q-handle'))

    // The reader scrolls while carrying (the wheel; the edge autoscroll does the same to `scrollTop`): the rows follow.
    await setScroll(page, 2495 * ITEM)
    const target = rowOf(page, 'Issue 2500')
    await expect(target).toBeVisible()
    const at = await pointOn(target, 'upper')
    await page.mouse.move(pointer.x, pointer.y + 10)
    await page.mouse.move(at.x, at.y, { steps: 6 })
    await expect(target.locator('.q-dropline')).toBeVisible()
    // It is in the list where the pointer let go (on the line, in the first frame), not snapped to wherever it was picked up.
    expectOnTheLine(await releaseAndMeasure(page, `[data-row-id="${movedId}"]`))

    await expect.poll(async () => (await titles(page.request, id)).indexOf('Issue 0')).toBe(2499)
    expect((await titles(page.request, id))[2500]).toBe('Issue 2500')
    await expect(page.locator('.q-toast')).toBeVisible()

    await page.locator('.q-toast').getByRole('button', { name: 'Undo' }).click()
    await expect.poll(async () => (await titles(page.request, id)).indexOf('Issue 0')).toBe(0)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('an item moved a few rows inside a long list lands at the drop line, and the list does not jump', async ({ page }) => {
  test.setTimeout(120_000)
  const title = `e2e list-drag near ${Date.now()}`
  const id = await makeList(page.request, title, loose(300))

  try {
    await openList(page, title)
    // Issue 125 is 150px below the top of the view, so it and the row it goes to are clear of the edge bands (they scroll the list).
    await setScroll(page, 125 * ITEM - 150)
    const before = await scrollTop(page)
    const movedId = await rowId(rowOf(page, 'Issue 125'))
    const pointer = await pickUp(page, rowOf(page, 'Issue 125').locator('.q-handle'))
    // The wheel moves the list under a still pointer: the drop line moves to the row that is under it now.
    const lineRow = () => page.locator('.q-item:has(.q-dropline)').textContent()
    const first = await lineRow()
    await page.mouse.wheel(0, 92)
    await expect.poll(lineRow).not.toBe(first)
    await setScroll(page, 125 * ITEM - 150)

    const target = rowOf(page, 'Issue 128')
    await expect(target).toBeVisible()
    const at = await pointOn(target, 'lower')
    await page.mouse.move(pointer.x, pointer.y + 10)
    await page.mouse.move(at.x, at.y, { steps: 6 })
    // The line follows the pointer a render behind: read before it has reached the target, it is one row short (BL-277).
    await expect(target.locator('.q-dropline.after')).toBeVisible()
    // On the line, exactly: the view shifts by the one row that moved (the prototype's rule), no more.
    expectOnTheLine(await releaseAndMeasure(page, `[data-row-id="${movedId}"]`))

    await expect.poll(async () => (await titles(page.request, id)).indexOf('Issue 125')).toBe(128)
    expect(Math.abs((await scrollTop(page)) - before)).toBeLessThanOrEqual(ITEM + 1)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

const BLOCK = GROUP + 100 * ITEM

const headerTop = (page: Page, title: string) =>
  page.evaluate((text) => {
    const header = [...document.querySelectorAll('.q-group')].find((node) => node.textContent?.includes(text)) as HTMLElement
    return header.getBoundingClientRect().top
  }, title)

test('a group is dragged over 25 open groups: only it folds, its header does not move, and it lands where it is dropped', async ({ page }) => {
  test.setTimeout(120_000)
  const title = `e2e list-drag block ${Date.now()}`
  const rows = Array.from({ length: 5000 }, (_, n) => `  - { title: "Issue ${n}", minutes: 30, group: "${name(Math.floor(n / 100))}" }`)
  const id = await makeList(page.request, title, rows)

  try {
    await openList(page, title)
    // Not at the very top of the view (the top edge scrolls the list while a block is held there): 150px below it.
    await setScroll(page, 20 * BLOCK - 150)
    const header = page.locator('.q-group', { hasText: name(20) })
    const before = await headerTop(page, name(20))
    const movedGroupId = await rowId(header)
    const pointer = await pickUp(page, header.locator('.q-handle'))
    await frames(page, 4)

    // Group 20 folded (its rows are gone), nothing else did (the next group's rows are there), and its header has not moved.
    expect(Math.abs((await headerTop(page, name(20))) - before)).toBeLessThan(1)
    await expect(page.getByText('Issue 2000', { exact: true })).toHaveCount(0)
    await expect(page.getByText('Issue 2100', { exact: true })).toBeVisible()
    await expect(page.locator('.q-group', { hasText: name(21) })).toBeVisible()
    expect(pointer.grab.y).toBeGreaterThan(0)

    // The reader scrolls on while carrying (the wheel; the edge autoscroll does the same to `scrollTop`) to Group 45: 25 open groups later.
    await setScroll(page, 45 * BLOCK - 100 * ITEM - 150)
    const target = page.locator('.q-group', { hasText: name(45) })
    await expect(target).toBeVisible()
    // Over the header of an open group: its upper half is the group's upper half (H-009), so this is "before Group 45" and the line is on
    // the group's top edge. (Group 20 is removed from the order first, so Group 45 is the 45th left and Group 20 takes its place.)
    const at = await pointOn(target, 'lower')
    await page.mouse.move(pointer.x, pointer.y + 10)
    await page.mouse.move(at.x, at.y, { steps: 8 })
    await expect(target.locator('.q-dropline:not(.after)')).toBeVisible()
    // The group opens again where it landed: its box's top is on the line in the first frame.
    expectOnTheLine(await releaseAndMeasure(page, `[data-block-key="${movedGroupId}"]`))

    await expect.poll(async () => (await groupOrder(page.request, id)).indexOf(name(20))).toBe(44)
    await expect(page.locator('.q-group', { hasText: name(20) })).toBeVisible()
    await expect(page.locator('.q-item').first()).toBeVisible()

    await page.locator('.q-toast').getByRole('button', { name: 'Undo' }).click()
    await expect.poll(async () => (await groupOrder(page.request, id)).indexOf(name(20))).toBe(20)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('a loose item over the upper half of a 3,000-row group lands before the whole group, though the rows under the pointer are inside it', async ({ page }) => {
  test.setTimeout(120_000)
  const title = `e2e list-drag before ${Date.now()}`
  const rows = [...Array.from({ length: 3000 }, (_, n) => `  - { title: "Vol ${n}", minutes: 30, group: "Big volume" }`), ...Array.from({ length: 2 }, (_, n) => `  - { title: "Loose ${n}", minutes: 30 }`)]
  const id = await makeList(page.request, title, rows)

  try {
    await openList(page, title)
    await setScroll(page, 10_000_000)
    const movedId = await rowId(rowOf(page, 'Loose 1'))
    const pointer = await pickUp(page, rowOf(page, 'Loose 1').locator('.q-handle'))
    // Nothing folds: the group is as open as it was.
    await setScroll(page, GROUP + 1000 * ITEM - 150)
    const target = rowOf(page, 'Vol 1000')
    await expect(target).toBeVisible()
    const at = await pointOn(target, 'upper')
    await page.mouse.move(pointer.x, pointer.y + 10)
    await page.mouse.move(at.x, at.y, { steps: 6 })

    // The target group: every drawn row has the hover ground and the header the same wash painted over the card colour, so that it is opaque
    // (`--hover` is translucent, and the header is sticky: the rows scrolled under it must not show through), in every skin.
    await expect(page.locator('.q-group.is-target')).toHaveCount(1)
    const drawnRows = await page.locator('.q-item').count()
    await expect(page.locator('.q-item.is-hover')).toHaveCount(drawnRows - 1)
    const colours = await page.evaluate(() => {
      const probe = (value: string) => {
        const node = document.createElement('div')
        node.style.background = value
        document.querySelector('.q-list-body')!.append(node)
        const colour = getComputedStyle(node).backgroundColor
        node.remove()
        return colour
      }
      const header = () => getComputedStyle(document.querySelector('.q-group.is-target') as HTMLElement)
      const root = document.documentElement
      const was = root.getAttribute('data-theme')
      const skins: Record<string, { header: string; wanted: string; hover: string }> = {}
      for (const skin of ['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone', 'light-grey']) {
        root.setAttribute('data-theme', skin)
        skins[skin] = { header: header().backgroundColor, wanted: probe('var(--card)'), hover: probe('var(--hover)') }
      }
      if (was === null) root.removeAttribute('data-theme')
      else root.setAttribute('data-theme', was)
      return {
        skins,
        image: header().backgroundImage,
        row: getComputedStyle(document.querySelector('.q-item.is-hover') as HTMLElement).backgroundColor,
        rowWanted: probe('var(--hover)'),
      }
    })
    for (const [skin, colour] of Object.entries(colours.skins)) {
      expect(colour.header, `${skin}: the target header is the card colour, not translucent`).toBe(colour.wanted)
      expect(colour.hover, `${skin}: the hover wash is translucent, which is why the header sits over the card colour`).toMatch(/^rgba\(/)
    }
    expect(colours.image).toContain('linear-gradient')
    expect(colours.row).toBe(colours.rowWanted)

    // The real line is on the group's own top, above the view (its header is stuck): it is pinned to the list's top edge with a label, and neither
    // the header nor a row has one.
    const pin = page.locator('.q-droppin.top')
    await expect(pin).toHaveCount(1)
    await expect(pin).toHaveAttribute('aria-hidden', 'true')
    await expect(pin).toHaveText('↑ Before Big volume')
    await expect(page.locator('.q-droppin.bottom')).toHaveCount(0)
    await expect(page.locator('.q-dropline')).toHaveCount(0)
    const edges = await page.evaluate(() => {
      const area = document.querySelector('.q-list-body') as HTMLElement
      const box = area.getBoundingClientRect()
      const line = document.querySelector('.q-droppin')!.getBoundingClientRect()
      return { lineTop: line.top, areaTop: box.top, lineLeft: line.left - box.left, lineHeight: line.height, lineWidth: line.width, clientWidth: area.clientWidth }
    })
    expect(Math.abs(edges.lineTop - edges.areaTop)).toBeLessThanOrEqual(1)
    expect(edges.lineHeight).toBe(3)
    expect(Math.abs(edges.lineLeft - 22)).toBeLessThanOrEqual(1)
    expect(Math.abs(edges.lineWidth - (edges.clientWidth - 44))).toBeLessThanOrEqual(1)
    expectOnTheLine(await releaseAndMeasure(page, `[data-row-id="${movedId}"]`))

    await expect.poll(async () => (await titles(page.request, id))[0]).toBe('Loose 1')
    await expect(page.locator('.q-item.is-hover, .q-group.is-target')).toHaveCount(0)
    const order = await titles(page.request, id)
    expect(order.at(-1)).toBe('Loose 0')
    expect(order.slice(1, 3001).every((entry) => entry.startsWith('Vol '))).toBe(true)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('a loose item over the lower half of a 3,000-row group lands after the whole group: the line is on the group\'s bottom edge', async ({ page }) => {
  test.setTimeout(120_000)
  const title = `e2e list-drag after ${Date.now()}`
  const rows = [...Array.from({ length: 2 }, (_, n) => `  - { title: "Loose ${n}", minutes: 30 }`), ...Array.from({ length: 3000 }, (_, n) => `  - { title: "Vol ${n}", minutes: 30, group: "Big volume" }`)]
  const id = await makeList(page.request, title, rows)

  try {
    await openList(page, title)
    const movedId = await rowId(rowOf(page, 'Loose 0'))
    const pointer = await pickUp(page, rowOf(page, 'Loose 0').locator('.q-handle'))
    await setScroll(page, 2 * ITEM + GROUP + 2000 * ITEM - 150)
    const target = rowOf(page, 'Vol 2000')
    await expect(target).toBeVisible()
    const at = await pointOn(target, 'upper')
    await page.mouse.move(pointer.x, pointer.y + 10)
    await page.mouse.move(at.x, at.y, { steps: 6 })

    // The group's bottom edge is far below the view, in rows that are not drawn: the line is pinned to the list's bottom edge with a label
    // (H-014), and no block, row or header has one of its own.
    const pin = page.locator('.q-droppin.bottom')
    await expect(pin).toHaveCount(1)
    await expect(pin).toHaveText('↓ After Big volume')
    await expect(page.locator('.q-droppin.top')).toHaveCount(0)
    await expect(page.locator('.q-dropline')).toHaveCount(0)
    const gap = await page.evaluate(() => {
      const area = (document.querySelector('.q-list-body') as HTMLElement).getBoundingClientRect()
      return area.bottom - document.querySelector('.q-droppin')!.getBoundingClientRect().bottom
    })
    expect(Math.abs(gap)).toBeLessThanOrEqual(1)
    // The real line is thousands of pixels below the view; the moved row (kept drawn while it pulses) lands one row above the list's bottom edge,
    // where it is seen, not out of sight at the real line (H-014).
    expectOnTheLine(await releaseAndMeasure(page, `[data-row-id="${movedId}"]`))

    await expect.poll(async () => (await titles(page.request, id)).at(-1)).toBe('Loose 0')
    expect((await titles(page.request, id))[0]).toBe('Loose 1')
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('a group dropped on a pinned bottom line lands with its header and two rows above the list\'s bottom edge, where it is seen (H-014)', async ({ page }) => {
  test.setTimeout(120_000)
  const title = `e2e list-drag group after ${Date.now()}`
  const rows = [
    ...Array.from({ length: 3 }, (_, n) => `  - { title: "Small ${n}", minutes: 30, group: "Small volume" }`),
    ...Array.from({ length: 3000 }, (_, n) => `  - { title: "Vol ${n}", minutes: 30, group: "Big volume" }`),
  ]
  const id = await makeList(page.request, title, rows)

  try {
    await openList(page, title)
    const header = page.locator('.q-group', { hasText: 'Small volume' })
    const movedGroupId = await rowId(header)
    const pointer = await pickUp(page, header.locator('.q-handle'))
    // The carried group is folded to its header; the reader scrolls on to the lower half of the big group, whose bottom is far below the view.
    await setScroll(page, GROUP + GROUP + 2000 * ITEM - 150)
    const target = rowOf(page, 'Vol 2000')
    await expect(target).toBeVisible()
    const at = await pointOn(target, 'lower')
    await page.mouse.move(pointer.x, pointer.y + 10)
    await page.mouse.move(at.x, at.y, { steps: 6 })

    await expect(page.locator('.q-droppin.bottom')).toHaveText('↓ After Big volume')
    expectOnTheLine(await releaseAndMeasure(page, `[data-block-key="${movedGroupId}"]`, 140))

    await expect.poll(async () => (await groupOrder(page.request, id)).at(-1)).toBe('Small volume')
    // It is seen: its header and two of its rows are inside the list.
    const inside = await page.evaluate(() => {
      const area = (document.querySelector('.q-list-body') as HTMLElement).getBoundingClientRect()
      const group = Array.from(document.querySelectorAll('.q-group')).find((node) => node.textContent?.includes('Small volume')) as HTMLElement
      const second = Array.from(document.querySelectorAll('.q-item')).find((node) => node.textContent?.includes('Small 1')) as HTMLElement
      return { header: group.getBoundingClientRect().bottom <= area.bottom, row: second.getBoundingClientRect().bottom <= area.bottom }
    })
    expect(inside).toEqual({ header: true, row: true })
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('a loose item dropped after a short open group lands on the group\'s bottom edge, in view', async ({ page }) => {
  test.setTimeout(120_000)
  const title = `e2e list-drag short ${Date.now()}`
  // Ten loose rows first: the view is scrolled below the top, so the block that leaves the top of the list can be made up for (at the very
  // top of a list nothing can scroll the view further up: the moved block would land by up to its own height above the line).
  const rows = [
    ...Array.from({ length: 10 }, (_, n) => `  - { title: "Head ${n}", minutes: 30 }`),
    ...Array.from({ length: 6 }, (_, n) => `  - { title: "Mid ${n}", minutes: 30, group: "Mid" }`),
    ...Array.from({ length: 300 }, (_, n) => `  - { title: "Tail ${n}", minutes: 30 }`),
  ]
  const id = await makeList(page.request, title, rows)

  try {
    await openList(page, title)
    await setScroll(page, 8 * ITEM)
    const movedId = await rowId(rowOf(page, 'Head 9'))
    const pointer = await pickUp(page, rowOf(page, 'Head 9').locator('.q-handle'))
    // Clear of the bottom edge band, which would scroll the list under the pointer.
    const target = rowOf(page, 'Mid 3')
    await expect(target).toBeVisible()
    const at = await pointOn(target, 'upper')
    await page.mouse.move(pointer.x, pointer.y + 10)
    await page.mouse.move(at.x, at.y, { steps: 6 })
    await expect(page.locator('.q-list-block > .q-dropline.after')).toHaveCount(1)
    await expect(page.locator('.q-droppin')).toHaveCount(0)

    expectOnTheLine(await releaseAndMeasure(page, `[data-row-id="${movedId}"]`))
    await expect(page.locator('.q-droppin')).toHaveCount(0)
    await expect.poll(async () => (await titles(page.request, id)).slice(8, 16)).toEqual(['Head 8', 'Mid 0', 'Mid 1', 'Mid 2', 'Mid 3', 'Mid 4', 'Mid 5', 'Head 9'])
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('a loose item dropped before a group whose header is stuck at the top lands at the list\'s top edge, and the header is not stuck mid-group', async ({ page }) => {
  test.setTimeout(120_000)
  const title = `e2e list-drag stuck before ${Date.now()}`
  const rows = ['  - { title: "Loose 0", minutes: 30 }', ...Array.from({ length: 1000 }, (_, n) => `  - { title: "Issue ${n}", minutes: 30, group: "${name(Math.floor(n / 100))}" }`)]
  const id = await makeList(page.request, title, rows)

  try {
    await openList(page, title)
    const movedId = await rowId(rowOf(page, 'Loose 0'))
    const pointer = await pickUp(page, rowOf(page, 'Loose 0').locator('.q-handle'))
    // The view is inside Group 03: its header is stuck at the top.
    await setScroll(page, ITEM + 3 * BLOCK + GROUP + 40 * ITEM)
    const target = rowOf(page, 'Issue 340')
    await expect(target).toBeVisible()
    const at = await pointOn(target, 'upper')
    await page.mouse.move(pointer.x, pointer.y + 10)
    await page.mouse.move(at.x, at.y, { steps: 6 })
    await expect(page.locator('.q-group.is-target')).toContainText(name(3))

    const measured = await releaseAndMeasure(page, `[data-row-id="${movedId}"]`)
    const listTop = await page.locator('.q-list-body').evaluate((node) => node.getBoundingClientRect().top)
    expectOnTheLine(measured)
    expect(Math.abs(measured.landed - listTop)).toBeLessThanOrEqual(1)
    // Group 03's header sits right under the moved row (a row's height below the list's top), not stuck over its own rows.
    expect(Math.abs((await headerTop(page, name(3))) - (listTop + ITEM))).toBeLessThanOrEqual(1)
    // Before Group 03: after the 300 rows of Groups 00 to 02.
    await expect.poll(async () => (await titles(page.request, id)).indexOf('Loose 0')).toBe(300)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('a group dropped before a group whose header is stuck lands with its box at the list\'s top edge', async ({ page }) => {
  test.setTimeout(120_000)
  const title = `e2e list-drag stuck group ${Date.now()}`
  const rows = Array.from({ length: 1000 }, (_, n) => `  - { title: "Issue ${n}", minutes: 30, group: "${name(Math.floor(n / 100))}" }`)
  const id = await makeList(page.request, title, rows)

  try {
    await openList(page, title)
    await setScroll(page, BLOCK - 150)
    const header = page.locator('.q-group', { hasText: name(1) })
    const movedGroupId = await rowId(header)
    const pointer = await pickUp(page, header.locator('.q-handle'))
    // Group 01 is folded: Group 05 starts 4,600px nearer. The view is inside it, its header stuck at the top.
    await setScroll(page, 5 * BLOCK - 100 * ITEM + GROUP + 30 * ITEM)
    const target = rowOf(page, 'Issue 530')
    await expect(target).toBeVisible()
    const at = await pointOn(target, 'upper')
    await page.mouse.move(pointer.x, pointer.y + 10)
    await page.mouse.move(at.x, at.y, { steps: 6 })
    await expect(page.locator('.q-group.is-target')).toContainText(name(5))

    const measured = await releaseAndMeasure(page, `[data-block-key="${movedGroupId}"]`)
    const listTop = await page.locator('.q-list-body').evaluate((node) => node.getBoundingClientRect().top)
    expectOnTheLine(measured)
    expect(Math.abs(measured.landed - listTop)).toBeLessThanOrEqual(1)
    await expect.poll(async () => (await groupOrder(page.request, id)).indexOf(name(1))).toBe(4)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('a group whose header is stuck at the top of the view can be picked up with a real pointer, and Esc puts everything back', async ({ page }) => {
  test.setTimeout(120_000)
  const title = `e2e list-drag stuck ${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const rows = Array.from({ length: 1000 }, (_, n) => `  - { title: "Issue ${n}", minutes: 30, group: "${name(Math.floor(n / 100))}" }`)
  const id = await makeList(page.request, title, rows)

  try {
    await openList(page, title)
    await setScroll(page, 3 * BLOCK + GROUP + 40 * ITEM)
    const header = page.locator('.q-group', { hasText: name(3) })
    expect(Math.abs(await headerTop(page, name(3)) - (await page.locator('.q-list-body').evaluate((node) => node.getBoundingClientRect().top)))).toBeLessThan(1)

    const from = (await header.locator('.q-handle').boundingBox())!
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(from.x + 8, from.y + 140, { steps: 6 })

    // A real drag: the group is dimmed, its rows have gone with it, and the drag is still on a moment later (nothing cancelled it).
    await expect(header).toHaveClass(/dragging/)
    await page.waitForTimeout(300)
    await expect(header).toHaveClass(/dragging/)
    await expect(page.getByText('Issue 340', { exact: true })).toHaveCount(0)
    await expect(page.locator('.q-group', { hasText: name(4) })).toBeVisible()

    await page.keyboard.press('Escape')
    await page.mouse.up()
    // The group opens again with its header at the top of the view, where the fold left it (the rows the reader had scrolled past stay above).
    await expect(page.getByText('Issue 300', { exact: true })).toBeVisible()
    await expect(header).not.toHaveClass(/dragging/)
    expect((await groupOrder(page.request, id)).indexOf(name(3))).toBe(3)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('an item is dragged inside a 3,000-item group to its 1,500th place, and lands on the line like any other drop', async ({ page }) => {
  test.setTimeout(120_000)
  const title = `e2e list-drag member ${Date.now()}`
  const rows = [...loose(3), ...Array.from({ length: 3000 }, (_, n) => `  - { title: "Vol ${n}", minutes: 30, group: "Big volume" }`)]
  const id = await makeList(page.request, title, rows)

  try {
    await openList(page, title)
    const movedId = await rowId(rowOf(page, 'Vol 0'))
    const pointer = await pickUp(page, rowOf(page, 'Vol 0').locator('.q-handle'))
    await setScroll(page, 3 * ITEM + GROUP + 1495 * ITEM)
    const target = rowOf(page, 'Vol 1500')
    await expect(target).toBeVisible()
    const at = await pointOn(target, 'upper')
    await page.mouse.move(pointer.x, pointer.y + 10)
    await page.mouse.move(at.x, at.y, { steps: 6 })
    await expect(target.locator('.q-dropline')).toBeVisible()
    expectOnTheLine(await releaseAndMeasure(page, `[data-row-id="${movedId}"]`))

    await expect.poll(async () => (await titles(page.request, id)).indexOf('Vol 0')).toBe(3 + 1499)
    await page.locator('.q-toast').getByRole('button', { name: 'Undo' }).click()
    await expect.poll(async () => (await titles(page.request, id)).indexOf('Vol 0')).toBe(3)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('an item moved down a few rows inside a group lands on the line, as a loose item does', async ({ page }) => {
  test.setTimeout(120_000)
  const title = `e2e list-drag member near ${Date.now()}`
  const rows = Array.from({ length: 400 }, (_, n) => `  - { title: "Vol ${n}", minutes: 30, group: "Big volume" }`)
  const id = await makeList(page.request, title, rows)

  try {
    await openList(page, title)
    await setScroll(page, GROUP + 125 * ITEM - 150)
    const movedId = await rowId(rowOf(page, 'Vol 125'))
    const pointer = await pickUp(page, rowOf(page, 'Vol 125').locator('.q-handle'))
    const target = rowOf(page, 'Vol 128')
    await expect(target).toBeVisible()
    const at = await pointOn(target, 'lower')
    await page.mouse.move(pointer.x, pointer.y + 10)
    await page.mouse.move(at.x, at.y, { steps: 6 })
    await expect(target.locator('.q-dropline.after')).toBeVisible()
    expectOnTheLine(await releaseAndMeasure(page, `[data-row-id="${movedId}"]`))

    await expect.poll(async () => (await titles(page.request, id)).indexOf('Vol 125')).toBe(128)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('holding the pointer at the bottom edge scrolls on, faster the longer it is held, and a row is under the pointer on every frame', async ({ page }) => {
  test.setTimeout(120_000)
  const title = `e2e list-drag edge ${Date.now()}`
  const id = await makeList(page.request, title, loose(5000))

  try {
    await openList(page, title)
    await pickUp(page, rowOf(page, 'Issue 0').locator('.q-handle'))
    const body = (await page.locator('.q-list-body').boundingBox())!
    const x = body.x + 300
    const y = body.y + body.height - 10
    await page.mouse.move(x, y, { steps: 6 })

    // Counts the frames in which no row (and no spacer's absence of one) is under the held pointer.
    await page.evaluate(
      ([px, py]) => {
        const w = window as unknown as { __miss: number; __frames: number; __run: boolean }
        w.__miss = 0
        w.__frames = 0
        w.__run = true
        const tick = () => {
          w.__frames += 1
          if (!document.elementFromPoint(px!, py!)?.closest('[data-drag-key]')) w.__miss += 1
          if (w.__run) requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      },
      [x, y],
    )
    await page.waitForTimeout(1000)
    const early = await scrollTop(page)
    const earlyFrames = await page.evaluate(() => (window as unknown as { __frames: number }).__frames)
    await page.waitForTimeout(3000)
    const late = await scrollTop(page)
    const miss = await page.evaluate(() => {
      const w = window as unknown as { __miss: number; __run: boolean }
      w.__run = false
      return w.__miss
    })

    // The autoscroll moves a fixed distance per FRAME (useRowDrag.ts), so how far it gets in a second is the frame rate times that: about 60
    // frames on a Mac (the old '500 px' was 8 px a frame), a handful in headless WebKit on a CI runner with no GPU. Judge the distance per frame.
    expect(early).toBeGreaterThan(8 * earlyFrames)
    // The second three seconds cover more than three times the first second: it speeds up while held.
    expect(late - early).toBeGreaterThan(3 * early)
    expect(miss).toBeLessThanOrEqual(2)

    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect((await titles(page.request, id))[0]).toBe('Issue 0')
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

import { expect, test, type Page } from '@playwright/test'

/**
 * eX-Zed's done column in a list row against the List-Popovers board, the Row and Checkbox cards and D65 answer (a) (57.12f: LS3, LS4), on the real screen, in both engines and all six skins.
 * **The done button, on an item and on a group head, is a 32x32 hit area (8 + 16 + 8) with the 16px box centred in it, and the title (a group's name too) stands 8px after it (LS4). The
 * group head's box is lined up with the boxes of the items under it, and its name with their titles (LS3).** Quantum is not touched (`group-done.spec.ts` keeps its 28 x 26).
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

async function openList(page: Page, skin: string) {
  const rows = [
    ...Array.from({ length: 4 }, (_, n) => `  - { title: "Grouped ${n + 1}", minutes: 30, group: "Season ${Math.floor(n / 2) + 1}" }`),
    '  - { title: "Loose one", minutes: 30 }',
  ]
  const title = `e2e row done ${skin} ${Date.now()} ${Math.random().toString(36).slice(2, 8)}`
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: ${title}\ncategory: movie\nitems:\n${rows.join('\n')}\n` } })
  expect(made.status()).toBe(201)
  const id = (await made.json()).id as string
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
  await page.mouse.move(0, 0)

  return id
}

/** Where the done button, its box and the words after it are, for the row whose text matches. */
const read = (page: Page, rowSelector: string, text: string, words: string) =>
  page.locator(rowSelector, { hasText: text }).first().evaluate((row, w) => {
    const r = (e: Element) => e.getBoundingClientRect()
    const done = row.querySelector('.q-done')!
    const square = done.querySelector(':scope > span')!
    const label = row.querySelector(w)!

    return { done: { x: r(done).x, width: r(done).width, height: r(done).height }, square: { x: r(square).x, width: r(square).width }, words: r(label).x }
  }, words)

for (const skin of SKINS) {
  test(`${skin}: the done button is a 32x32 hit area round the 16px box and the title stands 8px after it, on an item and on a group head (LS4)`, async ({ page }) => {
    const id = await openList(page, skin)
    try {
      for (const [selector, text, words] of [
        ['.q-item', 'Grouped 1', '.title'],
        ['.q-item', 'Loose one', '.title'],
        ['.q-group', 'Season 1', '.name'],
      ] as const) {
        const got = await read(page, selector, text, words)
        expect([got.done.width, got.done.height], `${text}: the hit area`).toEqual([32, 32])
        expect(got.square.width, `${text}: the box`).toBe(16)
        expect(got.square.x - got.done.x, `${text}: the box is centred in it`).toBe(8)
        expect(got.words - (got.done.x + got.done.width), `${text}: the words are 8px after it`).toBe(8)
      }
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })

  test(`${skin}: a group head's box is on the boxes of its items and its name on their titles (LS3)`, async ({ page }) => {
    const id = await openList(page, skin)
    try {
      const group = await read(page, '.q-group', 'Season 1', '.name')
      const item = await read(page, '.q-item', 'Grouped 1', '.title')
      expect(group.square.x, 'the group’s box is on the items’ boxes').toBe(item.square.x)
      expect(group.words, 'the group’s name is on the items’ titles').toBe(item.words)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

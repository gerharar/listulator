import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { decodePng } from './pngPixels.js'

/** Task 71.5 (M-011: the Popover, Toast and Tooltip cards, "A helper sheet" in Window), in both engines. Places and closing are the app's and have their own specs. */
const ENTRIES = [{ externalRef: 'canonical:lists/book/lotr.yaml', title: 'The Lord of the Rings', category: 'book', itemCount: 3, description: 'Three volumes.', status: 'complete' }]

/** A title of this test's own that fits its field. */
const titled = (kind: string, info: TestInfo) => `${kind} ${info.project.name.slice(0, 2)} ${info.testId.slice(-10)}`

async function open(page: Page, skin = 'moebius-01') {
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: ENTRIES, reachable: true } }))
  await page.route('**/api/media-types/*/expansion**', (route) => route.fulfill({ json: { itemCount: 1, items: [{ title: 'Item one', timeToConsumeMinutes: 30 }] } }))
  await page.addInitScript((chosen) => {
    localStorage.setItem('theme', 'moebius')
    localStorage.setItem('moebiusSkin', chosen)
    localStorage.setItem('reducedMotion', 'true')
  }, skin)
  await page.goto('/')
  await expect(page.locator('.q-appheader')).toBeVisible({ timeout: 15_000 })
}

const colour = (page: Page, value: string) =>
  page.evaluate((wanted) => {
    const probe = document.body.appendChild(document.createElement('span'))
    probe.style.color = wanted
    const found = getComputedStyle(probe).color
    probe.remove()
    return found
  }, value)

const style = (target: Locator, ...names: string[]) => target.evaluate((node, wanted) => wanted.map((name) => getComputedStyle(node).getPropertyValue(name)), names)

const printed = async (page: Page, size: number) => `${await colour(page, 'var(--mb-plateA)')} ${size}px ${size}px 0px 0px`

async function withList(page: Page, title: string): Promise<() => Promise<void>> {
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: "${title}"\ncategory: game\nstatus: ongoing\nitems:\n  - { title: "Alpha", minutes: 30 }\n  - { title: "Beta", minutes: 30 }\n` } })
  expect(made.ok()).toBe(true)
  const { id } = (await made.json()) as { id: string }
  await open(page)
  await page.locator('.q-home-row', { hasText: title }).click()
  await expect(page.locator('.q-item').first()).toBeVisible()
  return async () => void (await page.request.delete(`/api/lists/${id}`))
}

test('a popover is a plate B box with plate A 4px off register and no tail', async ({ page }, info) => {
  const remove = await withList(page, titled('Pop', info))
  await page.locator('.q-list-head .q-icon-btn').first().click()
  const pop = page.locator('.q-pop')
  await expect(pop).toBeVisible()

  expect(await style(pop, 'box-shadow', 'border-top-color', 'border-top-width')).toEqual([await printed(page, 4), await colour(page, 'var(--mb-plateB)'), '2px'])
  await expect(page.locator('.q-pop-tail')).toBeHidden()
  expect(await style(pop, 'padding-top', 'padding-left', 'padding-bottom')).toEqual(['14px', '16px', '16px'])
  await remove()
})

test('a toast is 300px wide or more, with plate A 4px off register', async ({ page }, info) => {
  const remove = await withList(page, titled('Toast', info))
  await page.locator('.q-item', { hasText: 'Alpha' }).locator('.q-icon-btn.remove').click()
  const toast = page.locator('.q-toast')
  await expect(toast).toBeVisible()

  expect(await style(toast, 'box-shadow', 'border-top-color')).toEqual([await printed(page, 4), await colour(page, 'var(--mb-plateB)')])
  const box = (await toast.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(300)
  // The sentence takes the room, so Undo stands at the right: 12px and the 2px line from the edge.
  const undo = (await toast.getByRole('button').boundingBox())!
  expect(Math.round(box.x + box.width - (undo.x + undo.width))).toBe(14)
  await remove()
})

test('a tooltip prints no offset: its plate B line carries it', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Settings', exact: true }).focus()
  await page.keyboard.press('Shift')
  await page.getByRole('button', { name: 'Settings', exact: true }).hover()
  const tip = page.getByRole('tooltip')
  await expect(tip).toBeVisible()

  expect(await style(tip, 'box-shadow', 'border-top-color', 'border-top-width')).toEqual(['none', await colour(page, 'var(--mb-plateB)'), '2px'])
})

for (const skin of ['moebius-01', 'moebius-12']) {
  test(`${skin}: a helper sheet is printed 5px off register, and the list behind it is overprinted`, async ({ page }, info) => {
    const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: "${titled('Sheet', info)}"\ncategory: game\nstatus: ongoing\nitems:\n  - { title: "Alpha", minutes: 30 }\n` } })
    expect(made.ok()).toBe(true)
    const { id } = (await made.json()) as { id: string }
    await open(page, skin)
    const row = page.locator('.q-home-row', { hasText: titled('Sheet', info) })
    await expect(row).toBeVisible()
    // A point of the list's ground, well clear of the sheet (at the left) and of a row's words: the row's right end.
    const point = async () => {
      const box = (await row.boundingBox())!
      const shot = decodePng(await page.screenshot({ clip: { x: box.x + box.width - 2, y: box.y + box.height / 2, width: 1, height: 1 } }))
      return [...shot.data.slice(0, 3)]
    }
    const before = await point()

    await page.getByRole('button', { name: 'Surprise Me' }).click()
    const sheet = page.locator('.q-sheet')
    await expect(sheet).toBeVisible()

    expect(await style(sheet, 'box-shadow', 'border-top-color')).toEqual([await printed(page, 5), await colour(page, 'var(--mb-plateB)')])
    await expect(sheet.locator('.q-plate')).toHaveCount(0)
    const scrim = page.locator('.q-scrim')
    expect(await style(scrim, 'mix-blend-mode', 'background-color')).toEqual(['multiply', await colour(page, 'var(--mb-overprint)')])
    // Printed over, not painted over: each channel is the two multiplied.
    const over = (await colour(page, 'var(--mb-overprint)')).match(/\d+/g)!.map(Number)
    const after = await point()
    for (const channel of [0, 1, 2]) expect(Math.abs(after[channel]! - (before[channel]! * over[channel]!) / 255)).toBeLessThanOrEqual(3)
    await page.request.delete(`/api/lists/${id}`)
  })
}

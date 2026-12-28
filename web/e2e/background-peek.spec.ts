import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * H-054 (BL-257, task 67.1), in both engines: the right button held on the background hides everything in front of it, the header included, and
 * letting go brings it back. A press on the header or a window does nothing; reduced motion has no fade. Reads only: nothing is written.
 */
const opacity = (page: Page, selector: string) => page.evaluate((target) => getComputedStyle(document.querySelector(target)!).opacity, selector)
const duration = (page: Page) => page.evaluate(() => getComputedStyle(document.querySelector('.q-front')!).transitionDuration)

/** The gap beside the layer, which is background. */
const BESIDE = { x: 6, y: 400 }

async function open(page: Page, preferences: Record<string, string> = {}) {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries(preferences))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Lists' })).toBeVisible({ timeout: 15_000 })
}

async function hold(page: Page, at: { x: number; y: number }) {
  await page.mouse.move(at.x, at.y)
  await page.mouse.down({ button: 'right' })
}

test('holding the right button on the background hides the app, and letting go brings it back', async ({ page }) => {
  await open(page, { reducedMotion: 'false' })
  expect(await duration(page)).toBe('0.14s')

  await hold(page, BESIDE)
  await expect.poll(() => opacity(page, '.q-front')).toBe('0')
  await page.mouse.up({ button: 'right' })
  await expect.poll(() => opacity(page, '.q-front')).toBe('1')
})

test('a release outside the window brings the app back', async ({ page }) => {
  await open(page)
  await hold(page, BESIDE)
  await expect.poll(() => opacity(page, '.q-front')).toBe('0')
  await page.mouse.move(-50, -50)
  await page.mouse.up({ button: 'right' })
  await expect.poll(() => opacity(page, '.q-front')).toBe('1')
})

test('a right press on the header or on a window hides nothing', async ({ page }) => {
  await open(page, { reducedMotion: 'true' })
  for (const target of [page.getByRole('button', { name: q.appHeader.settings, exact: true }), page.getByRole('heading', { name: 'My Lists' })]) {
    await target.hover()
    await page.mouse.down({ button: 'right' })
    expect(await opacity(page, '.q-front')).toBe('1')
    await page.mouse.up({ button: 'right' })
  }
})

test('reduced motion hides at once, with no fade', async ({ page }) => {
  await open(page, { reducedMotion: 'true' })
  expect(await duration(page)).toBe('0s')
  await hold(page, BESIDE)
  expect(await opacity(page, '.q-front')).toBe('0')
  await page.mouse.up({ button: 'right' })
  expect(await opacity(page, '.q-front')).toBe('1')
})

test('eX-Zed’s strip under the header hides with the header', async ({ page }) => {
  await open(page, { theme: 'exzed', reducedMotion: 'true' })
  const strip = ".q-backdrop > [data-slot='header']"
  await hold(page, BESIDE)
  expect(await opacity(page, '.q-front')).toBe('0')
  expect(await opacity(page, strip)).toBe('0')
  await page.mouse.up({ button: 'right' })
  expect(await opacity(page, strip)).toBe('1')
})

test('Moebius’s frame stays through a hold: the header’s line goes, and the box’s top line closes it at the top of the screen (M-005)', async ({ page }) => {
  await open(page, { theme: 'moebius', reducedMotion: 'true' })
  await page.setViewportSize({ width: 3000, height: 800 })
  const art = page.locator(".q-backdrop > [data-slot='art']")

  await hold(page, BESIDE)
  expect(await opacity(page, '.q-front')).toBe('0')
  await expect(art).toHaveCSS('border-top-width', '2px')
  await expect(art).toHaveCSS('opacity', '1')
  expect((await art.boundingBox())!.y).toBe(0)
  await page.mouse.up({ button: 'right' })
})

/*
 * Task 67.2: nothing is closed or changed while hidden. A popover, a sheet over its scrim and the Edit window each come back as they were,
 * and neither a key, the wheel nor another press reaches them meanwhile.
 */
const focused = (page: Page) => page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120))

test('an open popover comes back open, its focus kept; Esc does nothing while hidden; a left press outside still closes it', async ({ page }) => {
  await open(page, { reducedMotion: 'true' })
  await page.locator('.q-skin-btn').click()
  const pop = page.locator('.q-pop')
  await expect(pop).toBeVisible()
  await page.keyboard.press('Tab')
  const before = await focused(page)

  await hold(page, BESIDE)
  expect(await opacity(page, '.q-front')).toBe('0')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Tab')
  await page.mouse.up({ button: 'right' })

  await expect(pop).toBeVisible()
  expect(await focused(page)).toBe(before)

  await page.mouse.click(BESIDE.x, BESIDE.y)
  await expect(pop).toHaveCount(0)
})

test('a sheet stays open over its scrim through a hold; a left press while hidden reaches nothing, and one afterwards still closes it', async ({ page }) => {
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  await open(page, { reducedMotion: 'true' })
  const surprise = page.getByRole('button', { name: 'Surprise Me' })
  await surprise.click()
  const sheet = page.locator('.q-sheet')
  await expect(sheet).toBeVisible()
  const veil = (await page.locator('.q-scrim').boundingBox())!
  // The strip of the veil beside the sheet and the rows.
  const onVeil = { x: veil.x + 6, y: veil.y + veil.height - 6 }
  const close = (await sheet.getByRole('button', { name: q.common.close }).boundingBox())!

  await hold(page, onVeil)
  expect(await opacity(page, '.q-front')).toBe('0')
  await page.mouse.move(close.x + close.width / 2, close.y + close.height / 2)
  await page.mouse.down({ button: 'left' })
  await page.mouse.up({ button: 'left' })
  await page.mouse.up({ button: 'right' })
  await expect.poll(() => opacity(page, '.q-front')).toBe('1')
  await expect(sheet).toBeVisible()

  await page.mouse.click(onVeil.x, onVeil.y)
  await expect(sheet).toHaveCount(0)
})

test('the Edit window keeps its unsaved text, focus and scroll; typing, Esc and the wheel do nothing while hidden', async ({ page }) => {
  const title = `e2e peek ${test.info().project.name} ${Date.now()} ${Math.random().toString(36).slice(2, 6)}`
  const list = (await (await page.request.post('/api/lists', { data: { title, mediaType: 'movie' } })).json()) as { id: string }

  try {
    await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: [{ title: 'Crime Story', timeToConsumeMinutes: 107 }] } })
    await open(page, { reducedMotion: 'true' })
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.getByRole('button', { name: 'Edit Crime Story' }).click()
    const note = page.locator('textarea.q-edit-note')
    const text = Array.from({ length: 30 }, (_, line) => `line ${line}`).join('\n')
    await note.click()
    await note.fill(text)
    const state = () => note.evaluate((field: HTMLTextAreaElement) => ({ value: field.value, focused: field === document.activeElement, scroll: field.scrollTop, caret: field.selectionStart }))
    await note.evaluate((field: HTMLTextAreaElement) => (field.scrollTop = 40))
    const before = await state()
    expect(before.scroll).toBeGreaterThan(0)
    const at = (await note.boundingBox())!

    await hold(page, BESIDE)
    expect(await opacity(page, '.q-front')).toBe('0')
    await page.keyboard.type('unseen')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
    await page.mouse.wheel(0, 200)
    // The wheel is handled out of step with the call: give it the frames it would need to scroll.
    await page.waitForTimeout(300)
    expect(await state()).toEqual(before)
    await page.mouse.up({ button: 'right' })
    await expect.poll(() => opacity(page, '.q-front')).toBe('1')
    expect(await state()).toEqual(before)

    // Keys and the wheel are the app's again.
    await page.mouse.wheel(0, 200)
    await expect.poll(async () => (await state()).scroll).toBeGreaterThan(before.scroll)
    await page.mouse.click(BESIDE.x, BESIDE.y)
    await expect(page.locator('.q-pop')).toHaveCount(0)
  } finally {
    await page.request.delete(`/api/lists/${list.id}`)
  }
})

/* Task 67.3: a toast's time stops while hidden. */
test('an Undo toast held longer than it lasts is still there afterwards, then goes', async ({ page }) => {
  const title = `e2e peek toast ${test.info().project.name} ${Date.now()} ${Math.random().toString(36).slice(2, 6)}`
  const list = (await (await page.request.post('/api/lists', { data: { title, mediaType: 'movie' } })).json()) as { id: string }

  try {
    await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: [{ title: 'Alpha', timeToConsumeMinutes: 30 }, { title: 'Beta', timeToConsumeMinutes: 30 }] } })
    await open(page, { reducedMotion: 'true' })
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.getByRole('button', { name: q.list.itemActions.remove('Beta') }).click()
    const undo = page.locator('.q-toast').getByRole('button', { name: q.list.itemActions.undo })
    await expect(undo).toBeVisible()

    await hold(page, BESIDE)
    // Longer than the toast's whole five seconds.
    await page.waitForTimeout(5500)
    await page.mouse.up({ button: 'right' })
    await expect(undo).toBeVisible()
    await expect(page.locator('.q-toast')).toHaveCount(0, { timeout: 8000 })
  } finally {
    await page.request.delete(`/api/lists/${list.id}`)
  }
})

import { expect, test, type Page } from '@playwright/test'
import { useHomeFixture } from './fixtures.js'

/** Task 70.4 (M-005), in both engines: the skin's one picture behind the app and the paper header. Reads only. */
const MOEBIUS_ART = /\/(s\d\d-[a-z]+)[^/]*\.webp/

async function open(page: Page, preferences: Record<string, string>) {
  const art: string[] = []
  page.on('request', (request) => {
    const found = MOEBIUS_ART.exec(request.url())
    if (found) art.push(found[1]!)
  })
  await useHomeFixture(page)
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries(preferences))
  await page.goto('/')
  await expect(page.locator('.q-home-row').first()).toBeVisible({ timeout: 15_000 })
  await page.waitForLoadState('networkidle')
  return art
}

const box = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((node) => {
    const { left, right, top, height, width } = node.getBoundingClientRect()
    return { left: Math.round(left), right: Math.round(right), top: Math.round(top), height: Math.round(height), width: Math.round(width) }
  })

for (const [skin, file] of [
  ['moebius-05', 's05-cell'],
  ['moebius-12', 's12-altair'],
] as const) {
  test(`${skin} asks for its own picture and no other`, async ({ page }) => {
    const art = await open(page, { theme: 'moebius', moebiusSkin: skin })

    await expect.poll(() => art.length).toBeGreaterThan(0)
    expect([...new Set(art)]).toEqual([file])
    await expect(page.locator('.q-atmo')).toHaveCount(0)
  })
}

for (const [theme, preferences] of [
  ['Quantum', {}],
  ['eX-Zed', { theme: 'exzed' }],
] as const) {
  test(`${theme} asks for no Moebius picture`, async ({ page }) => {
    expect(await open(page, preferences)).toEqual([])
  })
}

test('the header is a 56px paper band with a 2px ink line, and the picture reaches up behind it', async ({ page }) => {
  await open(page, { theme: 'moebius', moebiusSkin: 'moebius-01' })
  const header = await page.locator('.q-appheader').evaluate((node) => {
    const style = getComputedStyle(node)
    return { height: style.height, line: style.borderBottomWidth, lineColor: style.borderBottomColor, ground: style.backgroundColor }
  })
  // What is drawn on the paper is ink: the icons, the wordmark's letters and the skin button's triangle.
  const colour = (selector: string) => page.locator(selector).first().evaluate((node) => getComputedStyle(node).color)
  const ink = await colour('.q-appheader .q-icon-btn')

  expect(header.height).toBe('56px')
  expect(header.line).toBe('2px')
  expect(header.lineColor).toBe(ink)
  expect(header.ground).not.toBe(ink)
  expect(await colour('.q-appheader .q-wordmark > span')).toBe(ink)
  expect(await colour('.q-appheader .q-skin-caret')).toBe(ink)
  expect((await box(page, ".q-backdrop > [data-slot='art']")).top).toBe(0)
})

for (const width of [1080, 1920, 3000]) {
  test(`at ${width}px the header’s ends line up with the window’s sides, and the picture stops at 2560px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await open(page, { theme: 'moebius', moebiusSkin: 'moebius-01' })

    const window = await box(page, '.q-stage .q-layer')
    expect((await box(page, '.q-appheader .q-wordmark')).left).toBe(window.left)
    expect((await box(page, '.q-appheader .tools')).right).toBe(window.right)
    const art = await box(page, ".q-backdrop > [data-slot='art']")
    expect(art.width).toBe(Math.min(width, 2560))
    expect(art.left).toBe((width - art.width) / 2)
  })
}

test('the keyboard’s ring on the header is ink', async ({ page }) => {
  await open(page, { theme: 'moebius', moebiusSkin: 'moebius-01' })
  const settings = page.getByRole('button', { name: 'Settings' })
  // The ring is the keyboard's: reach the button by Tab, from the one before it.
  await page.locator('.q-appheader .q-skin-btn').focus()
  await page.keyboard.press(test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab')

  await expect(settings).toBeFocused()
  const ring = await settings.evaluate((node) => ({ style: getComputedStyle(node).outlineStyle, color: getComputedStyle(node).outlineColor, ink: getComputedStyle(node).color }))
  expect(ring.style).toBe('solid')
  expect(ring.color).toBe(ring.ink)
})

test('the header’s ink stays on the paper: a window’s icon button is drawn in the icon colour, which reads on the dark ground', async ({ page }) => {
  await open(page, { theme: 'moebius', moebiusSkin: 'moebius-01' })
  const colour = (selector: string) => page.locator(selector).first().evaluate((node) => getComputedStyle(node).color)
  const icon = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('span'))
    probe.style.color = 'var(--c-icon-ink)'
    const found = getComputedStyle(probe).color
    probe.remove()
    return found
  })

  expect(await colour('.q-layer .q-icon-btn')).toBe(icon)
  expect(await colour('.q-layer .q-icon-btn')).not.toBe(await colour('.q-appheader .q-icon-btn'))
})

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

/*
 * M-005 (changed 2026-12-28): the picture's box is at most 2560 real pixels wide whatever the zoom, or as wide as the window's height needs, and the app is
 * as wide as it. The sizes are a 3440 x 1440 and a 4K screen, and the windows the header's test always had.
 */
const SCREENS = [
  { scale: 1, windows: [[1080, 900, 1080], [1920, 900, 1920], [3000, 900, 2560], [3440, 1440, 2560], [3840, 2160, 3456]] },
  { scale: 1.25, windows: [[2752, 1152, 2048], [3072, 1728, 2765]] },
  { scale: 1.5, windows: [[2293, 960, 1707], [2560, 1440, 2304]] },
  { scale: 2, windows: [[1440, 900, 1440], [1720, 720, 1280], [1920, 1080, 1728]] },
] as const

for (const { scale, windows } of SCREENS) {
  test.describe(`at scale ${scale}`, () => {
    test.use({ deviceScaleFactor: scale })

    for (const [width, height, wide] of windows) {
      test(`${width} x ${height}: the picture and the app are ${wide}px wide, on the bottom edge`, async ({ page }) => {
        await page.setViewportSize({ width, height })
        await open(page, { theme: 'moebius', moebiusSkin: 'moebius-01' })

        const art = await box(page, ".q-backdrop > [data-slot='art']")
        expect(Math.abs(art.width - wide)).toBeLessThanOrEqual(1)
        expect(Math.abs(art.left - (width - art.width) / 2)).toBeLessThanOrEqual(1)
        expect([art.top, art.height]).toEqual([0, height])
        await expect(page.locator(".q-backdrop > [data-slot='art']")).toHaveCSS('background-position', '50% 100%')
        expect(Math.abs((await box(page, '.q-shell')).width - art.width)).toBeLessThanOrEqual(1)

        await expectFrame(page, wide < width ? wide : null)

        const window = await box(page, '.q-stage .q-layer')
        expect((await box(page, '.q-appheader .q-wordmark')).left).toBe(window.left)
        expect((await box(page, '.q-appheader .tools')).right).toBe(window.right)
      })
    }
  })
}

/*
 * The frame (M-005, 72.4b): where paper shows beside the box, a 2px ink line inside it on all four sides, and the header's line only as wide as it; where the
 * picture fills the width, the header's line alone, right across.
 */
async function expectFrame(page: Page, wide: number | null) {
  // WebKit snaps a line to whole screen pixels: 2px reads as 1.6px at 125%.
  const line = /^(1\.6|2)px$/
  // Waited for: a resize reaches the page after the call that made it.
  await expect(page.locator(".q-backdrop > [data-slot='art']")).toHaveCSS('border-top-width', wide === null ? '0px' : line)
  const art = await page.locator(".q-backdrop > [data-slot='art']").evaluate((node) => {
    const style = getComputedStyle(node)
    return { widths: [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth], color: style.borderTopColor }
  })
  const header = await page.locator('.q-appheader').evaluate((node) => {
    const style = getComputedStyle(node)
    return { line: style.borderBottomWidth, color: style.borderBottomColor, image: style.backgroundImage, size: style.backgroundSize, ink: style.color }
  })
  const ink = await page.locator('.q-appheader .q-icon-btn').first().evaluate((node) => getComputedStyle(node).color)

  expect(header.line).toMatch(line)
  if (wide === null) {
    expect(art.widths).toEqual(['0px', '0px', '0px', '0px'])
    expect(header.color).toBe(ink)
    expect(header.image).toBe('none')
    return
  }
  expect(art.widths).toEqual([header.line, header.line, header.line, header.line])
  expect(art.color).toBe(ink)
  expect(header.color).toBe('rgba(0, 0, 0, 0)')
  expect(header.image).toContain(ink)
  const [across, down] = header.size.split(' ').map(parseFloat)
  expect(Math.abs(across! - wide)).toBeLessThanOrEqual(1)
  expect(down).toBe(2)
}

test.describe('the frame’s colour and its coming and going', () => {
  // One scale in both engines: the widths here are those of 100%.
  test.use({ deviceScaleFactor: 1 })

  for (const skin of ['moebius-01', 'moebius-12']) {
    test(`${skin}: the frame is the skin’s ink, and goes and comes with the window’s size and the theme`, async ({ page }) => {
      await page.setViewportSize({ width: 3000, height: 900 })
      await open(page, { theme: 'moebius', moebiusSkin: skin })
      await expectFrame(page, 2560)

      await page.setViewportSize({ width: 1440, height: 900 })
      await expectFrame(page, null)
      await page.setViewportSize({ width: 3000, height: 900 })
      await expectFrame(page, 2560)
    })
  }
})

test.describe('the jump rail in the box', () => {
  test.use({ deviceScaleFactor: 2 })

  test('its room ends at the picture’s sides, and it is right after a resize that changes the box alone', async ({ page }, info) => {
    const items = Array.from({ length: 30 }, (_, n) => `  - { title: "Episode ${n}", minutes: 30, group: "Season ${Math.floor(n / 10)}" }`).join('\n')
    const title = `Boxed ${info.project.name} ${Date.now()} ${Math.random().toString(36).slice(2, 7)}`
    const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: "${title}"\ncategory: movie\nitems:\n${items}\n` } })
    const { id } = (await made.json()) as { id: string }
    try {
      // 3000 wide, but the box is 1440: no room beside the window, so the rail stays inside.
      await page.setViewportSize({ width: 3000, height: 900 })
      await page.addInitScript(() => localStorage.setItem('theme', 'moebius'))
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: title }).click()
      await page.locator('.q-item').first().waitFor()
      await expect(page.locator('.q-rail-out')).toHaveCount(0)

      // Taller, not wider: the box grows to 2080, and the rail goes outside, within it.
      await page.setViewportSize({ width: 3000, height: 1300 })
      await expect(page.locator('.q-rail-out')).toBeVisible()
      const art = await box(page, ".q-backdrop > [data-slot='art']")
      const rail = await box(page, '.q-rail-out')
      expect(art.width).toBe(2080)
      expect(rail.left).toBeGreaterThanOrEqual(art.left)
      expect(rail.right).toBeLessThanOrEqual(art.right)

      await page.setViewportSize({ width: 3000, height: 900 })
      await expect(page.locator('.q-rail-out')).toHaveCount(0)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
})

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

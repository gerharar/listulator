import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * A covered window's tab lights under the pointer (Phase 64.6; H-051 for Quantum, X-045 item 2 for eX-Zed), in every skin of both themes and both engines. The tab is a control (it brings the window
 * back), and on Jouhou its hover (`hover`) equalled its fill, so nothing showed.
 *  - Quantum: under the pointer and on keyboard focus the tab takes the `hover` wash over its `fill` and its label goes `ink2` to `ink`; at rest unchanged; no edge.
 *  - eX-Zed: under the pointer the `acc` block (fill and the 4px edge) with `acc-ink` words (not `acc-dim`); keyboard focus is the 2px `acc` ring, the tab staying paper with `ctl` words (X-035).
 * Both covered tabs are read (one back, two back). Real writes on the dev server, removed in an `afterEach`; the title carries the worker's index, because tests that start in the same millisecond would otherwise share one.
 */
const QUANTUM_SKINS = ['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone', 'light-grey']
const EXZED_SKINS = ['exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1d', 'exzed-1e', 'exzed-1l']

async function makeList(request: APIRequestContext, title: string) {
  const rows = ['One', 'Two', 'Three'].map((name) => `  - { title: "Item ${name}", minutes: 30, group: "Season 1" }`)
  const made = await request.post('/api/lists/from-file', { data: { yaml: `title: ${title}\ncategory: movie\nitems:\n${rows.join('\n')}\n` } })
  expect(made.status()).toBe(201)
  return (await made.json()).id as string
}

/** Home, a list over it and Settings over the list: two covered tabs. */
async function stack(page: Page, title: string, preferences: Record<string, string>) {
  await page.setViewportSize({ width: 1920, height: 900 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries({ ...preferences, reducedMotion: 'true' }))
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator('.q-item').first().waitFor()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.locator('.q-layer:not(.covered)').first().waitFor()
  await expect(page.locator('.q-layer-tab')).toHaveCount(2)
}

type Look = { background: string; image: string; color: string; edge: string[]; widths: string[]; bottom: string; outline: string }

const look = (page: Page, at: number): Promise<Look> =>
  page.locator('.q-layer-tab').nth(at).evaluate((tab) => {
    const s = getComputedStyle(tab)
    return {
      background: s.backgroundColor,
      image: s.backgroundImage,
      color: s.color,
      edge: [s.borderTopColor, s.borderRightColor, s.borderLeftColor],
      // A border of no width follows `currentColor`, so its colour moves with the label; what an edge is, is its width and the one line Quantum draws (the bottom, `line`).
      widths: [s.borderTopWidth, s.borderRightWidth, s.borderLeftWidth, s.borderBottomWidth],
      bottom: s.borderBottomColor,
      outline: `${s.outlineWidth} ${s.outlineStyle} ${s.outlineColor}`,
    }
  })

/** What a role resolves to, as the browser writes a colour: the token on `html`, through a probe element. */
const colourOf = (page: Page, token: string) =>
  page.evaluate((name) => {
    const probe = document.createElement('i')
    probe.style.color = `var(${name})`
    document.body.appendChild(probe)
    const resolved = getComputedStyle(probe).color
    probe.remove()
    return resolved
  }, token)

/** One pixel of the tab's strip beside its label, in [r, g, b, a], so a wash that is the fill's own colour (Jouhou's old hover) cannot pass. */
async function pixelOf(page: Page, at: number) {
  const box = (await page.locator('.q-layer-tab').nth(at).boundingBox())!
  const png = await page.screenshot({ clip: { x: Math.round(box.x + box.width - 80), y: Math.round(box.y + 8), width: 8, height: 2 } })
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d')!
    context.drawImage(bitmap, 0, 0)
    return Array.from(context.getImageData(Math.floor(bitmap.width / 2), 0, 1, 1).data)
  }, png.toString('base64'))
}

/** The pointer on the tab's top strip (the window in front covers the lower part of a tab), then away to the page's header. */
const pointOn = (page: Page, at: number) => page.locator('.q-layer-tab').nth(at).hover({ position: { x: 24, y: 6 } })
const pointAway = (page: Page) => page.mouse.move(2, 2)

/** Keyboard focus, as a Tab key would give it: a real Tab first, so that something holds keyboard focus (WebKit on a Mac tabs to buttons with Option), then on to the tab, which inherits it. */
async function focusByKey(page: Page, at: number) {
  await pointAway(page)
  await page.keyboard.press(test.info().project.name === 'webkit' ? 'Alt+Tab' : 'Tab')
  await page.locator('.q-layer-tab').nth(at).focus()
  expect(await page.locator('.q-layer-tab').nth(at).evaluate((tab) => tab.matches(':focus-visible'))).toBe(true)
}

const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

for (const skin of QUANTUM_SKINS) {
  test.describe(`Quantum, skin ${skin}: a covered tab lights under the pointer and on keyboard focus (H-051)`, () => {
    let title = ''
    let id = ''

    test.beforeEach(async ({ page }) => {
      title = `e2e tab hover ${skin} ${test.info().project.name} ${Date.now()} w${test.info().parallelIndex}`
      id = await makeList(page.request, title)
      await stack(page, title, { theme: 'quantum', skin })
    })

    test.afterEach(async ({ page }) => {
      await page.request.delete(`/api/lists/${id}`)
    })

    for (const at of [0, 1]) {
      test(`tab ${at}: the hover wash over the fill, the label in full ink, and nothing changed at rest`, async ({ page }) => {
        const rest = await look(page, at)
        const restPixel = await pixelOf(page, at)
        const ink = await colourOf(page, '--ink')
        const wash = await colourOf(page, '--hover')

        await pointOn(page, at)
        const lit = await look(page, at)
        // The fill stays under the wash: a gradient layer of the wash colour over the same background colour.
        expect(lit.background).toBe(rest.background)
        expect(lit.image).toContain('linear-gradient')
        expect(lit.image).toContain(wash)
        expect(lit.color).toBe(ink)
        expect(lit.color, 'the label was ink2 at rest').not.toBe(rest.color)
        expect({ widths: lit.widths, bottom: lit.bottom }, 'no edge is drawn: the borders are as they were').toEqual({ widths: rest.widths, bottom: rest.bottom })
        // Seen, not only declared: a pixel of the strip differs from the one at rest.
        expect(await pixelOf(page, at)).not.toEqual(restPixel)

        await pointAway(page)
        expect(await look(page, at), 'at rest nothing changes').toEqual(rest)
      })

      test(`tab ${at}: keyboard focus is the same wash and ink`, async ({ page }) => {
        const rest = await look(page, at)
        const ink = await colourOf(page, '--ink')

        await focusByKey(page, at)
        const lit = await look(page, at)
        expect(lit.image).toContain('linear-gradient')
        expect(lit.color).toBe(ink)
        expect(lit.background).toBe(rest.background)

        await blur(page)
        await pointAway(page)
        expect((await look(page, at)).image, 'at rest nothing changes').toBe(rest.image)
      })
    }
  })
}

for (const skin of EXZED_SKINS) {
  test.describe(`eX-Zed, skin ${skin}: a covered tab under the pointer is the acc block (X-045)`, () => {
    let title = ''
    let id = ''

    test.beforeEach(async ({ page }) => {
      title = `e2e tab hover ${skin} ${test.info().project.name} ${Date.now()} w${test.info().parallelIndex}`
      id = await makeList(page.request, title)
      await stack(page, title, { theme: 'exzed', exzedSkin: skin, skin: 'dark-orange' })
    })

    test.afterEach(async ({ page }) => {
      await page.request.delete(`/api/lists/${id}`)
    })

    for (const at of [0, 1]) {
      test(`tab ${at}: under the pointer the fill and the edge are acc and the words acc-ink; at rest paper, frame and ctl`, async ({ page }) => {
        const rest = await look(page, at)
        const [acc, accInk, accDim, ctl, paper, frame] = await Promise.all(['--zx-acc', '--zx-acc-ink', '--zx-acc-dim', '--zx-ctl', '--zx-paper', '--zx-frame'].map((token) => colourOf(page, token)))
        expect(rest).toMatchObject({ background: paper, color: ctl, edge: [frame, frame, frame] })
        // The two roles must differ from what the tab is at rest, or a lit tab would show nothing.
        expect(acc).not.toBe(paper)
        expect(accInk).not.toBe(acc)

        await pointOn(page, at)
        const lit = await look(page, at)
        expect(lit.background).toBe(acc)
        expect(lit.background, 'not the dim block, which is a tab or chip not chosen').not.toBe(accDim === acc ? '' : accDim)
        expect(lit.color).toBe(accInk)
        expect(lit.edge, 'the 4px edge is acc too').toEqual([acc, acc, acc])
        expect(lit.image).toBe('none')

        await pointAway(page)
        expect(await look(page, at), 'at rest nothing changes').toEqual(rest)
      })

      test(`tab ${at}: keyboard focus is the 2px acc ring, not the block (X-035); the tab stays paper with ctl words`, async ({ page }) => {
        const rest = await look(page, at)
        const acc = await colourOf(page, '--zx-acc')

        await focusByKey(page, at)
        const focused = await look(page, at)
        expect(focused.outline).toBe(`2px solid ${acc}`)
        expect(focused.background).toBe(rest.background)
        expect(focused.color).toBe(rest.color)
        expect(focused.edge).toEqual(rest.edge)

        await blur(page)
        expect(await look(page, at), 'at rest nothing changes').toMatchObject({ background: rest.background, color: rest.color, edge: rest.edge })
      })
    }
  })
}

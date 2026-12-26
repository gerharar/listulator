import { expect, test, type Page } from '@playwright/test'
import { useHomeFixture } from './fixtures.js'

/**
 * X-056 (task 68.2), in both engines: eX-Zed's layer during the hold. Reads only.
 */
/** Design's four sizes (odd widths among them), and each side of the small heart's two thresholds. */
const SIZES = [
  [1184, 600],
  [1440, 820],
  [1921, 1001],
  [2560, 1360],
] as const
const BESIDE = { x: 2, y: 300 }

async function open(page: Page, skin: string, width: number, height: number) {
  await useHomeFixture(page)
  await page.setViewportSize({ width, height })
  await page.addInitScript(
    (entries) => {
      for (const [key, value] of entries) localStorage.setItem(key, value)
    },
    Object.entries({ theme: 'exzed', exzedSkin: skin, reducedMotion: 'true' }),
  )
  await page.goto('/')
  await expect(page.locator('.q-home-row').first()).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('html')).toHaveAttribute('data-theme', skin)
}

const down = async (page: Page) => {
  await page.mouse.move(BESIDE.x, BESIDE.y)
  await page.mouse.down({ button: 'right' })
}
const up = (page: Page) => page.mouse.up({ button: 'right' })
const layer = (page: Page) => page.locator('.q-peek-art')

/** Holds once the files are ready: a hold that begins before that shows the plain background, so try again. */
async function holdWithLayer(page: Page) {
  await expect(async () => {
    await up(page)
    await down(page)
    await expect(layer(page)).toBeVisible({ timeout: 500 })
  }).toPass({ timeout: 10_000 })
}

const box = (page: Page, pseudo: '::before' | '::after') =>
  layer(page).evaluate((node, which) => {
    const style = getComputedStyle(node, which)

    return {
      left: parseFloat(style.left),
      top: parseFloat(style.top),
      width: parseFloat(style.width),
      height: parseFloat(style.height),
      art: /[a-z-]+[0-9]?\.png/.exec(style.backgroundImage)?.[0],
    }
  }, pseudo)

for (const [width, height] of [...SIZES, [1079, 900], [1080, 768], [1300, 767]] as const) {
  test(`Lode at ${width}×${height}: the heart is centred, on the wall’s joints, and its own size`, async ({
    page,
  }) => {
    await open(page, 'exzed-1d', width, height)
    await expect(layer(page)).toHaveCount(0)
    await holdWithLayer(page)
    const small = width < 1080 || height < 768
    const [w, h] = small ? [600, 504] : [840, 672]
    const app = Math.min(width, 2560)
    expect(await box(page, '::before')).toEqual({
      left: Math.round((app - w) / 2 / 60) * 60,
      top: Math.round((height - h) / 2 / 42) * 42,
      width: w,
      height: h,
      art: `lode-heart-${small ? 6 : 8}.png`,
    })
    await up(page)
    await expect(layer(page)).toBeHidden()
  })
}

/** X-056 item 3: each stripe element holds the line twice, at rest and held alike. */
for (const skin of ['exzed-1a', 'exzed-1b']) {
  for (const [width, height] of SIZES) {
    test(`${skin} at ${width}×${height}: each stripe goes on at all times, and the hold draws nothing of its own`, async ({
      page,
    }) => {
      await open(page, skin, width, height)
      const copies = () =>
        page.locator('.q-backdrop > [data-slot="sides"]').evaluate((node) =>
          ['::before', '::after'].map((pseudo) => {
            const style = getComputedStyle(node, pseudo)

            return {
              width: style.width,
              position: style.backgroundPosition,
              files: style.backgroundImage.match(/side-stripes\.png/g)?.length,
            }
          }),
        )
      const atRest = await copies()
      expect(atRest.map((copy) => [copy.width, copy.files])).toEqual([
        ['4512px', 2],
        ['4512px', 2],
      ])

      await down(page)
      await expect
        .poll(() =>
          page.evaluate(() => getComputedStyle(document.querySelector('.q-front')!).opacity),
        )
        .toBe('0')
      await expect(layer(page)).toHaveCount(0)
      expect(await copies()).toEqual(atRest)
      await up(page)
    })
  }
}

test('Lotus has no layer', async ({ page }) => {
  await open(page, 'exzed-1l', 1440, 820)
  await page.waitForTimeout(1500)
  await down(page)
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.querySelector('.q-front')!).opacity))
    .toBe('0')
  await expect(layer(page)).toHaveCount(0)
  await up(page)
})

test('a changed skin brings its own layer at the next hold', async ({ page }) => {
  await open(page, 'exzed-1d', 1440, 820)
  await holdWithLayer(page)
  await up(page)
  await page.locator('.q-skin-btn').click()
  await page.locator('.q-pop .q-pop-menu button').nth(3).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'exzed-1c')
  await holdWithLayer(page)
  await expect(page.locator('.q-peek-scene > [data-piece="rocket"]')).toBeVisible()
  await up(page)
})

/** The scene's own size: the app's box on even px, at half that from 2368 × 1200, where it is drawn twice as large. */
const sceneOf = (width: number, height: number) => {
  const zoom = width >= 2368 && height >= 1200 ? 2 : 1
  const even = (value: number) => Math.floor(value / 2) * 2

  return { zoom, W: even(Math.min(width, 2560) / zoom), H: even(height / zoom), even }
}

/** Each piece's left and top in the scene's own px, `null` for one not drawn. */
const placed = (page: Page, zoom: number) =>
  page.evaluate((by) => {
    const scene = document.querySelector('.q-peek-scene')!.getBoundingClientRect()

    return {
      width: scene.width / by,
      height: scene.height / by,
      pieces: Object.fromEntries(
        [...document.querySelectorAll<HTMLElement>('.q-peek-scene > [data-piece]')].map((piece) => [
          piece.dataset['piece']!,
          getComputedStyle(piece).display === 'none'
            ? null
            : [
                (piece.getBoundingClientRect().left - scene.left) / by,
                (piece.getBoundingClientRect().top - scene.top) / by,
              ],
        ]),
      ),
    }
  }, zoom)

/** X-056 items 4 and 5, at design's sizes, an odd one, and each side of every threshold (1304 and 1400 wide, 2368 × 1200). */
const SCENE_SIZES = [
  ...SIZES,
  [1303, 800],
  [1304, 800],
  [1399, 800],
  [1400, 800],
  [2367, 1200],
  [2368, 1199],
  [2368, 1200],
] as const

for (const [width, height] of SCENE_SIZES) {
  test(`Xen at ${width}×${height}: the scene’s pieces stand where X-056 puts them`, async ({
    page,
  }) => {
    await open(page, 'exzed-1c', width, height)
    await holdWithLayer(page)
    const { zoom, W, H, even } = sceneOf(width, height)
    const mid = even(W / 2)
    const rocket = mid - 122
    const stand = H - 28
    const gap = even(Math.min(140, (W - 1400) / 4))
    expect(await placed(page, zoom)).toEqual({
      width: W,
      height: H,
      pieces: {
        parapet: [0, stand],
        ground: [320, H - 58],
        left: [0, H - 1428],
        right: [W - 320, H - 1428],
        planet: [even(Math.min(mid + 120, W - 544)), even(Math.max(32, H * 0.09))],
        dome: W >= 1400 ? [rocket - gap - 220, stand - 126] : null,
        dish: W >= 1400 ? [rocket + 276 + gap, stand - 170] : null,
        rocket: [rocket, stand - 296],
      },
    })
    await up(page)
  })

  test(`Ikigai at ${width}×${height}: the sea, the shores and what stands between them are where X-056 puts them`, async ({
    page,
  }) => {
    await open(page, 'exzed-1e', width, height)
    await holdWithLayer(page)
    const { zoom, W, H, even } = sceneOf(width, height)
    const sea = H - 126
    const to = W - 332
    const room = to - 352
    const free = room - 160 - 316
    const island = room >= 620 ? 512 + even((free * 2) / 3) : 352 + even((room - 316) / 2)
    expect(await placed(page, zoom)).toEqual({
      width: W,
      height: H,
      pieces: {
        sea: [352, sea],
        join: [352, sea],
        left: [0, H + 6 - 1400],
        right: [to, H + 6 - 1400],
        serpent: room >= 620 ? [352 + even(free / 3), H - 166] : null,
        island: [island, H - 338],
        balloon: [Math.min(island + 276, to - 106), even(Math.max(80, H * 0.2))],
      },
    })
    const strip = ((((W - 684) / 2 - 48) % 48) + 48) % 48
    expect(
      await page
        .locator('.q-peek-scene > [data-piece="join"]')
        .evaluate(
          (node) =>
            parseFloat(
              getComputedStyle(node).backgroundPositionY.replace(/^calc\((.*)\)$/, '$1'),
            ) || 0,
        ),
    ).toBe(strip ? -132 * strip : 0)
    await up(page)
  })
}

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

/** X-057: what a picture is multiplied by, for a 2px and a 3px art pixel, at the screen's scale. 1 at 100% and 200%. */
const factors = (page: Page) =>
  page.evaluate(() => {
    const whole = (cell: number) => Math.floor(cell * devicePixelRatio + 0.5 + 1e-9) / (cell * devicePixelRatio)

    return { two: whole(2), three: whole(3) }
  })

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

/** The heart at rest of the hold: design's size and joints times the factor of the 3px art, and the larger one only where it fits at that size. */
async function lodeHeart(page: Page, width: number, height: number) {
  await open(page, 'exzed-1d', width, height)
  await expect(layer(page)).toHaveCount(0)
  await holdWithLayer(page)
  const { three: f } = await factors(page)
  const small = width < 840 * f + 240 || height < 672 * f + 96
  const [w, h] = small ? [600 * f, 504 * f] : [840 * f, 672 * f]
  const app = Math.min(width, 2560)
  const drawn = await box(page, '::before')
  const expected = { left: Math.round((app - w) / 2 / (60 * f)) * 60 * f, top: Math.round((height - h) / 2 / (42 * f)) * 42 * f, width: w, height: h }
  for (const [side, value] of Object.entries(expected)) expect(drawn[side as keyof typeof expected], side).toBeCloseTo(value, 0)
  expect(drawn.art).toBe(`lode-heart-${small ? 6 : 8}.png`)
  await up(page)
  await expect(layer(page)).toBeHidden()
}

for (const [width, height] of [...SIZES, [1079, 900], [1080, 768], [1300, 767]] as const) {
  test(`Lode at ${width}×${height}: the heart is centred, on the wall’s joints, and its own size`, async ({ page }) => {
    await lodeHeart(page, width, height)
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

/** The scene's own size: the app's box divided by the factor of the 2px art, on even px; drawn at that factor. One size on every screen (X-057). */
const sceneOf = async (page: Page, width: number, height: number) => {
  const { two: zoom, three } = await factors(page)
  const even = (value: number) => Math.floor(value / 2 + 1e-6) * 2

  return { zoom, stars: 510 * (three / zoom), W: even(Math.min(width, 2560) / zoom), H: even(height / zoom), even }
}

/** Each piece's left and top in the scene's own px, `null` for one not drawn. */
const placed = (page: Page, zoom: number) =>
  page.evaluate((by) => {
    const node = document.querySelector<HTMLElement>('.q-peek-scene')!
    const scene = node.getBoundingClientRect()
    /** To a tenth: a scaled box comes back a hair off the number it was given. */
    const at = (value: number) => Math.round((value / by) * 10) / 10

    return {
      width: at(scene.width),
      height: at(scene.height),
      stars: parseFloat(getComputedStyle(node).backgroundSize),
      pieces: Object.fromEntries(
        [...document.querySelectorAll<HTMLElement>('.q-peek-scene > [data-piece]')].map((piece) => [
          piece.dataset['piece']!,
          getComputedStyle(piece).display === 'none'
            ? null
            : [
                at(piece.getBoundingClientRect().left - scene.left),
                at(piece.getBoundingClientRect().top - scene.top),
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
  // Where the scene was doubled until X-057.
  [2368, 1200],
  [2560, 1440],
] as const

async function xenScene(page: Page, width: number, height: number) {
  await open(page, 'exzed-1c', width, height)
  await holdWithLayer(page)
  const { zoom, stars, W, H, even } = await sceneOf(page, width, height)
  const mid = even(W / 2)
  const rocket = mid - 122
  const stand = H - 28
  const gap = even(Math.min(140, (W - 1400) / 4))
  expect(await placed(page, zoom)).toEqual({
    width: W,
    height: H,
    stars: expect.closeTo(stars, 0),
    pieces: {
      parapet: [0, stand],
      ground: [320, H - 58],
      left: [0, H - 1428],
      right: [W - 320, H - 1428],
      planet: [even(Math.min(mid + 120, W - 544)), even(Math.min(Math.max(32, H * 0.09), H - 476))],
      dome: W >= 1400 ? [rocket - gap - 220, stand - 126] : null,
      dish: W >= 1400 ? [rocket + 276 + gap, stand - 170] : null,
      rocket: [rocket, stand - 296],
    },
  })
  // X-061: the ground runs in from both outposts; the halves meet at the middle, behind the launch base.
  const halves = await page.locator('.q-peek-scene > [data-piece="ground"]').evaluate((node) =>
    [null, '::after'].map((which) => {
      const style = getComputedStyle(node, which)
      return [parseFloat(style.width), /space-ground\.png/.test(style.backgroundImage), style.backgroundPositionX]
    }),
  )
  expect(halves).toEqual([
    [mid - 320, true, '0px'],
    [W - 320 - mid, true, '100%'],
  ])
  await up(page)
}

async function ikigaiScene(page: Page, width: number, height: number) {
  await open(page, 'exzed-1e', width, height)
  await holdWithLayer(page)
  const { zoom, stars, W, H, even } = await sceneOf(page, width, height)
  const sea = H - 126
  const to = W - 332
  const room = to - 352
  const free = room - 160 - 316
  const island = room >= 620 ? 512 + even((free * 2) / 3) : 352 + even((room - 316) / 2)
  expect(await placed(page, zoom)).toEqual({
    width: W,
    height: H,
    stars: expect.closeTo(stars, 0),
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
}

for (const [width, height] of SCENE_SIZES) {
  test(`Xen at ${width}×${height}: the scene’s pieces stand where X-056 puts them`, async ({ page }) => {
    await xenScene(page, width, height)
  })

  test(`Ikigai at ${width}×${height}: the sea, the shores and what stands between them are where X-056 puts them`, async ({ page }) => {
    await ikigaiScene(page, width, height)
  })
}

test('Xen on a low window: the planet is never lower than the scene’s height less 476 (X-057)', async ({ page }) => {
  await xenScene(page, 1440, 500)
})

/* X-057: the same rules where an art pixel is not the file's: the heart and its joints, the scene's scale, the stars' own factor in it. */
for (const ratio of [1.25, 1.5, 1.75]) {
  test.describe(`at a scale of ${ratio}`, () => {
    test.use({ deviceScaleFactor: ratio })

    for (const [width, height] of [[1184, 600], [1440, 820], [2560, 1440], [2752, 1152]] as const) {
      test(`Lode at ${width}×${height}: the heart is on the scaled wall’s joints`, async ({ page }) => {
        await lodeHeart(page, width, height)
      })

      test(`Xen at ${width}×${height}: the scene is laid out for the window divided by the factor, and drawn at it`, async ({ page }) => {
        await xenScene(page, width, height)
      })

      test(`Ikigai at ${width}×${height}: the scene is laid out for the window divided by the factor, and drawn at it`, async ({ page }) => {
        await ikigaiScene(page, width, height)
      })
    }
  })
}

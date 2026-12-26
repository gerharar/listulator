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

for (const skin of ['exzed-1a', 'exzed-1b']) {
  for (const [width, height] of SIZES) {
    test(`${skin} at ${width}×${height}: each stripe goes on, its second copy 2208px along the line, over the first one’s cut end`, async ({
      page,
    }) => {
      await open(page, skin, width, height)
      await holdWithLayer(page)
      const sides = page.locator('.q-backdrop > [data-slot="sides"]')
      const first = async (pseudo: '::before' | '::after') =>
        sides.evaluate((node, which) => {
          const style = getComputedStyle(node, which)

          return { left: parseFloat(style.left), top: parseFloat(style.top) }
        }, pseudo)
      const [left, right, second, fourth] = [
        await first('::before'),
        await first('::after'),
        await box(page, '::before'),
        await box(page, '::after'),
      ]
      expect([second.left - left.left, second.top - left.top]).toEqual([2208, -2208])
      expect([fourth.left - right.left, fourth.top - right.top]).toEqual([-2208, 2208])
      expect([second.art, fourth.art]).toEqual(['side-stripes.png', 'side-stripes.png'])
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
  await page.locator('.q-pop .q-pop-menu button').nth(1).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'exzed-1a')
  await holdWithLayer(page)
  expect((await box(page, '::before')).art).toBe('side-stripes.png')
  await up(page)
})

import { expect, test, type Page } from '@playwright/test'
import { useHomeFixture } from './fixtures.js'
import { decodePng } from './pngPixels.js'

/**
 * H-056 as H-058 changed it (task 68.4), in both engines: Quantum's picture per skin, behind the windows at all times. Reads only.
 */
const SKINS = ['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone', 'light-grey'] as const
const PICTURE = /peek-[a-z-]+\.webp/
/** The gap beside the layer, which is background. */
const BESIDE = { x: 6, y: 400 }
const VIEW = { width: 1280, height: 800 }

/** The pictures asked for, by name, in the order they were. */
function watch(page: Page): string[] {
  const asked: string[] = []
  page.on('request', (request) => {
    const name = PICTURE.exec(request.url())?.[0]
    if (name && request.resourceType() === 'image') asked.push(name)
  })

  return asked
}

async function open(page: Page, preferences: Record<string, string> = {}) {
  await useHomeFixture(page)
  await page.setViewportSize(VIEW)
  await page.addInitScript(
    (entries) => {
      for (const [key, value] of entries) localStorage.setItem(key, value)
    },
    Object.entries({ reducedMotion: 'true', ...preferences }),
  )
  await page.goto('/')
  await expect(page.locator('.q-home-row').first()).toBeVisible({ timeout: 15_000 })
}

const down = async (page: Page) => {
  await page.mouse.move(BESIDE.x, BESIDE.y)
  await page.mouse.down({ button: 'right' })
}
const up = (page: Page) => page.mouse.up({ button: 'right' })
const picture = (page: Page) => page.locator('.q-skin-picture')
const front = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.querySelector('.q-front')!).opacity)

/** The picture there, and faded in. */
async function arrived(page: Page) {
  await expect(picture(page)).toBeVisible()
  await expect(picture(page)).toHaveCSS('opacity', '1')
}

const shot = async (page: Page) =>
  decodePng(await page.screenshot({ animations: 'disabled', caret: 'hide' }))

/**
 * How many sampled pixels of a band (CSS px) differ between the screen as it is and the same screen without the picture, by more than one level in 255:
 * under the covering grid WebKit's blend comes out a level off here and there, which is not a slice of picture.
 */
async function changedBy(
  page: Page,
  band: { left: number; top: number; width: number; height: number },
): Promise<number> {
  const withIt = await shot(page)
  await picture(page).evaluate((node) => ((node as HTMLElement).style.display = 'none'))
  const without = await shot(page)
  await picture(page).evaluate((node) => ((node as HTMLElement).style.display = ''))
  const scale = withIt.width / page.viewportSize()!.width
  let count = 0
  for (let y = band.top * scale; y < (band.top + band.height) * scale; y++) {
    for (let x = band.left * scale; x < (band.left + band.width) * scale; x += 3) {
      const at = (Math.floor(y) * withIt.width + Math.floor(x)) * 4
      if (
        [0, 1, 2].some(
          (channel) => Math.abs(withIt.data[at + channel]! - without.data[at + channel]!) > 1,
        )
      )
        count++
    }
  }

  return count
}

/** The strip between the header and the front window, the one under the window, and the middle of the top and bottom during a hold. */
const gaps = (page: Page) =>
  page.evaluate(() => {
    const header = document.querySelector('.q-appheader')!.getBoundingClientRect().bottom
    const layers = [...document.querySelectorAll('.q-layer')].map((layer) =>
      layer.getBoundingClientRect(),
    )

    return {
      header,
      top: Math.min(...layers.map((box) => box.top)),
      bottom: Math.max(...layers.map((box) => box.bottom)),
    }
  })

for (const skin of SKINS) {
  test(`${skin}: its own picture is behind the windows at rest, full height, centred and blended, and stays through the hold`, async ({
    page,
  }) => {
    const asked = watch(page)
    await open(page, { skin })
    await arrived(page)
    await expect(picture(page)).toHaveAttribute('src', new RegExp(`peek-${skin}\\.webp`))
    expect((await picture(page).boundingBox())!).toEqual({ x: 40, y: 0, width: 1200, height: 800 })
    const drawn = await picture(page).evaluate((node) => {
      const style = getComputedStyle(node)

      return {
        blend: style.mixBlendMode,
        mask: style.maskImage || style.webkitMaskImage,
        loaded: (node as HTMLImageElement).naturalWidth,
      }
    })
    expect(drawn).toEqual({
      blend: skin.startsWith('light-') ? 'multiply' : 'lighten',
      mask: expect.stringContaining('linear-gradient'),
      loaded: 1536,
    })

    await down(page)
    await expect.poll(() => front(page)).toBe('0')
    await expect(picture(page)).toBeVisible()
    await up(page)
    expect(asked).toEqual([`peek-${skin}.webp`])
  })
}

/** H-058 items 1 to 3, in painted pixels: beside the window the picture, above and below it the plain grid; during the hold all of it. */
for (const skin of ['dark-orange', 'light-bone', 'light-grey']) {
  test(`${skin}: the gaps above and below the window look as they would without the picture, and the hold shows the whole of it`, async ({
    page,
  }) => {
    await open(page, { skin })
    await arrived(page)
    const { header, top, bottom } = await gaps(page)
    const above = {
      left: 0,
      top: header,
      width: VIEW.width,
      height: Math.floor(Math.min(top, 80) - header),
    }
    const below = {
      left: 0,
      top: Math.ceil(bottom),
      width: VIEW.width,
      height: VIEW.height - Math.ceil(bottom),
    }
    expect([above.height > 5, below.height > 5]).toEqual([true, true])
    expect(await changedBy(page, above), 'above the window').toBe(0)
    expect(await changedBy(page, below), 'below the window').toBe(0)

    // A wide window leaves room beside it: there the picture is part of the background at rest.
    await page.setViewportSize({ width: 1920, height: 1080 })
    expect(
      await changedBy(page, { left: 200, top: 200, width: 200, height: 700 }),
      'beside the window',
    ).toBeGreaterThan(100)
    await page.setViewportSize(VIEW)

    await down(page)
    await expect.poll(() => front(page)).toBe('0')
    expect(
      await changedBy(page, { left: 340, top: 0, width: 600, height: 80 }),
      'the top, held',
    ).toBeGreaterThan(100)
    expect(
      await changedBy(page, { left: 340, top: 700, width: 600, height: 100 }),
      'the bottom, held',
    ).toBeGreaterThan(100)
    await up(page)
  })
}

test('a right press in the gap above the window is a press on the background', async ({
  page,
}) => {
  await open(page)
  await arrived(page)
  const { header, top } = await gaps(page)
  await page.mouse.move(640, (header + Math.min(top, 80)) / 2)
  await page.mouse.down({ button: 'right' })
  await expect.poll(() => front(page)).toBe('0')
  await page.mouse.up({ button: 'right' })
})

test('a changed skin takes the old picture away and brings its own', async ({ page }) => {
  const asked = watch(page)
  await open(page, { skin: 'dark-orange' })
  await arrived(page)
  await page.locator('.q-skin-btn').click()
  await page.locator('.q-pop .q-pop-menu button').nth(1).click()
  await expect(picture(page)).toHaveAttribute('src', /peek-dark-green\.webp/)
  await expect(picture(page)).toHaveCount(1)
  expect(asked).toEqual(['peek-dark-orange.webp', 'peek-dark-green.webp'])
})

test('a picture that fails to load leaves the plain background', async ({ page }) => {
  await page.route(/peek-[a-z-]+\.webp$/, (route) => route.abort())
  await open(page)
  await page.waitForTimeout(1500)
  await expect(picture(page)).toHaveCount(0)
})

test('with "Enable background peek" off the picture is there and a right press does nothing', async ({
  page,
}) => {
  await open(page, { peekBackground: 'false' })
  await arrived(page)
  await down(page)
  await page.waitForTimeout(300)
  expect(await front(page)).toBe('1')
  await up(page)
})

test('eX-Zed loads no picture and has no atmosphere', async ({ page }) => {
  const asked = watch(page)
  await open(page, { theme: 'exzed' })
  await page.waitForTimeout(1500)
  expect(asked).toEqual([])
  await expect(picture(page)).toHaveCount(0)
  await expect(page.locator('.q-atmo')).toHaveCount(0)
})

/** It fades in once when it is there, and not at all under reduced motion. */
for (const reduced of ['false', 'true']) {
  test(`the picture ${reduced === 'true' ? 'appears without a fade under reduced motion' : 'fades in once'}`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const faded: string[] = []
      Object.assign(window, { faded })
      document.addEventListener('animationstart', (event) => faded.push(event.animationName), true)
    })
    await open(page, { reducedMotion: reduced })
    await arrived(page)
    await down(page)
    await page.waitForTimeout(300)
    await up(page)
    await page.waitForTimeout(300)
    const faded = await page.evaluate(() =>
      (window as unknown as { faded: string[] }).faded.filter(
        (name) => name === 'q-skin-picture-in',
      ),
    )
    expect(faded).toHaveLength(reduced === 'true' ? 0 : 1)
  })
}

/** The fade that keeps the top and bottom free goes with the rest of the screen, not in one jump. */
test('with motion on, the top and bottom of the picture fade in during the hold and out on release', async ({ page }) => {
  await open(page, { reducedMotion: 'false' })
  await arrived(page)
  await page.evaluate(() => {
    const faded: string[] = []
    Object.assign(window, { faded })
    document.addEventListener('transitionrun', (event) => faded.push(event.propertyName), true)
  })
  const fades = () =>
    page.evaluate(
      () => (window as unknown as { faded: string[] }).faded.filter((name) => name === '--q-picture-edge').length,
    )
  const edge = () => picture(page).evaluate((node) => getComputedStyle(node).getPropertyValue('--q-picture-edge').trim())
  await down(page)
  await expect.poll(fades).toBe(1)
  await expect.poll(edge).toBe('1')
  await up(page)
  await expect.poll(fades).toBe(2)
  await expect.poll(edge).toBe('0')
})

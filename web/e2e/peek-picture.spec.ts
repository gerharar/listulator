import { expect, test, type Page } from '@playwright/test'
import { useHomeFixture } from './fixtures.js'
import { decodePng } from './pngPixels.js'

/**
 * H-056 (task 68.1), in both engines: Quantum's picture per skin, drawn only during the hold. Reads only.
 */
const SKINS = ['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone'] as const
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
const picture = (page: Page) => page.locator('.q-peek')

/** Holds once the picture is ready: a hold that begins before that shows the plain background, so try again. */
async function holdWithPicture(page: Page) {
  await expect(async () => {
    await up(page)
    await down(page)
    await expect(picture(page)).toBeVisible({ timeout: 500 })
  }).toPass({ timeout: 10_000 })
}

for (const skin of SKINS) {
  test(`${skin}: its own picture is drawn during the hold, full height, centred and blended, and not at rest`, async ({
    page,
  }) => {
    const asked = watch(page)
    await open(page, { skin })
    await expect.poll(() => asked).toEqual([`peek-${skin}.webp`])
    await expect(picture(page)).toHaveCount(0)

    await holdWithPicture(page)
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
      blend: skin === 'light-bone' ? 'multiply' : 'lighten',
      mask: expect.stringContaining('linear-gradient'),
      loaded: 1536,
    })

    await up(page)
    await expect(picture(page)).toBeHidden()
    expect(asked).toEqual([`peek-${skin}.webp`])
  })
}

/** What the engine paints, not what the stylesheet says: the middle is the picture, and at its very edge the mask leaves the background as it was. */
for (const skin of ['dark-orange', 'light-bone']) {
  test(`${skin}: the picture changes the middle of the background and not its own edge`, async ({
    page,
  }) => {
    await open(page, { skin, peekBackground: 'true' })
    await holdWithPicture(page)
    const shot = async () => decodePng(await page.screenshot({ animations: 'disabled' }))
    const withPicture = await shot()
    await picture(page).evaluate((node) => ((node as HTMLElement).style.display = 'none'))
    const without = await shot()
    await up(page)

    const scale = withPicture.width / VIEW.width
    const differing = (left: number, width: number) => {
      let count = 0
      for (let y = 100 * scale; y < 700 * scale; y += 4) {
        for (let x = left * scale; x < (left + width) * scale; x += 4) {
          const at = (Math.floor(y) * withPicture.width + Math.floor(x)) * 4
          if (
            [0, 1, 2].some(
              (channel) =>
                Math.abs(withPicture.data[at + channel]! - without.data[at + channel]!) > 2,
            )
          )
            count++
        }
      }

      return count
    }
    expect(differing(440, 400), 'the middle').toBeGreaterThan(1000)
    expect(differing(40, 6), 'the faded edge').toBe(0)
  })
}

test('a changed skin brings its own picture, never the old one', async ({ page }) => {
  const asked = watch(page)
  await open(page, { skin: 'dark-orange' })
  await holdWithPicture(page)
  await up(page)

  await page.locator('.q-skin-btn').click()
  await page.locator('.q-pop .q-pop-menu button').nth(1).click()
  await expect.poll(() => asked).toEqual(['peek-dark-orange.webp', 'peek-dark-green.webp'])
  await holdWithPicture(page)
  await expect(picture(page)).toHaveAttribute('src', /peek-dark-green\.webp/)
  await up(page)
})

test('a picture that fails to load leaves the plain background', async ({ page }) => {
  await page.route(/peek-[a-z-]+\.webp$/, (route) => route.abort())
  await open(page)
  await page.waitForTimeout(1500)
  await down(page)
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.querySelector('.q-front')!).opacity))
    .toBe('0')
  await expect(picture(page)).toHaveCount(0)
  await up(page)
})

for (const [name, preferences] of [
  ['eX-Zed', { theme: 'exzed' }],
  ['the setting off', { peekBackground: 'false' }],
] as const) {
  test(`${name} loads no picture`, async ({ page }) => {
    const asked = watch(page)
    await open(page, preferences)
    await page.waitForTimeout(1500)
    await down(page)
    await up(page)
    expect(asked).toEqual([])
    await expect(picture(page)).toHaveCount(0)
  })
}

/** With motion on, the first hold too: the picture has only just entered the page, and must still fade rather than appear. */
test('the picture fades in on the first hold and out on release', async ({ page }) => {
  await open(page, { reducedMotion: 'false' })
  await page.evaluate(() => {
    const faded: number[] = []
    Object.assign(window, { faded })
    document.addEventListener('transitionrun', (event) => {
      const target = event.target as HTMLElement
      if (target.classList.contains('q-peek') && event.propertyName === 'opacity') faded.push(1)
    })
  })
  const fades = () => page.evaluate(() => (window as unknown as { faded: number[] }).faded.length)
  await page.waitForTimeout(1500)
  await down(page)
  await expect.poll(fades).toBe(1)
  await expect(picture(page)).toHaveCSS('opacity', '1')
  await up(page)
  await expect.poll(fades).toBe(2)
  await expect(picture(page)).toBeHidden()
})

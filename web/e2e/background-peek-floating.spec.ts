import { expect, test, type Page } from '@playwright/test'

/**
 * H-054, in both engines: what floats (a popover, a tooltip) is drawn in a portal outside the app's own box, and is hidden with it. Reads only.
 */

/** How much of the element can be seen: its own and every ancestor's `opacity` and `filter: opacity()`, multiplied. */
const seen = (page: Page, selector: string) =>
  page.evaluate((target) => {
    // Nothing there is not the same as seen: a test that looks for the wrong thing must fail.
    if (!document.querySelector(target)) return -1
    let total = 1
    for (let node = document.querySelector(target); node; node = node.parentElement) {
      const style = getComputedStyle(node)
      const filtered = /opacity\(([\d.]+)\)/.exec(style.filter)
      total *= Number(style.opacity) * (filtered ? Number(filtered[1]) : 1)
    }

    return total
  }, selector)

async function open(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.addInitScript(() => localStorage.setItem('reducedMotion', 'true'))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Lists' })).toBeVisible({ timeout: 15_000 })
}

async function hold(page: Page) {
  await page.mouse.move(6, 400)
  await page.mouse.down({ button: 'right' })
}

test('an open popover is hidden with the app, and comes back with it', async ({ page }) => {
  await open(page)
  await page.locator('.q-skin-btn').click()
  await expect(page.locator('.q-pop')).toBeVisible()
  await expect.poll(() => seen(page, '.q-pop')).toBe(1)

  await hold(page)
  expect(await seen(page, '.q-pop')).toBe(0)
  await page.mouse.up({ button: 'right' })
  await expect.poll(() => seen(page, '.q-pop')).toBe(1)
})

test('a tooltip brought up by the keyboard is hidden with the app', async ({ page, browserName }) => {
  await open(page)
  const tooltip = page.locator('.q-tooltip')
  // WebKit's Tab passes buttons by; with Option it takes them.
  const next = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
  for (let press = 0; press < 12 && (await tooltip.count()) === 0; press++) await page.keyboard.press(next)
  await expect.poll(() => seen(page, '.q-tooltip')).toBe(1)

  await hold(page)
  expect(await seen(page, '.q-tooltip')).toBe(0)
  await page.mouse.up({ button: 'right' })
})

import { expect, test, type Page } from '@playwright/test'
import { q, useHomeFixture } from './fixtures.js'

const jouhou = q.skin.labels['light-bone']

/**
 * The Settings layer (task 10.30) in a real browser: every preference has to
 * survive a reload, and the two motion switches have to change what the
 * stylesheets actually do (jsdom has no CSS, so only a browser can say).
 */
async function openHome(page: Page) {
  await useHomeFixture(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: q.home.title })).toBeVisible({ timeout: 15_000 })
}

const openSettings = async (page: Page) => {
  await page.getByRole('button', { name: q.settings.title, exact: true }).click()
  await expect(page.getByRole('heading', { name: q.settings.title })).toBeVisible()
}

/** The layer drums in over 380ms: a hover or a measurement made before it has settled lands on a row that is still moving. */
const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().length === 0)

const closeSettings = (page: Page) => page.getByRole('button', { name: q.settings.closeLabel, exact: true }).click()

/** Pushes a layer and reports the entrance animation it plays. */
async function enteringAnimation(page: Page): Promise<string> {
  await page.getByRole('button', { name: q.home.newList }).click()
  const entering = page.locator('.q-layer.enter')
  await expect(entering).toHaveCount(1)
  return entering.evaluate((el) => getComputedStyle(el).animationName)
}

test('the gear opens Settings over Home, and Close returns to Home', async ({ page }) => {
  await openHome(page)

  await openSettings(page)
  await expect(page.getByRole('button', { name: q.settings.themeQuantum })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.q-layer-tab')).toContainText('My Lists')

  await closeSettings(page)
  await expect(page.getByRole('heading', { name: q.settings.title })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: q.home.title })).toBeVisible()
})

test('a skin picked in Settings re-themes the app, is announced, and survives a reload', async ({ page }) => {
  await openHome(page)
  await openSettings(page)

  await page.getByRole('button', { name: jouhou }).click()

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light-bone')
  await expect(page.locator('.q-live')).toHaveText(q.skin.changed(jouhou))
  await expect(page.getByRole('button', { name: jouhou })).toHaveAttribute('aria-pressed', 'true')

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light-bone')
})

test('Reduce motion cuts the entrance and the re-seat with the system asking for nothing, and survives a reload', async ({ page }) => {
  await openHome(page)
  await openSettings(page)
  await page.getByRole('checkbox', { name: q.settings.reduceMotion }).check()
  await expect(page.locator('html')).toHaveAttribute('data-reduced', '')

  await page.reload()
  await expect(page.getByRole('heading', { name: q.home.title })).toBeVisible({ timeout: 15_000 })
  expect(await enteringAnimation(page)).toBe('none')
  const covered = page.locator('.q-layer.covered')
  expect(await covered.evaluate((el) => getComputedStyle(el).transitionProperty)).toBe('none')
})

test('with the system asking for less, the box starts ticked, and unticking it brings the motion back', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openHome(page)
  await openSettings(page)
  const box = page.getByRole('checkbox', { name: q.settings.reduceMotion })
  await expect(box).toBeChecked()

  await box.uncheck()
  await expect(page.locator('html')).not.toHaveAttribute('data-reduced', '')

  await page.reload()
  await expect(page.getByRole('heading', { name: q.home.title })).toBeVisible({ timeout: 15_000 })
  expect(await enteringAnimation(page)).toContain('q-drumIn')
})

test('switching to Русский rewrites Settings at once and is still Russian after a reload', async ({ page }) => {
  await openHome(page)
  await openSettings(page)

  await page.getByRole('button', { name: 'Русский' }).click()
  await expect(page.getByRole('heading', { name: 'Настройки' })).toBeVisible()
  await expect(page.getByRole('heading', { name: q.settings.title })).toHaveCount(0)
  // The rest of the shell follows too, without Settings having to close first.
  await expect(page.getByRole('button', { name: 'Настройки', exact: true })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('button', { name: 'Настройки', exact: true })).toBeVisible({ timeout: 15_000 })
})

test('the browser build has no API keys section — keys live in the server environment', async ({ page }) => {
  await openHome(page)
  await openSettings(page)

  await expect(page.getByText(q.settings.language, { exact: true })).toBeVisible()
  await expect(page.getByText(q.settings.keys.title)).toHaveCount(0)
  await expect(page.getByRole('button', { name: q.settings.keys.test, exact: true })).toHaveCount(0)
})

test('a popover portaled outside the app root still gets the skin — the tokens live on <html>', async ({ page }) => {
  await openHome(page)

  await page.getByRole('button', { name: 'Skin', exact: true }).click()
  const menu = page.locator('.q-pop')
  await expect(menu).toBeVisible()

  const background = await menu.evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(background).not.toBe('rgba(0, 0, 0, 0)')
  expect(background).not.toBe('transparent')
})

test('a pre-Phase-10 install opens in one of the six skins, the light ones included, and keeps it across restarts (H-030)', async ({ page }) => {
  // The old app stored `listulator:theme` and no `skin`; that value must not be read.
  await page.addInitScript(() => {
    if (!localStorage.getItem('skin')) localStorage.setItem('listulator:theme', 'paper')
  })
  await openHome(page)

  const skin = await page.locator('html').getAttribute('data-theme')
  expect(['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone', 'light-grey']).toContain(skin)

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', skin!)
})

const helpOf = (page: Page, label: string) => page.getByRole('button', { name: q.settings.aboutLabel(label), exact: true })

test('Enhance group arrows has no tooltip on its label, and the other Screen boxes have no (?) (H-031; Show time left, Peek at the background and the Updates box have one)', async ({ page }) => {
  await openHome(page)
  await openSettings(page)
  await settled(page)

  await page.locator('label.q-settings-check', { hasText: q.settings.markOpenGroups }).hover()
  // The tooltip's delay is half a second: wait it out, so "none" means none and not "not yet".
  await page.waitForTimeout(800)
  await expect(page.getByRole('tooltip')).toHaveCount(0)

  await expect(page.getByRole('button', { name: /^About / })).toHaveCount(4)
  await expect(helpOf(page, q.settings.markOpenGroups)).toBeVisible()
  await expect(helpOf(page, q.settings.showTimeLeft)).toBeVisible()
  await expect(helpOf(page, q.settings.peekBackground)).toBeVisible()
  // 58.8: the start-up check's box, in its own Updates section.
  await expect(helpOf(page, q.settings.autoCheck)).toBeVisible()
})

test('its (?) shows only its name on hover, opens the label and the explanation on a click, and Esc closes it with focus back on the (?) (H-031)', async ({ page }) => {
  await openHome(page)
  await openSettings(page)
  await settled(page)
  const help = helpOf(page, q.settings.markOpenGroups)

  await help.hover()
  await expect(page.getByRole('tooltip')).toHaveText(q.settings.aboutLabel(q.settings.markOpenGroups))
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await help.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('strong')).toHaveText(q.settings.markOpenGroups)
  await expect(dialog).toContainText(q.settings.markOpenGroupsTip)
  await expect(help).toHaveAttribute('aria-expanded', 'true')

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(help).toBeFocused()
})

test('Tab reaches the box and then its (?), and Enter opens it (H-031)', async ({ page, browserName }) => {
  // WebKit's default is that Tab skips checkboxes (a system setting), so only Chromium can walk to it.
  test.skip(browserName !== 'chromium', 'Tab does not reach a checkbox in WebKit by default')
  await openHome(page)
  await openSettings(page)
  const box = page.getByRole('checkbox', { name: q.settings.markOpenGroups })

  await page.mouse.move(0, 0)
  for (let step = 0; step < 40; step += 1) {
    if (await box.evaluate((node) => node === document.activeElement)) break
    await page.keyboard.press('Tab')
  }
  await expect(box).toBeFocused()

  await page.keyboard.press('Tab')
  await expect(helpOf(page, q.settings.markOpenGroups)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toContainText(q.settings.markOpenGroupsTip)
})

test('the (?) is a 20px button 4px after the label’s words (H-031)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openHome(page)
  await openSettings(page)
  await settled(page)
  const row = page.locator('label.q-settings-check', { hasText: q.settings.markOpenGroups })
  const help = (await helpOf(page, q.settings.markOpenGroups).boundingBox())!
  const content = await row.evaluate((node) => {
    const range = document.createRange()
    range.selectNodeContents(node)
    const rect = range.getBoundingClientRect()

    return { right: rect.right }
  })

  expect([help.width, help.height]).toEqual([20, 20])
  expect(help.x - content.right).toBeGreaterThanOrEqual(3)
  expect(help.x - content.right).toBeLessThanOrEqual(5)
})


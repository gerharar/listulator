import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * BL-201: under Quantum an unpicked SKIN chip in Settings takes the same wash as any other unpicked chip (H-045). Its own `background: transparent` out-ranked
 * `.q-chip:hover`, so the pointer changed nothing. The wash is the THEME chip's, which is the base rule untouched, in each of the five skins and both engines.
 */
const SKINS = ['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone'] as const

const look = (chip: Locator) =>
  chip.evaluate((el) => {
    const { backgroundColor, color } = getComputedStyle(el)
    return { ground: backgroundColor, ink: color }
  })

async function open(page: Page, skin: string) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(
    (entries) => {
      for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
    },
    Object.entries({ theme: 'quantum', skin, reducedMotion: 'true' }),
  )
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.locator('.q-settings').waitFor()
}

for (const skin of SKINS) {
  test(`${skin}: an unpicked skin chip under the pointer takes the wash the unpicked theme chip takes`, async ({ page }) => {
    await open(page, skin)
    const settings = page.locator('.q-settings')
    const unpickedSkin = settings.locator('.q-chip.skin[aria-pressed="false"]').first()
    const unpickedTheme = settings.locator('.q-chip.choice:not(.skin)[aria-pressed="false"]').first()

    await page.mouse.move(2, 2)
    const rest = await look(unpickedSkin)
    await unpickedTheme.hover()
    const wash = await look(unpickedTheme)
    expect(wash.ground, 'the theme chip lights under the pointer (the reference)').not.toBe(rest.ground)

    await unpickedSkin.hover()
    await expect.poll(() => look(unpickedSkin), { message: 'the skin chip under the pointer' }).toEqual(wash)
  })
}

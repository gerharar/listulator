import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * BL-201: under Quantum an unpicked SKIN chip in Settings takes the same wash as any other unpicked chip (H-045). Its own `background: transparent` out-ranked
 * `.q-chip:hover`, so the pointer changed nothing. The wash is the THEME chip's, which is the base rule untouched, in each of the six skins and both engines.
 */
const SKINS = ['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone', 'light-grey'] as const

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

/**
 * Phase 54.3 moved eX-Zed's rule for its current skin chip out of `SettingsScreen.css` into `exzed-chips.css`, where it loads before Quantum's rules.
 * The unit test reads the CSS; only a browser can say the chip is still drawn as the accent block, at rest and under the pointer.
 */
const EXZED_SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

for (const skin of EXZED_SKINS) {
  test(`${skin}: eX-Zed’s current skin chip is the accent block, under the pointer too`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(
      (entries) => {
        for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
      },
      Object.entries({ theme: 'exzed', exzedSkin: skin, reducedMotion: 'true' }),
    )
    await page.goto('/')
    await page.locator('.q-home-row').first().waitFor()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const current = page.locator('.q-settings .q-chip.skin[aria-pressed="true"]')
    const accent = await current.evaluate((el) => {
      const probe = el.appendChild(document.createElement('span'))
      probe.style.cssText = 'background: var(--accent); color: var(--accentInk)'
      const { backgroundColor, color } = getComputedStyle(probe)
      probe.remove()
      return { ground: backgroundColor, ink: color }
    })

    await page.mouse.move(2, 2)
    expect(await look(current), 'at rest').toEqual(accent)
    await current.hover()
    expect(await look(current), 'under the pointer').toEqual(accent)
  })
}

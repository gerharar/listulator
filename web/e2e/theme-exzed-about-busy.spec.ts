import { expect, test, type Page } from '@playwright/test'

/**
 * 57.16 AB-busy. About's update button while the check or the update itself runs. The eX-Zed board draws it busy (Checking…, Downloading…) as the primary's own look: the `acc`
 * fill, `acc-ink` text, the progress cursor, `aria-busy`; the button card and X-007 say the same. Before, `UpdateBlock` only disabled it, so eX-Zed drew the dotted grey disabled look.
 * `unavailable` (a build with no updater) has nothing to wait for and stays the dotted disabled button. Quantum keeps its designed look for the About update block (the about-updates
 * board, 1b: disabled, dimmed): the attribute has no rule there. The development build's checker (`?aboutUpdate=`) stands in for the desktop updater: `slow` holds Checking… for 5s;
 * `available` walks Downloading… (1.5s), Installing… (1.5s) and ends in Restarting…, which stays. In both engines.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

async function openAbout(page: Page, theme: 'exzed' | 'quantum', skin: string, query: string) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(
    (entries) => {
      for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
    },
    Object.entries({ theme, skin: 'dark-orange', exzedSkin: skin, reducedMotion: 'true', language: 'en' }),
  )
  await page.goto(`/${query}`)
  await page.locator('.q-home-row').first().waitFor()
  await page.getByRole('button', { name: 'About', exact: true }).click()
  await page.locator('.q-about-update-block').waitFor()
  await page.evaluate(() => document.fonts.ready)
}

/** The label the button shows now: the one stacked variant that is not hidden. */
const shownLabel = (page: Page) =>
  page.evaluate(() => {
    const stack = document.querySelector('.q-about-update-block .q-btn .q-about-stack')!
    return [...stack.children].filter((variant) => variant.getAttribute('aria-hidden') !== 'true').map((variant) => variant.textContent).join('')
  })

/** The button as the page draws it, beside what the skin's `acc` and `acc-ink` are. */
const look = (page: Page) =>
  page.evaluate(() => {
    const button = document.querySelector<HTMLButtonElement>('.q-about-update-block .q-btn')!
    const style = getComputedStyle(button)
    const probe = document.createElement('i')
    probe.style.cssText = 'background:var(--zx-acc);color:var(--zx-acc-ink)'
    document.body.append(probe)
    const roles = getComputedStyle(probe)
    const wanted = { acc: roles.backgroundColor, accInk: roles.color }
    probe.remove()

    return {
      busy: button.getAttribute('aria-busy'),
      disabled: button.disabled,
      background: style.backgroundColor,
      backgroundImage: style.backgroundImage,
      color: style.color,
      borderColor: style.borderTopColor,
      cursor: style.cursor,
      opacity: style.opacity,
      wanted,
    }
  })

for (const skin of SKINS) {
  test.describe(`with the theme exzed and the skin ${skin}`, () => {
    test('while a check runs the button is busy: the primary’s own look and the progress cursor, not the dotted disabled button', async ({ page }) => {
      await openAbout(page, 'exzed', skin, '?aboutUpdate=slow')
      await expect.poll(() => shownLabel(page)).toBe('Checking…')
      const busy = await look(page)

      expect(busy.busy).toBe('true')
      expect(busy.disabled).toBe(true)
      expect(busy.background).toBe(busy.wanted.acc)
      expect(busy.color).toBe(busy.wanted.accInk)
      expect(busy.borderColor).toBe(busy.wanted.acc)
      expect(busy.backgroundImage).toBe('none')
      expect(busy.cursor).toBe('progress')
    })

    test('while the update itself runs, through Restarting…, the button stays busy', async ({ page }) => {
      await openAbout(page, 'exzed', skin, '?aboutUpdate=available')
      await expect.poll(() => shownLabel(page)).toBe('Download Update')
      await page.locator('.q-about-update-block .q-btn').click()
      // Restarting… is where the development checker stops, as the real update does when the app is replaced.
      await expect.poll(() => shownLabel(page), { timeout: 10_000 }).toBe('Restarting…')
      const busy = await look(page)

      expect(busy.busy).toBe('true')
      expect(busy.background).toBe(busy.wanted.acc)
      expect(busy.color).toBe(busy.wanted.accInk)
      expect(busy.backgroundImage).toBe('none')
      expect(busy.cursor).toBe('progress')
    })
  })
}

test.describe('what stays as it was', () => {
  test('with the theme exzed, a build with no updater (`unavailable`) is the dotted disabled button, not busy', async ({ page }) => {
    await openAbout(page, 'exzed', 'exzed-1d', '')
    const state = await look(page)

    expect(state.busy).toBeNull()
    expect(state.disabled).toBe(true)
    expect(state.backgroundImage).toContain('gradient')
    expect(state.cursor).toBe('not-allowed')
  })

  test('with the theme quantum, the button keeps the designed look while a check runs: disabled and dimmed, the progress cursor is not drawn', async ({ page }) => {
    await openAbout(page, 'quantum', 'exzed-1d', '?aboutUpdate=slow')
    await expect.poll(() => shownLabel(page)).toBe('Checking…')
    const state = await look(page)

    expect(state.disabled).toBe(true)
    expect(Number(state.opacity)).toBeLessThan(1)
    expect(state.cursor).not.toBe('progress')
  })
})

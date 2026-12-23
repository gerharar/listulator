import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * eX-Zed's About data-source rows against the About board (57.12r: AB1, and AB2 from D65 answer 8), on the real screen, in both engines and all six skins. **The list is 16px under its kicker; a row is
 * 40px high and the rows are 8px apart (a pitch of 48); every name, TMDB's toggle included, starts 24px in from the kicker's edge (the toggle's chevron and its 8px are that 24px); and a source's host
 * is a link in `ctl`, the highlight on hover (AB2).** The 200px name column is the owner's (DECISIONS 2772) and stays. Quantum is not touched.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

async function openAbout(page: Page, skin: string) {
  await page.setViewportSize({ width: 1440, height: 1100 })
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
    } catch {
      return
    }
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: skin }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.getByRole('button', { name: q.appHeader.about, exact: true }).click()
  await page.locator('.q-about-sources').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
}

const token = (page: Page, name: string) =>
  page.evaluate((n) => {
    const probe = document.createElement('i')
    probe.style.color = `var(${n})`
    document.body.append(probe)
    const colour = getComputedStyle(probe).color
    probe.remove()

    return colour
  }, name)
const near = (actual: number, expected: number, what: string) => expect(Math.abs(actual - expected), `${what}: ${actual} against ${expected}`).toBeLessThanOrEqual(0.75)

for (const skin of SKINS) {
  test(`${skin}: the list is 16px under its kicker, the rows are 40px high and 8px apart, and every name is 24px in from the kicker's edge (AB1)`, async ({ page }) => {
    await openAbout(page, skin)
    const at = await page.evaluate(() => {
      const kicker = document.querySelector('.q-about-kicker')!.getBoundingClientRect()
      const list = document.querySelector('.q-about-sources')!.getBoundingClientRect()
      const rows = [...document.querySelectorAll('.q-about-sources > .q-about-source')].map((li) => {
        const box = li.getBoundingClientRect()
        const name = li.querySelector('.q-about-source-name')!
        const range = document.createRange()
        range.selectNodeContents(name.querySelector('.q-about-chevron') ? name.lastChild! : name)

        return { top: box.top, bottom: box.bottom, height: li.classList.contains('q-about-tmdb') ? name.getBoundingClientRect().height : box.height, textLeft: range.getBoundingClientRect().left, toggle: li.classList.contains('q-about-tmdb') }
      })

      return { toList: list.top - kicker.bottom, kickerLeft: kicker.left, rows }
    })

    expect(at.rows.length, 'the seven data sources').toBe(7)
    expect(Math.abs(at.toList - 16), `the list is ${at.toList}px under its kicker`).toBeLessThanOrEqual(0.75)
    for (const row of at.rows) {
      near(row.height, 40, row.toggle ? 'TMDB’s toggle is 40px' : 'a row is 40px')
      near(row.textLeft - at.kickerLeft, 24, row.toggle ? 'TMDB’s name' : 'a name')
    }
    for (let n = 1; n < at.rows.length; n++) near(at.rows[n]!.top - at.rows[n - 1]!.top, 48, 'one row to the next (40px and 8px)')
  })

  test(`${skin}: a source's host is a link in ctl, and the highlight on hover (AB2)`, async ({ page }) => {
    await openAbout(page, skin)
    const [ctl, hlInk] = [await token(page, '--zx-ctl'), await token(page, '--zx-hl-ink')]
    const links = page.locator('.q-about-source .q-about-link')
    expect(await links.count(), 'seven hosts').toBe(7)

    for (const link of await links.all()) {
      const at = await link.evaluate((node) => {
        const style = getComputedStyle(node)
        const arrow = getComputedStyle(node.querySelector('span[aria-hidden="true"]')!)

        return { colour: style.color, arrow: arrow.backgroundColor }
      })
      expect(at.colour, 'the host is ctl').toBe(ctl)
      expect(at.arrow, 'its arrow follows').toBe(ctl)
    }

    await links.first().hover()
    expect(await links.first().evaluate((node) => getComputedStyle(node).color), 'under the pointer: the highlight’s ink').toBe(hlInk)
  })
}

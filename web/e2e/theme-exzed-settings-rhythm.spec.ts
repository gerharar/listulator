import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * eX-Zed's Settings against the Settings board (57.12p: ST1 to ST4 and ST6, D65 answer 8), on the real screen, in both engines and all six skins. **The sections are 40px apart (ST1); a kicker is 16px over
 * what it heads; a check row is 32px (8px, a 16px line, 8px) and the rows are 4px apart, so the pitch is 36 (ST2); the (?) of a setting is 8px after its label (ST3); the chips of a row are 8px apart (ST4);
 * and the sections' column stops at 1200px, filling the body below that (ST6, D56).** The API-key rows are the desktop app's and have their own spec (`theme-exzed-keyrows`). Quantum is not touched.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

async function openSettings(page: Page, skin: string, width = 1440) {
  await page.setViewportSize({ width, height: 1000 })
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
  await page.getByRole('button', { name: q.settings.title, exact: true }).click()
  await page.locator('.q-settings-sections').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
}

const near = (actual: number, expected: number, what: string) => expect(Math.abs(actual - expected), `${what}: ${actual} against ${expected}`).toBeLessThanOrEqual(0.75)

/** Each section's kicker, its first part and the rows that follow, as boxes. */
const sections = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.q-settings-sections > section')].map((section) => {
      const box = section.getBoundingClientRect()
      const kicker = section.querySelector(':scope > .q-kicker')!.getBoundingClientRect()
      const parts = [...section.children].filter((el) => !el.classList.contains('q-kicker')).map((el) => ({ kind: el.className, top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom, height: el.getBoundingClientRect().height }))

      return { name: section.querySelector(':scope > .q-kicker')!.textContent!, top: box.top, bottom: box.bottom, kickerBottom: kicker.bottom, parts }
    }),
  )

for (const skin of SKINS) {
  test(`${skin}: the sections are 40px apart and each kicker is 16px over what it heads (ST1)`, async ({ page }) => {
    await openSettings(page, skin)
    const found = await sections(page)

    expect(found.length, 'Theme, Skin, Screen, Language').toBeGreaterThanOrEqual(4)
    for (let n = 1; n < found.length; n++) near(found[n]!.top - found[n - 1]!.bottom, 40, `${found[n - 1]!.name} to ${found[n]!.name}`)
    for (const section of found) near(section.parts[0]!.top - section.kickerBottom, 16, `${section.name}: the kicker to its first part`)
  })

  test(`${skin}: a check row is 32px and the rows are 4px apart; a (?) is 8px after its label (ST2, ST3)`, async ({ page }) => {
    await openSettings(page, skin)
    const rows = await page.evaluate((screenName) => {
      const section = [...document.querySelectorAll('.q-settings-sections > section')].find((s) => s.querySelector(':scope > .q-kicker')?.textContent === screenName)!
      const items = [...section.children].filter((el) => !el.classList.contains('q-kicker'))

      return items.map((el) => {
        const own = el.getBoundingClientRect()
        const label = (el.matches('label') ? el : el.querySelector('label'))!.getBoundingClientRect()
        const help = el.querySelector('.q-help')?.getBoundingClientRect()

        return { top: own.top, bottom: own.bottom, height: own.height, label: [label.top, label.height], toHelp: help ? help.left - label.right : null, helpHeight: help ? help.height : null, helpCentre: help ? help.top + help.height / 2 : null, labelCentre: label.top + label.height / 2 }
      })
    }, q.settings.screen)

    expect(rows.length, 'at least Reduce animation motion, the group arrows and the time left').toBeGreaterThanOrEqual(3)
    for (const row of rows) {
      near(row.height, 32, 'a row is 32px')
      near(row.label[1]!, 32, 'its label is 32px')
      if (row.toHelp !== null) {
        near(row.toHelp, 8, 'the label to its (?)')
        near(row.helpCentre!, row.labelCentre, 'the (?) and the label share a centre line')
      }
    }
    for (let n = 1; n < rows.length; n++) near(rows[n]!.top - rows[n - 1]!.bottom, 4, 'one row to the next')
    expect(rows.some((row) => row.toHelp !== null), 'some rows have a (?)').toBe(true)
  })

  test(`${skin}: the chips of a row are 8px apart: the theme, the skin and the language (ST4)`, async ({ page }) => {
    await openSettings(page, skin)
    const gaps = await page.evaluate(() =>
      [...document.querySelectorAll('.q-settings-sections .q-settings-row')].map((row) => {
        const boxes = [...row.children].map((el) => el.getBoundingClientRect())

        return { count: boxes.length, gaps: boxes.slice(1).map((box, n) => box.left - boxes[n]!.right), top: boxes[0]!.top }
      }),
    )

    expect(gaps.length, 'the theme, the skin and the language rows').toBe(3)
    for (const row of gaps) {
      expect(row.count).toBeGreaterThan(1)
      for (const gap of row.gaps) near(gap, 8, 'between two chips')
    }
  })

  test(`${skin}: the sections' column stops at 1200px and is the body's width below that (ST6)`, async ({ page }) => {
    await openSettings(page, skin, 1800)
    const wide = await page.evaluate(() => ({ column: document.querySelector('.q-settings-sections')!.getBoundingClientRect().width, body: document.querySelector('.q-settings-body')!.clientWidth }))
    expect(wide.body, 'a body wider than the cap').toBeGreaterThan(1250)
    near(wide.column, 1200, 'the column at a wide window')

    await page.setViewportSize({ width: 1128, height: 1000 })
    await page.waitForTimeout(300)
    const narrow = await page.evaluate(() => {
      const body = document.querySelector('.q-settings-body')!
      const style = getComputedStyle(body)

      return { column: document.querySelector('.q-settings-sections')!.getBoundingClientRect().width, inner: body.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) }
    })
    expect(narrow.inner, 'a body narrower than the cap').toBeLessThan(1200)
    near(narrow.column, narrow.inner, 'the column at the narrowest window is the body')
  })
}

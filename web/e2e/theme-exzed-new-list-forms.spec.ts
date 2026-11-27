import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * eX-Zed's Use Hands and Import tabs against the NewList-Hand and NewList-Import boards (57.12k: NL15 to NL18), on the real screen, in both engines and all six skins.
 * **Use Hands is a column of parts 24px apart (Title, Description, Items with its help text, Status, the actions row), the help text 8px under the Items box, Create List 24px
 * before its count (NL15). Import is a column 24px apart that stops at 1100px (NL16); the read-out of a picked file is the 16px dim line on a 24px line, as the other hints are (NL17);
 * and a refusal that runs to several lines has its (!) on the first line, not centred on all of them (NL18, design's D65 answer 4).** Quantum is not touched.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

async function open(page: Page, skin: string, tab: string, width: number) {
  await page.setViewportSize({ width, height: 900 })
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
  await page.getByRole('button', { name: q.home.newList }).click()
  await page.locator('.q-tile', { hasText: /^Movies/ }).click()
  await page.getByRole('tab', { name: tab }).click()
  // The Spectrum font decides every height here: measure after it has loaded, and after the layer has settled.
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(500)
}

const near = (actual: number, expected: number, what: string) => expect(Math.abs(actual - expected), `${what}: ${actual} against ${expected}`).toBeLessThanOrEqual(0.75)

/** The space between each pair of neighbours in a column: the bottom of one to the top of the next. */
const gaps = (page: Page, selector: string) =>
  page.evaluate((column) => {
    const parts = [...document.querySelector(column)!.children].filter((el) => el.getBoundingClientRect().height > 0)
    const rects = parts.map((el) => el.getBoundingClientRect())

    return rects.slice(1).map((rect, n) => rect.top - rects[n]!.bottom)
  }, selector)

for (const skin of SKINS) {
  test(`${skin}: Use Hands is a column of parts 24px apart, its help text 8px under the Items box, Create List 24px before its count (NL15)`, async ({ page }) => {
    await open(page, skin, q.createList.handTab, 1440)

    const between = await gaps(page, '.q-hand')
    expect(between.length, 'Title, Description, Items, Status, the actions row: four gaps').toBe(4)
    for (const gap of between) near(gap, 24, 'between the form’s parts')

    const parts = await page.evaluate((items) => {
      const box = [...document.querySelectorAll('.q-hand textarea')].find((el) => el.closest('.q-field')?.textContent?.startsWith(items))!
      const hint = document.querySelector('.q-hand-hint')!.getBoundingClientRect()
      const create = document.querySelector('.q-hand-actions .q-btn')!.getBoundingClientRect()
      const count = document.querySelector('.q-hand-count')!.getBoundingClientRect()

      return { hintGap: hint.top - box.getBoundingClientRect().bottom, createGap: count.left - create.right }
    }, q.addByHand.itemsLabel)
    near(parts.hintGap, 8, 'the help text under the Items box')
    near(parts.createGap, 24, 'Create List to its count')
  })

  test(`${skin}: Import is a column of parts 24px apart that stops at 1100px, its hint and Import on one centred row (NL16)`, async ({ page }) => {
    await open(page, skin, q.createList.importTab, 1800)

    const at = await page.evaluate(() => {
      const column = document.querySelector('.q-import')!
      const footer = document.querySelector('.q-import-footer')!.getBoundingClientRect()
      const button = document.querySelector('.q-import-actions .q-btn')!.getBoundingClientRect()
      const body = document.querySelector('.q-create-body')!

      return {
        width: column.getBoundingClientRect().width,
        room: body.clientWidth - 48,
        centres: [footer.top + footer.height / 2, button.top + button.height / 2],
        apart: button.left - footer.right,
      }
    })
    expect(at.room, 'the room is more than the column takes').toBeGreaterThan(1100)
    near(at.width, 1100, 'the column')
    near(at.centres[0]!, at.centres[1]!, 'the hint and Import share a centre line')
    expect(at.apart, 'the hint and Import are at the row’s two ends, at least 24px apart').toBeGreaterThanOrEqual(24)

    const between = await gaps(page, '.q-import')
    expect(between.length, 'the pick row, the box, the actions row: two gaps').toBe(2)
    for (const gap of between) near(gap, 24, 'between the tab’s parts')
  })

  test(`${skin}: the read-out of a picked file is the 16px dim line on 24px (NL17)`, async ({ page }) => {
    await open(page, skin, q.createList.importTab, 1440)
    await page.locator('.q-import input[type="file"]').setInputFiles({ name: 'drinks.yaml', mimeType: 'text/yaml', buffer: Buffer.from('title: Drinks\ncategory: movie\nitems:\n  - { title: A }\n') })
    const readout = page.locator('.q-import-readout')
    await expect(readout).toBeVisible()

    const type = await page.evaluate(() => {
      const read = (selector: string) => {
        const style = getComputedStyle(document.querySelector(selector)!)

        return { size: style.fontSize, line: style.lineHeight, weight: style.fontWeight, spacing: style.letterSpacing, colour: style.color, family: style.fontFamily }
      }

      return { readout: read('.q-import-readout'), footer: read('.q-import-footer') }
    })
    expect(type.readout.size, 'the size').toBe('16px')
    expect(type.readout.line, 'the line').toBe('24px')
    expect(type.readout.weight, 'the weight').toBe('400')
    expect(type.readout.spacing, 'no letter-spacing').toMatch(/^(0px|normal)$/)
    expect(type.readout.colour, 'the hints’ dim colour').toBe(type.footer.colour)
    expect(type.readout.family, 'the hints’ font, not Quantum’s mono').toBe(type.footer.family)
  })

  test(`${skin}: a refusal that runs to several lines has its (!) on the first line, 8px before the sentence (NL18)`, async ({ page }) => {
    await open(page, skin, q.createList.importTab, 1100)
    await page.getByLabel(q.importFile.boxLabel).fill('title: X\ncategory: board games\nitems:\n  - { title: A }\n')
    await page.getByRole('button', { name: q.importFile.import, exact: true }).click()
    const line = page.getByRole('alert')
    await expect(line).toBeVisible()

    const at = await line.evaluate((node) => {
      const style = getComputedStyle(node)
      const mark = getComputedStyle(node, '::before')

      return { height: node.getBoundingClientRect().height, align: style.alignItems, gap: style.columnGap, lineHeight: style.lineHeight, markTop: mark.marginTop, markSize: [mark.width, mark.height] }
    })
    expect(at.height, 'the sentence really runs to several 24px lines in a body this narrow').toBeGreaterThanOrEqual(48)
    expect(at.align, 'the (!) is at the top of the line, not centred on all of it').toBe('flex-start')
    expect(at.markTop, 'and 4px down: centred on the first 24px line').toBe('4px')
    expect(at.markSize, 'a 16px pixel mark').toEqual(['16px', '16px'])
    expect(at.gap, '8px before the sentence').toBe('8px')
  })
}

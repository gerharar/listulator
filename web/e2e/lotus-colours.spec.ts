import { expect, test, type Locator, type Page } from '@playwright/test'
import { en } from '../src/locale/en.js'

/**
 * 1L Lotus, each colour one job (X-022 point 13, task 62.6), read from the page in a real browser. The values are design's literals, not the tokens read back: the other Lotus specs compare a
 * rule with the token it names, so a rule that reached for the wrong role would still pass them; here a year is `#595959` (it was the control's blue, which made secondary text look
 * clickable), a kicker is black, a picked chip is bright blue with the 2px `paper` gap inside its edge (option C), a chip under the pointer is black with white words, and a focused
 * field's border is bright blue (the accent was black, the frame's own colour, so a focus showed no change). In both engines.
 * This pins what 58.0 and 60.0 took into the tokens and 62.3 built; it could not be red first.
 */
const BLUE = 'rgb(0, 0, 255)'
const BLACK = 'rgb(0, 0, 0)'
const WHITE = 'rgb(255, 255, 255)'
const PAPER = 'rgb(215, 215, 215)'
const SECONDARY = 'rgb(89, 89, 89)'
const q = en.quantum

async function boot(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: 'exzed-1l' }))
}

const style = (locator: Locator, names: string[]) =>
  locator.evaluate((element, list) => Object.fromEntries(list.map((name) => [name, getComputedStyle(element).getPropertyValue(name)])), names)

test.describe('1L Lotus', () => {
  test('secondary text is #595959 and a kicker is black, neither the control blue', async ({ page }) => {
    const title = `Lotus colours ${Date.now()}`
    const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: ${title}\ncategory: movie\nitems:\n  - { title: "Item 001", year: 1999, minutes: 30 }\n  - { title: "Item 002", year: 2001, minutes: 30 }\n` } })
    expect(made.status()).toBe(201)
    const id = (await made.json()).id as string
    try {
      await boot(page)
      await page.goto('/')
      await page.locator('.q-home-row').first().waitFor()
      await page.evaluate(() => document.fonts.ready)

      expect(await style(page.locator('.q-kicker').first(), ['color']), 'a kicker').toEqual({ color: BLACK })

      await page.locator('.q-home-row', { hasText: title }).click()
      await page.locator('.q-item').first().waitFor()
      await page.mouse.move(0, 0)
      const year = page.locator('.q-item .q-year').first()
      await year.waitFor()
      expect(await style(year, ['color']), 'a year').toEqual({ color: SECONDARY })
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })

  test('a picked chip is bright blue with the 2px paper gap, and a chip under the pointer is black with white words', async ({ page }) => {
    await boot(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const chips = page.locator('.q-chip.choice:not(.skin)')
    await chips.first().waitFor()
    const picked = chips.and(page.locator('[aria-pressed="true"]')).first()
    const unpicked = chips.and(page.locator('[aria-pressed="false"]')).first()

    const on = await style(picked, ['background-color', 'border-top-color', 'border-top-width', 'color', 'box-shadow'])
    expect(on['background-color'], 'picked ground').toBe(BLUE)
    expect(on['border-top-color'], 'picked edge').toBe(BLUE)
    expect(on['border-top-width'], 'picked edge width').toBe('2px')
    expect(on.color, 'picked words').toBe(WHITE)
    expect(on['box-shadow'], 'the paper gap inside the edge').toBe(`${PAPER} 0px 0px 0px 2px inset`)

    await unpicked.hover()
    expect(await style(unpicked, ['background-color', 'color']), 'under the pointer').toEqual({ 'background-color': BLACK, color: WHITE })
    await page.mouse.move(0, 0)
  })

  test('a focused field has a bright blue border', async ({ page }) => {
    await boot(page)
    await page.goto('/')
    await page.getByRole('button', { name: q.home.newList }).click()
    await page.locator('.q-tile').first().click()
    await page.getByRole('tab', { name: q.createList.handTab }).click()
    const field = page.getByLabel(q.addByHand.titleLabel, { exact: true })
    await field.waitFor()
    await page.evaluate(() => document.fonts.ready)

    await field.blur()
    expect((await style(field, ['border-top-color']))['border-top-color'], 'at rest the border is the frame, black').toBe(BLACK)
    await field.focus()
    expect(await style(field, ['border-top-color', 'border-bottom-color', 'outline-style']), 'focused').toEqual({ 'border-top-color': BLUE, 'border-bottom-color': BLUE, 'outline-style': 'none' })
  })
})

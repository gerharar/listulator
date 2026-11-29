import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * eX-Zed's Search tab against the NewList-Search, -Books and -Music boards (57.12m: NL5 to NL10), on the real screen, in both engines and all six skins. **The column's rhythm is the board's margins, not
 * one gap: 16px from the form to the facets, 32px from the facets (or the form) to the progress line and to the results head, 24px to a notice and from a notice to the results head, 8px from the head
 * to the first row (NL5); the field is 16px from Search (NL6); the results head is the `lab` kicker and a 4px checker dither to its right, 16px apart, with no line under it (NL7); the rows are 2px
 * apart and 2px from their details, which are 8px above the next row (NL8); an open row's actions are 12px under its provenance line and its description stops at 960px (NL9); the facets' kicker is
 * 16px from the first chip (NL10).** The key card's 24px above the form was pinned in 57.12l. Quantum is not touched.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

const LONG = 'All nine episodes of the main saga in release order, from A New Hope to The Rise of Skywalker, with the sequels and the extras that came with them, told start to finish.'
const sources = [
  { externalRef: 'rhythm-1', title: 'Rhythm source one', detail: 'Group · XX', itemCount: 5, description: LONG },
  { externalRef: 'rhythm-2', title: 'Rhythm source two', detail: 'Group · YY', itemCount: 7, description: 'Short.' },
  { externalRef: 'rhythm-3', title: 'Rhythm source three', detail: 'Group · ZZ', itemCount: 9, description: 'Short.' },
]

async function open(page: Page, skin: string, answer: Parameters<Page['route']>[1], { search = true } = {}) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
    } catch {
      return
    }
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: skin }))
  await page.route('**/api/media-types/music/search**', answer)
  await page.route('**/api/media-types/music/expansion**', (route) => route.fulfill({ json: { itemCount: 5 } }))
  await page.goto('/')
  await page.getByRole('button', { name: q.home.newList }).click()
  await page.locator('.q-tile', { hasText: /^Music/ }).click()
  await page.getByLabel(q.search.queryLabel('MusicBrainz'), { exact: true }).fill('rhythm')
  if (search) await page.getByRole('button', { name: 'Search', exact: true }).click()
  // The Spectrum font decides every height here: measure after it has loaded.
  await page.evaluate(() => document.fonts.ready)
}

const found = (route: Parameters<Parameters<Page['route']>[1]>[0]) => route.fulfill({ json: { sources } })

/** The distance from the bottom of one element to the top of the next. */
const between = (page: Page, above: string, below: string) =>
  page.evaluate(
    ([a, b]) => document.querySelector(b!)!.getBoundingClientRect().top - document.querySelector(a!)!.getBoundingClientRect().bottom,
    [above, below],
  )

const near = (actual: number, expected: number, what: string) => expect(Math.abs(actual - expected), `${what}: ${actual} against ${expected}`).toBeLessThanOrEqual(0.75)

for (const skin of SKINS) {
  test(`${skin}: the form is 16px from the facets, the facets 32px from the results head, the head 8px from the first row (NL5)`, async ({ page }) => {
    await open(page, skin, found)
    await page.locator('.q-result').first().waitFor()

    near(await between(page, '.q-search-form', '.q-search-facet'), 16, 'the form to the facets')
    near(await between(page, '.q-search-facet', '.q-search-results-head'), 32, 'the facets to the results head')
    near(await between(page, '.q-search-results-head', '.q-result'), 8, 'the head to the first row')
  })

  test(`${skin}: the progress line is 32px under the facets (NL5)`, async ({ page }) => {
    await open(page, skin, () => new Promise<void>(() => undefined))
    await page.locator('.q-search-progress').waitFor()

    near(await between(page, '.q-search-facet', '.q-search-progress'), 32, 'the facets to the progress line')
  })

  test(`${skin}: an error block is 24px under the facets, and a strip over results is 24px from them and from the head (NL5)`, async ({ page }) => {
    await open(page, skin, (route) => route.fulfill({ status: 409, json: { code: 'search.unavailableOffline', params: { category: 'Music' } } }))
    await page.locator('.q-error-block').waitFor()
    near(await between(page, '.q-search-facet', '.q-error-block'), 24, 'the facets to the error block')
  })

  test(`${skin}: a notice strip over results is 24px under the facets and 24px over the results head (NL5)`, async ({ page }) => {
    await open(page, skin, (route) => route.fulfill({ json: { sources, libraryUnreachable: true } }))
    await page.locator('.q-error-strip').waitFor()
    await page.locator('.q-result').first().waitFor()

    near(await between(page, '.q-search-facet', '.q-error-strip'), 24, 'the facets to the strip')
    near(await between(page, '.q-error-strip', '.q-search-results-head'), 24, 'the strip to the results head')
  })

  test(`${skin}: the field is 16px from Search, and the facets' kicker 16px from its first chip (NL6, NL10)`, async ({ page }) => {
    await open(page, skin, found, { search: false })
    const at = await page.evaluate(() => {
      const field = document.querySelector('.q-search-form .q-field')!.getBoundingClientRect()
      const button = document.querySelector('.q-search-form > .q-btn')!.getBoundingClientRect()
      const kicker = document.querySelector('.q-search-facet .q-kicker')!.getBoundingClientRect()
      const chip = document.querySelector('.q-search-facet .q-chip, .q-search-facet button')!.getBoundingClientRect()

      return { toSearch: button.left - field.right, toChip: chip.left - kicker.right }
    })

    near(at.toSearch, 16, 'the field to Search')
    near(at.toChip, 16, 'the facets’ kicker to the first chip')
  })

  test(`${skin}: the results head is a 16px lab kicker and a 4px checker dither to its right, 16px apart, with no line under it (NL7)`, async ({ page }) => {
    await open(page, skin, found)
    await page.locator('.q-result').first().waitFor()
    const lab = await page.evaluate(() => {
      const probe = document.createElement('i')
      probe.style.color = 'var(--zx-lab)'
      document.body.append(probe)
      const colour = getComputedStyle(probe).color
      probe.remove()

      return colour
    })
    const at = await page.evaluate(() => {
      const head = document.querySelector('.q-search-results-head')!
      const style = getComputedStyle(head)
      const dither = getComputedStyle(head, '::after')
      const kicker = getComputedStyle(head.querySelector('.q-kicker')!)

      return {
        line: style.borderBottomWidth,
        gap: style.columnGap,
        justify: style.justifyContent,
        dither: { content: dither.content, height: dither.height, width: parseFloat(dither.width), image: dither.backgroundImage, size: dither.backgroundSize },
        kicker: { size: kicker.fontSize, line: kicker.lineHeight, weight: kicker.fontWeight, colour: kicker.color },
      }
    })

    expect(at.line, 'no line under the head').toBe('0px')
    expect(at.gap, '16px between the kicker and the dither').toBe('16px')
    expect(at.dither.content, 'the dither is a drawn bar').toBe('""')
    expect(at.dither.height, 'the dither is 4px high').toBe('4px')
    expect(at.dither.width, 'and takes the rest of the row').toBeGreaterThan(300)
    expect(at.dither.image, 'a 2px checker').toContain('repeating-conic-gradient')
    expect(at.dither.size, 'in 4px cells').toBe('4px 4px')
    expect(at.kicker, 'a 16px lab kicker').toEqual({ size: '16px', line: '16px', weight: '400', colour: lab })
  })

  test(`${skin}: the rows are 2px apart and 2px from their details, which end 8px above the next row (NL8)`, async ({ page }) => {
    await open(page, skin, found)
    await page.locator('.q-result').first().waitFor()
    const rows = page.locator('.q-result')
    const [first, second, third] = [await rows.nth(0).boundingBox(), await rows.nth(1).boundingBox(), await rows.nth(2).boundingBox()]
    near(second!.y - (first!.y + first!.height), 2, 'one row to the next')
    near(third!.y - (second!.y + second!.height), 2, 'the next to the one after')

    await rows.first().click()
    const details = page.locator('.q-result-more')
    await details.waitFor()
    const [row, more, next] = [await rows.nth(0).boundingBox(), await details.boundingBox(), await rows.nth(1).boundingBox()]
    near(more!.y - (row!.y + row!.height), 2, 'a row to its details')
    near(next!.y - (more!.y + more!.height), 10, 'the details to the next row (their 8px margin and the 2px between)')
  })

  test(`${skin}: an open row's actions are 12px under its provenance line, and its description has no width cap (D67 and H-021: it runs to the details' edge, as Quantum's does)`, async ({ page }) => {
    await open(page, skin, found)
    await page.locator('.q-result').first().click()
    await page.locator('.q-result-more').waitFor()

    near(await between(page, '.q-result-more .prov', '.q-result-more .actions'), 12, 'the provenance line to the actions')
    const desc = page.locator('.q-result-more .desc')
    expect(await desc.evaluate((node) => getComputedStyle(node).maxWidth), 'no cap').toBe('none')
    // The description fills its parent's content box: the same width as the provenance line's block, whatever the window.
    const [text, room] = await Promise.all([
      desc.evaluate((node) => node.getBoundingClientRect().width),
      desc.evaluate((node) => {
        const parent = node.parentElement!
        const style = getComputedStyle(parent)

        return parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      }),
    ])
    near(text, room, 'the description fills the details')
  })
}

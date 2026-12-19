import { expect, test, type Locator, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * eX-Zed's no-key card, the search's progress line and its error block against the NewList-Search-NoKey and NewList-Search-Books boards (57.12l: NL1 to NL4), on the real screen, in both
 * engines and all six skins. **The key card is a 2px `frame` box on the paper, 16px of padding and 8px between its parts, its title 16px `ink` and its words 16px `ink2` on 24px lines (NL1);
 * its fields are 40px high, share the row's width equally and stand 16px apart and 16px before Save, the row 16px under the words (the gap and 8px more), the card 24px above the search form
 * (NL2); the progress line has no box: a 24px spinner and the words 8px after it (the Spinner card's gap, not the board's 16: DECISIONS 57.12.0) in 16px `ink2` (57.12o drew it `ctl` from the board's `dim ctlc`; D66, 2026-11-29: it only informs, so `ink2`) on a 24px line (NL3); the
 * search's error block stops at 800px (NL4).** The progress line's 32px under the facets and the column's other gaps are NL5 (slice m). Quantum is not touched.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

const style = (locator: Locator, props: string[]) => locator.evaluate((element, names) => Object.fromEntries(names.map((name) => [name, getComputedStyle(element).getPropertyValue(name)])), props)
const token = (page: Page, name: string) =>
  page.evaluate((n) => {
    const probe = document.createElement('i')
    probe.style.color = `var(${n})`
    document.body.append(probe)
    const colour = getComputedStyle(probe).color
    probe.remove()

    return colour
  }, name)

async function seed(page: Page, skin: string) {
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
}

/** Games' search with no key: the registry says it is not available, and the page stands in for the desktop app (the keys live there). */
async function openNoKey(page: Page, skin: string) {
  await seed(page, skin)
  await page.route('**/api/media-types', async (route) => {
    const response = await route.fetch()
    const types = (await response.json()) as Array<{ key: string; searchAvailable: boolean; keySource?: string }>
    for (const type of types) {
      if (type.key === 'game') {
        type.searchAvailable = false
        type.keySource = 'igdb'
      }
    }
    await route.fulfill({ json: types })
  })
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.evaluate(() => {
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        invoke: async (command: string) => (command === 'plugin:store|load' ? 1 : command === 'plugin:store|get' ? [null, false] : null),
        transformCallback: () => 0,
        metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
      },
    })
  })
  await page.getByRole('button', { name: q.home.newList }).click()
  await page.locator('.q-tile', { hasText: /^Games/ }).click()
  await page.locator('.q-keycard').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
}

async function openMusic(page: Page, skin: string, answer: Parameters<Page['route']>[1]) {
  await seed(page, skin)
  await page.route('**/api/media-types/music/search**', answer)
  await page.goto('/')
  await page.getByRole('button', { name: q.home.newList }).click()
  await page.locator('.q-tile', { hasText: /^Music/ }).click()
  await page.getByLabel(q.search.queryLabel('MusicBrainz'), { exact: true }).fill('zelda')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.evaluate(() => document.fonts.ready)
}

const near = (actual: number, expected: number, what: string) => expect(Math.abs(actual - expected), `${what}: ${actual} against ${expected}`).toBeLessThanOrEqual(0.75)

for (const skin of SKINS) {
  test(`${skin}: the key card is a 2px frame box on the paper, 16px of padding, 8px between its parts, 16px ink title and 16px ink2 words on 24px lines (NL1)`, async ({ page }) => {
    await openNoKey(page, skin)
    const card = page.locator('.q-keycard')
    const [frame, paper, ink, ink2] = await Promise.all(['--zx-frame', '--zx-paper', '--zx-ink', '--zx-ink2'].map((name) => token(page, name)))

    expect(await style(card, ['border-top-width', 'border-top-style', 'border-top-color', 'border-left-width', 'background-color', 'padding-top', 'padding-left', 'padding-bottom', 'padding-right', 'row-gap'])).toEqual({
      'border-top-width': '2px',
      'border-top-style': 'solid',
      'border-top-color': frame,
      'border-left-width': '2px',
      'background-color': paper,
      'padding-top': '16px',
      'padding-left': '16px',
      'padding-bottom': '16px',
      'padding-right': '16px',
      'row-gap': '8px',
    })
    expect(await style(card.locator('.q-keycard-title'), ['color', 'font-size', 'font-weight', 'line-height'])).toEqual({ color: ink, 'font-size': '16px', 'font-weight': '400', 'line-height': '24px' })
    expect(await style(card.locator('.q-keycard-body'), ['color', 'font-size', 'font-weight', 'line-height', 'margin-top'])).toEqual({ color: ink2, 'font-size': '16px', 'font-weight': '400', 'line-height': '24px', 'margin-top': '0px' })
    // The link takes the card's type: 16px on a 24px line (the sweep found it at 15px, which is off the theme's 16 / 24 / 32).
    expect(await style(card.locator('.q-keycard-link'), ['font-size', 'line-height'])).toEqual({ 'font-size': '16px', 'line-height': '24px' })
  })

  test(`${skin}: the key row has two 40px fields of one width 16px apart, then a 40px Save 16px after them, 16px under the words, and the card is 24px above the search form (NL2)`, async ({ page }) => {
    await openNoKey(page, skin)
    const at = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
      const fields = [...document.querySelectorAll('.q-keycard-field input')].map((el) => el.getBoundingClientRect())
      const save = rect('.q-keycard-row > button[type="submit"]')

      return {
        fields: fields.map((box) => [box.width, box.height]),
        betweenFields: fields[1]!.left - fields[0]!.right,
        toSave: save.left - fields[1]!.right,
        saveHeight: save.height,
        rowToBody: rect('.q-keycard-row').top - rect('.q-keycard-body').bottom,
        cardToForm: rect('.q-search-form').top - rect('.q-keycard').bottom,
      }
    })

    expect(at.fields.length, 'IGDB takes two fields').toBe(2)
    for (const [width, height] of at.fields) {
      expect(height, 'a field is 40px high').toBe(40)
      expect(width, 'a field has room for “Your Client Secret” and its eye at 16px, not Quantum’s fixed 200px').toBeGreaterThanOrEqual(344)
    }
    near(at.fields[0]![0]!, at.fields[1]![0]!, 'the two fields are one width')
    near(at.betweenFields, 16, 'between the two fields')
    near(at.toSave, 16, 'from the second field to Save')
    expect(at.saveHeight, 'Save is 40px high').toBe(40)
    near(at.rowToBody, 16, 'the row under the words')
    near(at.cardToForm, 24, 'the card above the search form')

    // One main button: Search is the `acc` block, Save the bracketed secondary (design, Checkpoint N; X-038 5; BL-216).
    const save = page.locator('.q-keycard-row > button[type="submit"]')
    expect(await save.evaluate((el) => getComputedStyle(el, '::before').content), 'Save is bracketed').toContain('[')
    const fill = (locator: typeof save) => locator.evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(await fill(save), 'and not filled as Search is').not.toBe(await fill(page.getByRole('button', { name: 'Search', exact: true })))
  })

  test(`${skin}: the progress line has no box: a 24px spinner and its words 8px after, 16px ink2 on a 24px line (NL3)`, async ({ page }) => {
    await openMusic(page, skin, () => new Promise<void>(() => undefined))
    const line = page.locator('.q-search-progress')
    await expect(line).toBeVisible()
    const ink2 = await token(page, '--zx-ink2')

    expect(await style(line, ['border-top-width', 'border-bottom-width', 'border-left-width', 'background-color', 'padding-top', 'padding-left', 'min-height', 'column-gap', 'font-size', 'font-weight', 'line-height', 'color'])).toEqual({
      'border-top-width': '0px',
      'border-bottom-width': '0px',
      'border-left-width': '0px',
      'background-color': 'rgba(0, 0, 0, 0)',
      'padding-top': '0px',
      'padding-left': '0px',
      'min-height': '0px',
      'column-gap': '8px',
      'font-size': '16px',
      'font-weight': '400',
      'line-height': '24px',
      color: ink2,
    })
    const spinner = (await line.locator('.q-spinner').boundingBox())!
    expect([spinner.width, spinner.height], 'the spinner is 24px').toEqual([24, 24])
    const words = await line.evaluate((node) => {
      const range = document.createRange()
      range.selectNodeContents(node.lastElementChild!)

      return range.getBoundingClientRect().left
    })
    near(words - (spinner.x + spinner.width), 8, 'the words after the spinner')
    near((await line.boundingBox())!.height, 24, 'the line’s own height')
  })

  test(`${skin}: the search's error block stops at 800px (NL4)`, async ({ page }) => {
    await openMusic(page, skin, (route) => route.fulfill({ status: 409, json: { code: 'search.unavailableOffline', params: { category: 'Music' } } }))
    const block = page.locator('.q-search .q-error-block')
    await expect(block).toBeVisible()

    near((await block.boundingBox())!.width, 800, 'the error block')
    expect(await style(block, ['max-width']), 'a cap, not a width').toEqual({ 'max-width': '800px' })
  })
}

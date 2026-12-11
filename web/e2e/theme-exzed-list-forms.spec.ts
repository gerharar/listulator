import { expect, test, type Locator, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * eX-Zed's list forms against the List-Popovers board (57.12d: LS1, LS6, LS7), on the real screen, in both engines and all six skins. **The edit popovers (item and list) are a column of
 * parts 16px apart (the Popover card's `gap:16px`), Year and Duration 16px apart, the actions row 16px under the last field with no margin of its own (LS1); the add form under the
 * rows is a 2px rule with `16px 0` of padding and 8px between its fields, no margin above the rule (LS6); the filter field's ✕ is a 32x32 button 4px in from the field's top and right edge
 * (2px inside its border), and its hover is the highlight block, `acc` with `acc-ink` (LS7).** Quantum is not touched.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

async function openList(page: Page, skin: string) {
  const rows = Array.from({ length: 6 }, (_, n) => `  - { title: "Item ${n + 1}", minutes: 30, group: "Season ${Math.floor(n / 3) + 1}" }`)
  const title = `e2e list forms ${skin} ${Date.now()} ${Math.random().toString(36).slice(2, 8)}`
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: ${title}\ncategory: movie\nitems:\n${rows.join('\n')}\n` } })
  expect(made.status()).toBe(201)
  const id = (await made.json()).id as string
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
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator('.q-item').first().waitFor()
  await page.evaluate(() => document.fonts.ready)

  return id
}

const token = (page: Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), name)
const rgb = (hex: string) => `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`
const style = (locator: Locator, props: string[]) => locator.evaluate((element, names) => Object.fromEntries(names.map((name) => [name, getComputedStyle(element).getPropertyValue(name)])), props)
const box = async (locator: Locator) => (await locator.boundingBox())!

for (const skin of SKINS) {
  test.describe(`with the theme exzed, skin ${skin}`, () => {
    test('the item edit popover is a column of parts 16px apart, Year and Duration 16px apart, the actions 16px under the note (LS1)', async ({ page }) => {
      const id = await openList(page, skin)
      try {
        await page.locator('.q-item').first().hover()
        await page.locator('.q-item').first().locator('.q-icon-btn.edit').first().click({ force: true })
        const pop = page.locator('.q-pop').first()
        await pop.locator('.q-edit').waitFor()
        await expect(pop).toHaveCSS('opacity', '1')
        const edit = pop.locator('.q-edit')
        expect((await style(edit, ['row-gap']))['row-gap'], 'the column gap').toBe('16px')
        expect((await style(edit.locator('.q-edit-pair'), ['column-gap']))['column-gap'], 'Year and Duration').toBe('16px')
        const year = await box(edit.locator('.q-edit-year'))
        const grow = await box(edit.locator('.q-edit-grow'))
        expect(grow.x - (year.x + year.width), 'Year to Duration, drawn').toBe(16)
        expect((await style(edit.locator('.q-edit-actions'), ['margin-top']))['margin-top'], 'the actions have no margin of their own').toBe('0px')
        const note = await box(edit.locator('.q-edit-note-block'))
        const actions = await box(edit.locator('.q-edit-actions'))
        expect(actions.y - (note.y + note.height), 'the actions row is 16px under the note').toBe(16)
        const title = await box(edit.locator('.q-field').first())
        const pair = await box(edit.locator('.q-edit-pair'))
        expect(pair.y - (title.y + title.height), 'the pair is 16px under the title field').toBe(16)
      } finally {
        await page.request.delete(`/api/lists/${id}`)
      }
    })

    test('the Edit list popover is a column of parts 16px apart, its actions 16px under the status row (LS1)', async ({ page }) => {
      const id = await openList(page, skin)
      try {
        await page.getByRole('button', { name: q.list.moreMenu.kicker, exact: true }).click()
        await page.getByRole('button', { name: q.list.moreMenu.edit, exact: true }).click()
        const edit = page.locator('.q-pop .q-edit')
        await edit.waitFor()
        await expect(page.locator('.q-pop').first()).toHaveCSS('opacity', '1')
        expect((await style(edit, ['row-gap']))['row-gap'], 'the column gap').toBe('16px')
        expect((await style(edit.locator('.q-edit-actions'), ['margin-top']))['margin-top'], 'the actions have no margin of their own').toBe('0px')
        const status = await box(edit.locator('.q-field').last())
        const actions = await box(edit.locator('.q-edit-actions'))
        expect(actions.y - (status.y + status.height), 'the actions row is 16px under the status row').toBe(16)
        const children = await edit.evaluate((el) => [...el.children].map((child) => child.getBoundingClientRect()).map((r) => ({ top: r.top, bottom: r.bottom })))
        for (let i = 1; i < children.length; i++) expect(children[i]!.top - children[i - 1]!.bottom, `part ${i} is 16px under the one before`).toBe(16)
      } finally {
        await page.request.delete(`/api/lists/${id}`)
      }
    })

    test('the add form is a 2px rule with 16px above and below its fields, 8px between them, and no margin over the rule (LS6)', async ({ page }) => {
      const id = await openList(page, skin)
      try {
        const form = page.locator('.q-add-item')
        await form.scrollIntoViewIfNeeded()
        expect(await style(form, ['margin-top', 'padding-top', 'padding-bottom', 'border-top-width'])).toEqual({
          'margin-top': '0px',
          'padding-top': '16px',
          'padding-bottom': '16px',
          'border-top-width': '2px',
        })
        expect((await style(form.locator('.q-add-item-row'), ['column-gap']))['column-gap'], 'between the fields').toBe('8px')
        const f = await box(form)
        const row = await box(form.locator('.q-add-item-row'))
        expect(row.y - (f.y + 2), 'the fields start 16px under the rule').toBe(16)
        expect(f.y + f.height - (row.y + row.height), 'and the form ends 16px under them').toBe(16)
      } finally {
        await page.request.delete(`/api/lists/${id}`)
      }
    })

    test('the filter ✕ is 32x32, 4px in from the field’s top and right edge, and its hover is the highlight (LS7)', async ({ page }) => {
      const id = await openList(page, skin)
      try {
        const input = page.locator('.q-filter-input')
        await input.fill('Item')
        const clear = page.locator('.q-filter-clear')
        await clear.waitFor()
        await page.mouse.move(0, 0)
        const field = await box(page.locator('.q-filter-field'))
        const c = await box(clear)
        expect([c.width, c.height], 'the ✕ is 32x32').toEqual([32, 32])
        expect(field.x + field.width - (c.x + c.width), 'the right edge: 4px in').toBe(4)
        expect(c.y - field.y, 'the top edge: 4px in').toBe(4)
        expect(field.y + field.height - (c.y + c.height), 'and 4px above the bottom').toBe(4)
        const [acc, accInk, ctl] = await Promise.all([token(page, '--zx-acc'), token(page, '--zx-acc-ink'), token(page, '--zx-ctl')])
        expect((await style(clear, ['background-color', 'color'])), 'at rest').toEqual({ 'background-color': 'rgba(0, 0, 0, 0)', color: rgb(ctl) })
        await clear.hover()
        expect(await style(clear, ['background-color', 'color']), 'hovered: the highlight block').toEqual({ 'background-color': rgb(acc), color: rgb(accInk) })
      } finally {
        await page.request.delete(`/api/lists/${id}`)
      }
    })
  })
}

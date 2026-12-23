import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * The lists that drop from the add row's Group field and its Type / Medium field under eX-Zed (found by the owner at Checkpoint H, 2026-12-02: Mega's Medium list "breaks the words inside",
 * and so does Group's). At 16px a character the fields' Quantum widths (Group 200px, Type / Medium 160px) hold about seven to nine characters of an option, so "Documentary",
 * "Dokumentation", "Keine Gruppe" and any longer group name took two or four lines. The fields cannot grow: at a 1080px window the row is 776px and Title already has nothing left in
 * German and Russian. So (the owner's choice, A) the open list is as wide as its longest option, never narrower than its field, and never wider than the room from the field's left
 * edge to the row's end; every option is one 40px line, and a name longer than that room ends in an ellipsis. Quantum's lists still wrap inside the field's width (11.18).
 */
const LONG = 'Phase One: Avengers Assemble'

async function open(page: Page, language: string, width: number, mediaType: string, theme = 'exzed') {
  await page.setViewportSize({ width, height: 900 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: 'exzed-1d', language }))
  const title = `Add row ${mediaType} ${language} ${width} ${test.info().project.name} ${Date.now()} ${Math.random().toString(36).slice(2, 6)}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType } })).json()
  const items = ['Alpha', 'Beta', 'Gamma'].map((name, n) => ({ title: name, timeToConsumeMinutes: 30, group: [LONG, 'Season 2', 'Specials'][n] }))
  await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator('.q-add-item-row').waitFor()
  await page.evaluate(() => document.fonts.ready)

  return list.id as string
}

/** Every option of the open list: its height, whether its words are cut, and the list's and the field's edges against the row's end. */
async function readList(page: Page, field: Locator) {
  const listbox = page.locator('.q-add-item-row .q-combo-list')
  await listbox.waitFor()

  return field.evaluate((input) => {
    const combo = input.closest('.q-combo')!
    const list = combo.querySelector('.q-combo-list')!
    const row = input.closest('.q-add-item-row')!.getBoundingClientRect()
    const f = input.getBoundingClientRect()
    const l = list.getBoundingClientRect()
    const options = [...list.querySelectorAll('li')].map((li) => {
      // The words' own extent, whatever box holds them: a range over the option's text, against the option's inside (its padding's inner edge).
      const range = document.createRange()
      range.selectNodeContents(li)
      const words = range.getBoundingClientRect()
      const inner = li.getBoundingClientRect().right - parseFloat(getComputedStyle(li).paddingRight)

      return { text: li.textContent, height: Math.round(li.getBoundingClientRect().height), cut: words.right > inner + 0.5 }
    })

    return { options, field: { left: Math.round(f.left), width: Math.round(f.width) }, list: { left: Math.round(l.left), width: Math.round(l.width), right: Math.round(l.right) }, room: Math.round(row.right - f.left), rowRight: Math.round(row.right) }
  })
}

function expectOneLine(read: Awaited<ReturnType<typeof readList>>, what: string, mayCut: string[] = []) {
  expect(read.list.left, `${what}: the list starts at the field's left edge`).toBe(read.field.left)
  expect(read.list.width, `${what}: never narrower than its field`).toBeGreaterThanOrEqual(read.field.width)
  expect(read.list.right, `${what}: never past the row's end`).toBeLessThanOrEqual(read.rowRight)
  for (const option of read.options) {
    expect(option.height, `${what}: "${option.text}" is one 40px line`).toBe(40)
    if (option.cut) {
      expect(mayCut, `${what}: "${option.text}" is cut, and it is not a name longer than the room`).toContain(option.text)
      expect(read.list.width, `${what}: a name is cut only when the list is as wide as the room`).toBe(read.room)
    }
  }
}

for (const width of [1080, 1620]) {
  for (const language of ['en', 'ru', 'de']) {
    test(`Mega, ${language}, a ${width}px window: the Medium list shows every medium whole on one 40px line`, async ({ page }) => {
      const id = await open(page, language, width, 'mega')
      try {
        const field = page.locator('.q-add-item-row .q-tagchoice')
        await field.click()
        expectOneLine(await readList(page, field), 'Medium')
      } finally {
        await page.request.delete(`/api/lists/${id}`)
      }
    })

    test(`Mega, ${language}, a ${width}px window: the Group list holds "No group" and short names whole, and a long name on one line`, async ({ page }) => {
      const id = await open(page, language, width, 'mega')
      try {
        const field = page.locator('.q-add-item-row .q-combo input')
        await field.click()
        const read = await readList(page, field)
        expectOneLine(read, 'Group', [LONG])
        // The room is at least 460px (en: Group 200, Medium 160, Add 84 and two 8px gaps), so a name of up to 26 characters is never cut.
        expect(read.options.filter((option) => option.cut).map((option) => option.text), 'only the long name may be cut').toEqual(read.room >= 44 + LONG.length * 16 ? [] : [LONG])
      } finally {
        await page.request.delete(`/api/lists/${id}`)
      }
    })
  }
}

for (const language of ['en', 'de']) {
  test(`Music, ${language}: the Type list, its Live flag too, shows every choice whole on one 40px line`, async ({ page }) => {
    const id = await open(page, language, 1080, 'music')
    try {
      const field = page.locator('.q-add-item-row .q-tagchoice')
      await field.click()
      expectOneLine(await readList(page, field), 'Type')
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

test('Quantum keeps its lists inside the field, a long group name wrapping (11.18)', async ({ page }) => {
  const id = await open(page, 'en', 1440, 'mega', 'quantum')
  try {
    const field = page.locator('.q-add-item-row .q-combo input')
    await field.click()
    const read = await readList(page, field)
    expect(read.list.width, 'field-wide').toBe(read.field.width)
    const long = read.options.find((option) => option.text === LONG)!
    expect(long.height, 'the long name wraps').toBeGreaterThan(read.options.find((option) => option.text === 'Season 2')!.height)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

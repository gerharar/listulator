import { expect, test, type Page } from '@playwright/test'

/**
 * The add row under eX-Zed (design's D74.3, the owner's question B at Checkpoint H, 2026-12-02): at a 1080px window Title had nothing left in Russian and German. Measured, never by a window
 * width, each step only when the one before is not enough:
 *  - one line as drawn, while Title keeps at least 240px;
 *  - else two lines, 16px apart: Title alone on line 1, the row's full width; Year, Minutes, Group, Type / Medium (or Platform) and Add on line 2, Add at its right end, 8px between them;
 *    Group and Type / Medium as wide as their longest option (Group at most 320px), their lists field-wide;
 *  - else (line 2 cannot hold them grown) the same two lines with Group and Type / Medium shrunk so line 2 stays one line.
 * The row is measured with Add at its widest label, so typing a new group name ("Add" becomes "Add Group") never moves it from one step to another. Quantum's row is one line as before.
 */
const LONG = 'Phase One: Avengers Assemble'

async function open(page: Page, language: string, width: number, mediaType: string, theme = 'exzed') {
  await page.setViewportSize({ width, height: 900 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: 'exzed-1d', language }))
  const title = `Wrap ${mediaType} ${language} ${width} ${test.info().project.name} ${Date.now()} ${Math.random().toString(36).slice(2, 6)}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType } })).json()
  const items = ['Alpha', 'Beta', 'Gamma'].map((name, n) => ({ title: name, timeToConsumeMinutes: 30, group: [LONG, 'Season 2', 'Specials'][n] }))
  await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator('.q-add-item-row').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(100)

  return list.id as string
}

/** The row's parts: the Title field, the others in order, Add last; their boxes, the row's, and the two fields that grow. */
const read = (page: Page) =>
  page.locator('.q-add-item-row').evaluate((row) => {
    const box = (el: Element) => {
      const b = el.getBoundingClientRect()
      return { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom), width: Math.round(b.width) }
    }
    const parts = [...row.children]
    const group = row.querySelector(':scope > .q-combo:not(:has(.q-tagchoice))')
    const medium = row.querySelector(':scope > .q-combo:has(.q-tagchoice)')

    return {
      fit: (row as HTMLElement).dataset.fit ?? null,
      row: box(row),
      title: box(parts[0]!),
      rest: parts.slice(1).map(box),
      add: box(row.querySelector(':scope > .q-btn')!),
      group: group ? box(group) : null,
      medium: medium ? box(medium) : null,
    }
  })

type Read = Awaited<ReturnType<typeof read>>

function expectRule(at: Read, what: string) {
  const oneLine = at.rest.every((part) => part.bottom === at.title.bottom)
  if (oneLine) {
    expect(at.title.width, `${what}: one line keeps Title at least 240px`).toBeGreaterThanOrEqual(240)
    return
  }
  expect(Math.abs(at.title.width - at.row.width), `${what}: Title alone, the row's full width`).toBeLessThanOrEqual(1)
  const top = at.rest[0]!.bottom
  for (const part of at.rest) expect(part.bottom, `${what}: line 2 is one line`).toBe(top)
  expect(Math.min(...at.rest.map((part) => part.top)) - at.title.bottom, `${what}: 16px between the lines`).toBe(16)
  expect(Math.abs(at.add.right - at.row.right), `${what}: Add at line 2's right end`).toBeLessThanOrEqual(1)
}

for (const mediaType of ['mega', 'game', 'movie']) {
  for (const language of ['en', 'ru', 'de']) {
    for (const width of [1080, 1440, 1620]) {
      test(`${mediaType}, ${language}, a ${width}px window: one line while Title keeps 240px, else Title alone and the rest on one line under it`, async ({ page }) => {
        const id = await open(page, language, width, mediaType)
        try {
          const at = await read(page)
          expectRule(at, `${mediaType} ${language} ${width}`)
          if (width === 1080 && language !== 'en') expect(at.rest.every((part) => part.bottom === at.title.bottom), 'Russian and German at 1080 wrap: Title had nothing left').toBe(false)
        } finally {
          await page.request.delete(`/api/lists/${id}`)
        }
      })
    }
  }
}

test('Mega, ru, a 1440px window: line 2 has room, so Group is at its 320px and Medium is its longest option, its list field-wide', async ({ page }) => {
  const id = await open(page, 'ru', 1440, 'mega')
  try {
    const at = await read(page)
    expect(at.fit).toBe('two')
    expect(at.group!.width, 'Group: at most 320px, the long name cut in the field').toBe(320)
    // "Документалка", 12 characters: 12 x 16 and the field's 44px.
    expect(at.medium!.width, 'Medium: its longest option').toBe(12 * 16 + 44)
    const control = page.locator('.q-add-item-row .q-tagchoice')
    await control.click()
    const list = page.locator('.q-add-item-row .q-combo-list')
    await list.waitFor()
    expect(Math.round((await list.boundingBox())!.width), 'its list is field-wide').toBe(at.medium!.width)
    for (const height of await list.locator('li').evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().height)))) expect(height, 'one 40px line an option').toBe(40)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

for (const language of ['en', 'ru', 'de']) {
  test(`Mega, ${language}, a 1080px window: on two lines Group and Medium give room back, never under 96px, and line 2 stays one line`, async ({ page }) => {
    const id = await open(page, language, 1080, 'mega')
    try {
      const at = await read(page)
      expect(at.fit).toBe('two')
      for (const [name, field, most] of [['Group', at.group!, 320], ['Medium', at.medium!, 1000]] as const) {
        expect(field.width, `${name}: at least 96px`).toBeGreaterThanOrEqual(96)
        expect(field.width, `${name}: at most its longest option`).toBeLessThanOrEqual(most)
      }
      expectRule(at, `mega ${language} 1080`)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

test('typing a new group name does not move the row to another step', async ({ page }) => {
  const id = await open(page, 'de', 1440, 'game')
  try {
    const before = await read(page)
    await page.locator('.q-add-item-row .q-combo input').fill('Eine ganz neue Gruppe')
    await page.keyboard.press('Escape')
    const after = await read(page)
    expect(after.fit, 'the same step').toBe(before.fit)
    expect(after.title.width, 'Title kept its width').toBe(before.title.width)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('Quantum keeps its one-line row', async ({ page }) => {
  const id = await open(page, 'de', 1440, 'mega', 'quantum')
  try {
    const at = await read(page)
    expect(at.fit, 'not measured').toBeNull()
    expect(at.rest.every((part) => part.bottom === at.title.bottom), 'one line').toBe(true)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

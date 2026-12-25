import { expect, test, type Page } from '@playwright/test'

/**
 * H-055 (2.1.0; the owner, 2026-12-25): in a list under 960px the Add button stays on the second line. Today, when line 2 is full, the button falls to a
 * third line: German games lists at rest, and games, animation and Mega lists in German and Russian once a new group is typed ("Gruppe hinzufügen",
 * "Добавить группу"). The rule: on line 2 the Group, Type / Medium and Platforms fields give way instead (`flex: 1 1 110px; min-width: 0; width: auto`),
 * never wider than they are today (200, 160 and 180px); Year, Minutes and the button keep their widths. Where line 2 has room nothing changes, and a
 * wider list keeps its one line. eX-Zed keeps its own measured steps (D74.3, `theme-exzed-add-row-wrap.spec.ts`) and is not touched.
 */
const MEDIA_TYPES = ['game', 'animation', 'mega', 'music', 'movie', 'book'] as const
const LANGUAGES = ['en', 'de', 'ru'] as const
const NARROW = { width: 800, height: 900 }
const WIDE = { width: 1440, height: 900 }

async function open(page: Page, language: string, mediaType: string, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport)
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'quantum', language }))
  const title = `Add row narrow ${mediaType} ${language} ${viewport.width} ${test.info().project.name} ${Date.now()} ${Math.random().toString(36).slice(2, 6)}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType } })).json()
  const items = ['Alpha', 'Beta', 'Gamma'].map((name, n) => ({ title: name, timeToConsumeMinutes: 30, group: ['Phase One: Avengers Assemble', 'Season 2', 'Specials'][n] }))
  await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator('.q-add-item-row').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(100)

  return list.id as string
}

/** The row's parts as boxes: the Title field, the others in order, Add last, and the fields the rule is about by name. */
const read = (page: Page) =>
  page.locator('.q-add-item-row').evaluate((row) => {
    const box = (el: Element | null) => {
      if (!el) return null
      const b = el.getBoundingClientRect()
      return { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom), width: Math.round(b.width) }
    }
    const parts = [...row.children]

    return {
      row: box(row)!,
      title: box(parts[0]!)!,
      rest: parts.slice(1).map((part) => box(part)!),
      add: box(row.querySelector(':scope > .q-btn'))!,
      year: box(row.querySelector(':scope > .q-add-item-year')),
      minutes: box(row.querySelector(':scope > .q-add-item-minutes')),
      group: box(row.querySelector(':scope > .q-combo:not(:has(.q-tagchoice))')),
      medium: box(row.querySelector(':scope > .q-combo:has(.q-tagchoice)')),
      platforms: box(row.querySelector(':scope > .q-add-plat-field')),
      label: (row.querySelector(':scope > .q-btn') as HTMLElement).innerText.trim(),
    }
  })

type Read = Awaited<ReturnType<typeof read>>

/** Today's widths, which the rule never passes. */
function expectNeverWider(at: Read, what: string) {
  if (at.group) expect(at.group.width, `${what}: Group at most 200px`).toBeLessThanOrEqual(201)
  if (at.medium) expect(at.medium.width, `${what}: Type / Medium at most 160px`).toBeLessThanOrEqual(161)
  if (at.platforms) expect(at.platforms.width, `${what}: Platforms at most 180px`).toBeLessThanOrEqual(181)
  if (at.year) expect(Math.abs(at.year.width - 72), `${what}: Year keeps its 72px`).toBeLessThanOrEqual(1)
  if (at.minutes) expect(Math.abs(at.minutes.width - 80), `${what}: Minutes keeps its 80px`).toBeLessThanOrEqual(1)
}

for (const mediaType of MEDIA_TYPES) {
  for (const language of LANGUAGES) {
    for (const typed of [false, true]) {
      test(`quantum, ${mediaType}, ${language}, an 800px window${typed ? ', a new group typed' : ''}: two lines, Add on the second, nothing past the row`, async ({ page }) => {
        const id = await open(page, language, mediaType, NARROW)
        try {
          if (typed) {
            await page.locator('.q-add-item-row .q-combo input').first().fill('Eine ganz neue Gruppe mit langem Namen')
            await page.keyboard.press('Escape')
          }
          const at = await read(page)
          const what = `${mediaType} ${language}${typed ? ' typed' : ''} (Add says "${at.label}")`

          // Line 1 is Title alone, the row's full width; every other part, Add included, is on line 2.
          expect(Math.abs(at.title.width - at.row.width), `${what}: Title alone on line 1`).toBeLessThanOrEqual(1)
          // (The row aligns its parts by their bottoms: a field has a label above it and Add has none, so tops differ on one line.)
          const line2 = new Set(at.rest.map((part) => part.bottom))
          expect(line2.size, `${what}: line 2 is one line (bottoms ${[...line2].join(', ')})`).toBe(1)
          expect(at.add.bottom, `${what}: Add is on line 2, not under it`).toBe([...line2][0])
          expect(Math.min(...at.rest.map((part) => part.top)), `${what}: line 2 is under Title`).toBeGreaterThanOrEqual(at.title.bottom)
          for (const part of at.rest) {
            expect(part.left, `${what}: nothing left of the row`).toBeGreaterThanOrEqual(at.row.left - 1)
            expect(part.right, `${what}: nothing right of the row`).toBeLessThanOrEqual(at.row.right + 1)
          }
          expectNeverWider(at, what)
        } finally {
          await page.request.delete(`/api/lists/${id}`)
        }
      })
    }
  }
}

for (const mediaType of MEDIA_TYPES) {
  test(`quantum, ${mediaType}, de, a 1440px window: one line, the fields at their widths as before`, async ({ page }) => {
    const id = await open(page, 'de', mediaType, WIDE)
    try {
      const at = await read(page)
      expect(new Set([at.title.bottom, ...at.rest.map((part) => part.bottom)]).size, `${mediaType}: Title and every other part on one line`).toBe(1)
      if (at.group) expect(Math.abs(at.group.width - 200), `${mediaType}: Group is 200px`).toBeLessThanOrEqual(1)
      if (at.medium) expect(Math.abs(at.medium.width - 160), `${mediaType}: Type / Medium is 160px`).toBeLessThanOrEqual(1)
      if (at.platforms) expect(Math.abs(at.platforms.width - 180), `${mediaType}: Platforms is 180px`).toBeLessThanOrEqual(1)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

import { expect, test, type Page } from '@playwright/test'

/**
 * X-049, H-050: an item row's and a Preview row's year shows whenever title and year fit together; where they do not, the year drops whole before the title is cut, and the title's hover says both. Titles of
 * rising length, so that whatever the face and the window, rows fall in all three bands: both fit; only the title fits; neither. Mocked API.
 */
const base = { description: null, externalRef: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const titleOf = (length: number) => `${'word '.repeat(60).slice(0, length - 1)}x`
const LENGTHS = Array.from({ length: 56 }, (_, n) => 12 + n * 4)
const ITEMS = LENGTHS.map((length, n) => ({
  id: `i${n}`,
  listId: 'L1',
  title: titleOf(length),
  orderIndex: n,
  timeToConsumeMinutes: 90,
  timeToConsumeIsEstimated: false,
  consumedAt: null,
  source: 'manual',
  // Every other one is a partial year ("199?").
  year: n % 2 ? 1990 : 2002,
  yearUnk: n % 2,
  group: null,
  tags: [],
  notes: null,
  isNew: false,
}))
const yearOf = (n: number) => (n % 2 ? '199?' : '2002')
const SUMMARY = { ...base, id: 'L1', title: 'A list with years', mediaType: 'movie', source: 'manual', status: null, stats: { totalItems: ITEMS.length, consumedItems: 0, newItems: 0, completionPercent: 0, timeRemainingMinutes: 5040, hasEstimates: false, hasRuntimePending: false } }

const WINDOW = { width: 1440, height: 900 }
const WIDER = { width: 1920, height: 900 }

async function home(page: Page, theme: 'quantum' | 'exzed', items: ReadonlyArray<object> = ITEMS, mediaType = 'movie') {
  await page.setViewportSize(WINDOW)
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  await page.route('**/api/lists', (route) => route.fulfill({ json: [{ ...SUMMARY, mediaType }] }))
  await page.route('**/api/lists/L1', (route) => route.fulfill({ json: { ...SUMMARY, mediaType, items, groups: [] } }))
  await page.addInitScript((entries) => {
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: 'exzed-1d', language: 'en' }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

/** What each drawn row shows, by its title. `room` is what the title and its year may share: the title's box and, on a list row, the free space after the row's icons. */
const rows = (page: Page, row: string) =>
  page.locator(row).evaluateAll((all) =>
    all.map((element) => {
      const box = element.querySelector<HTMLElement>('.tt')!
      const title = box.querySelector<HTMLElement>('.title')!
      const year = box.querySelector<HTMLElement>('.q-year')!
      const spacer = element.querySelector<HTMLElement>(':scope > .spacer')
      const free = spacer ? spacer.offsetWidth - parseFloat(getComputedStyle(spacer).minWidth) : 0
      const shown = getComputedStyle(year).clipPath === 'none' && year.getClientRects().length > 0
      const next = element.querySelector<HTMLElement>('.body > button')
      const end = (shown ? year : title).getBoundingClientRect().right

      return {
        title: title.textContent!,
        shown,
        cut: title.scrollWidth > title.clientWidth,
        need: title.scrollWidth + parseFloat(getComputedStyle(box).columnGap) + year.offsetWidth,
        fits: title.scrollWidth <= title.clientWidth,
        room: box.offsetWidth + free,
        /** From the end of what the title's box shows to the first of the row's icons. */
        gap: next ? Math.round(next.getBoundingClientRect().left - end) : null,
      }
    }),
  )

/** Waits for the rows to settle, then holds each to the rule. Returns the titles that show their year. */
async function expectRule(page: Page, row: string): Promise<string[]> {
  const wrong = async () =>
    (await rows(page, row)).flatMap((at) => {
      if (at.shown) return at.cut ? [`${at.title.length}: cut beside its year`] : []

      return at.need <= at.room - 1 ? [`${at.title.length}: the year is gone with room for it (${at.need} of ${at.room})`] : []
    })
  await expect.poll(wrong).toEqual([])
  const drawn = await rows(page, row)
  // All three bands, or the rule was not put to the test.
  expect(drawn.filter((at) => at.shown).length, 'some keep their year').toBeGreaterThan(0)
  expect(drawn.filter((at) => !at.shown && at.fits).length, 'some drop it beside a whole title').toBeGreaterThan(0)
  expect(drawn.filter((at) => !at.shown && !at.fits).length, 'some are cut without it').toBeGreaterThan(0)

  return drawn.filter((at) => at.shown).map((at) => at.title)
}

/** The title's hover: title and year where the year dropped, cut or not; nothing where both are on screen. */
async function expectHovers(page: Page, row: string) {
  const drawn = await rows(page, row)
  const whole = drawn.findIndex((at) => !at.shown && at.fits)
  const cut = drawn.findIndex((at) => !at.shown && !at.fits)
  const shown = drawn.findIndex((at) => at.shown)
  const tip = page.getByRole('tooltip')
  for (const at of [whole, whole + 1, cut]) {
    if (drawn[at]!.shown) continue
    await page.locator(`${row} .title`).nth(at).hover()
    await expect(tip).toHaveText(`${drawn[at]!.title} (${yearOf(LENGTHS.indexOf(drawn[at]!.title.length))})`)
    await page.mouse.move(0, 0)
    await expect(tip).toHaveCount(0)
  }
  await page.locator(`${row} .title`).nth(shown).hover()
  await page.waitForTimeout(900)
  await expect(tip).toHaveCount(0)
}

for (const theme of ['quantum', 'exzed'] as const) {
  test(`${theme}: an item row drops its year before its title is cut, and takes it back when widened`, async ({ page }) => {
    await home(page, theme)
    await page.locator('.q-home-row').first().click()
    await expect(page.locator('.q-item')).toHaveCount(ITEMS.length)

    const narrow = await expectRule(page, '.q-item')
    // The row's icons follow what is shown, one gap after it, whether the year is there or not.
    expect([...new Set((await rows(page, '.q-item')).map((at) => at.gap))]).toHaveLength(1)
    await expectHovers(page, '.q-item')

    await page.setViewportSize(WIDER)
    await expect.poll(async () => (await rows(page, '.q-item')).filter((at) => at.shown).length).toBeGreaterThan(narrow.length)
    await expectRule(page, '.q-item')
    await page.setViewportSize(WINDOW)
    await expect.poll(async () => (await rows(page, '.q-item')).filter((at) => at.shown).map((at) => at.title)).toEqual(narrow)
  })

  test(`${theme}: a Preview row drops its year before its title is cut`, async ({ page }) => {
    const items = ITEMS.map((item, n) => ({ title: item.title, externalRef: `year:${n}`, timeToConsumeMinutes: 30, year: item.year, yearUnk: item.yearUnk }))
    await page.route('**/api/media-types/music/search**', (route) => route.fulfill({ json: { sources: [{ externalRef: 'year-1', title: 'Year source', detail: 'Group · XX', itemCount: items.length }] } }))
    await page.route('**/api/media-types/music/expansion**', (route) =>
      route.fulfill({ json: route.request().url().includes('items=true') ? { itemCount: items.length, status: 'complete', items } : { itemCount: items.length } }),
    )
    await home(page, theme)
    await page.getByRole('button', { name: 'New List' }).click()
    await page.locator('.q-tile', { hasText: 'Music' }).click()
    await page.getByLabel('Search MusicBrainz or List Vault', { exact: true }).fill('year')
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await page.locator('.q-result').first().click()
    await page.getByRole('button', { name: 'Preview', exact: true }).first().click()
    await expect(page.locator('.q-preview-row')).toHaveCount(items.length)

    await expectRule(page, '.q-preview-row')
    await expectHovers(page, '.q-preview-row')
  })
}

test('exzed in German at 1184 x 600: a long title has about 16 characters once its year has dropped (BL-229)', async ({ page }) => {
  // BL-229's row: a group, so the jump rail is open beside it, a kind tag and "1h 30min" (X-054: it was "1 Std. 30 Min.").
  const films = ITEMS.slice(-3).map((item, n) => ({ ...item, group: `Part ${n}`, tags: ['Movie'] }))
  await home(page, 'exzed', films)
  await page.addInitScript(() => localStorage.setItem('language', 'de'))
  await page.setViewportSize({ width: 1184, height: 600 })
  await page.reload()
  await page.locator('.q-home-row').first().click()
  const title = page.locator('.q-item .title').last()
  await expect(page.locator('.q-rail')).toBeVisible()
  await expect(page.locator('.q-item .q-mins').last()).toHaveText('1h 30min')
  await expect.poll(() => title.evaluate((element) => Math.floor(element.clientWidth / 16))).toBeGreaterThanOrEqual(15)
})

for (const theme of ['quantum', 'exzed'] as const) {
  // The row stays when its item is edited: a year cleared from a title whose year had dropped must not leave the hover saying "Title ()".
  test(`${theme}: clearing the year of an item whose year had dropped leaves its title's hover as the title`, async ({ page }) => {
    const long = 'word '.repeat(45).trim()
    const list = await (await page.request.post('/api/lists', { data: { title: `e2e item-row-years ${theme} ${Math.random().toString(36).slice(2)}`, mediaType: 'movie' } })).json()
    await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: [{ title: long, timeToConsumeMinutes: 90, year: 2002 }] } })

    try {
      await page.setViewportSize(WINDOW)
      await page.addInitScript((entries) => {
        for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
      }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: 'exzed-1d', language: 'en', 'updates:auto': 'false' }))
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: list.title }).click()
      const year = page.locator('.q-item .q-year')
      await expect(year).toHaveCount(1)
      await expect.poll(() => year.evaluate((element) => getComputedStyle(element).clipPath)).not.toBe('none')

      await page.getByRole('button', { name: `Edit ${long}` }).click()
      await page.locator('.q-pop').getByLabel('Year', { exact: true }).fill('')
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(page.locator('.q-item .q-year')).toHaveCount(0)

      await page.locator('.q-item .title').hover()
      await expect(page.getByRole('tooltip')).toHaveText(long)
    } finally {
      await page.request.delete(`/api/lists/${list.id}`)
    }
  })
}

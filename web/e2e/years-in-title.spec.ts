import { expect, test, type Page } from '@playwright/test'

/**
 * Years are part of the title (the owner, H-050 amended; X-045): a group head's years and an item's year are laid out in the title's box, after the name, and never over the pencil, the bar or any other part, at any
 * width. The name gives way first, with its "…". Each title box is squeezed here, past what a supported window does, so the layout is held on its own and not by what a narrow list takes away first. Mocked API.
 */
const base = { description: null, externalRef: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const ITEMS = ['First', 'Second'].map((title, n) => ({
  id: `i${n}`,
  listId: 'L1',
  title: `${title} of the two films`,
  orderIndex: n,
  timeToConsumeMinutes: 90,
  timeToConsumeIsEstimated: false,
  consumedAt: null,
  source: 'manual',
  year: 2002 + n,
  yearUnk: 0,
  group: 'Part one',
  tags: [],
  notes: 'a note, so the row has its information button too',
  isNew: false,
}))
const SUMMARY = { ...base, id: 'L1', title: 'A list with years', mediaType: 'movie', source: 'manual', status: null, stats: { totalItems: 2, consumedItems: 0, newItems: 0, completionPercent: 0, timeRemainingMinutes: 180, hasEstimates: false, hasRuntimePending: false } }

const WINDOW = { width: 1440, height: 900 }

async function home(page: Page, theme: 'quantum' | 'exzed') {
  await page.setViewportSize(WINDOW)
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  await page.route('**/api/lists', (route) => route.fulfill({ json: [SUMMARY] }))
  await page.route('**/api/lists/L1', (route) => route.fulfill({ json: { ...SUMMARY, items: ITEMS, groups: [] } }))
  await page.addInitScript((entries) => {
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: 'exzed-1d' }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

/** Gives every title box `extra` pixels beside its year, or `flat` pixels in all. */
const squeeze = (page: Page, boxes: string, room: { extra: number } | { flat: number }) =>
  page.locator(boxes).evaluateAll((all, size) => {
    for (const box of all) {
      const year = box.querySelector('.q-year')
      if (year) (box as HTMLElement).style.maxWidth = `${'flat' in size ? size.flat : Math.ceil(year.getBoundingClientRect().width) + size.extra}px`
    }
  }, room)

/** Per title box with a year: how far the year's visible part (what is left after clipping) reaches past the box and onto the part that follows it. */
const years = (page: Page, boxes: string) =>
  page.locator(boxes).evaluateAll((all) =>
    all.flatMap((box) => {
      const year = box.querySelector('.q-year')
      if (!year) return []
      const name = box.firstElementChild as HTMLElement
      const drawn = year.getBoundingClientRect()
      let right = drawn.right
      for (let node = year.parentElement; node; node = node.parentElement) {
        if (getComputedStyle(node).overflowX !== 'visible') right = Math.min(right, node.getBoundingClientRect().right)
      }
      const next = box.nextElementSibling?.getBoundingClientRect()

      return [
        {
          title: name.textContent ?? '',
          pastBox: Math.max(0, Math.round(right - box.getBoundingClientRect().right)),
          onNext: next ? Math.max(0, Math.round(right - next.left)) : 0,
          yearWhole: right >= drawn.right - 0.5,
          nameCut: name.scrollWidth > name.clientWidth,
          nameEndsWithEllipsis: getComputedStyle(name).textOverflow === 'ellipsis',
          nameBeforeYear: name.getBoundingClientRect().right <= drawn.left + 0.5,
        },
      ]
    }),
  )

async function expectYearsInTitle(page: Page, boxes: string, count: number) {
  await squeeze(page, boxes, { extra: 60 })
  const cut = await years(page, boxes)
  expect(cut).toHaveLength(count)
  for (const row of cut) expect(row, row.title).toMatchObject({ pastBox: 0, onNext: 0, yearWhole: true, nameCut: true, nameEndsWithEllipsis: true, nameBeforeYear: true })

  // Narrower than the year itself: nothing gets out of the box.
  await squeeze(page, boxes, { flat: 30 })
  const clipped = await years(page, boxes)
  expect(clipped).toHaveLength(count)
  for (const row of clipped) expect(row, row.title).toMatchObject({ pastBox: 0, onNext: 0 })
}

for (const theme of ['quantum', 'exzed'] as const) {
  test(`${theme}: a group head’s years and an item’s year stay inside the title, at any width`, async ({ page }) => {
    await home(page, theme)
    await page.locator('.q-home-row').first().click()
    await expect(page.locator('.q-group .q-year')).toHaveCount(1)

    await expectYearsInTitle(page, '.q-group .name', 1)
    await expectYearsInTitle(page, '.q-item .tt', 2)
  })

  test(`${theme}: a Preview row’s year stays inside its title, at any width`, async ({ page }) => {
    const items = ITEMS.map((item, n) => ({ title: item.title, externalRef: `year:${n}`, timeToConsumeMinutes: 30, year: item.year }))
    await page.route('**/api/media-types/music/search**', (route) => route.fulfill({ json: { sources: [{ externalRef: 'year-1', title: 'Year source', detail: 'Group · XX', itemCount: 2 }] } }))
    await page.route('**/api/media-types/music/expansion**', (route) =>
      route.fulfill({ json: route.request().url().includes('items=true') ? { itemCount: 2, status: 'complete', items } : { itemCount: 2 } }),
    )
    await home(page, theme)
    await page.getByRole('button', { name: 'New List' }).click()
    await page.locator('.q-tile', { hasText: 'Music' }).click()
    await page.getByLabel('Search MusicBrainz or List Vault', { exact: true }).fill('year')
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await page.locator('.q-result').first().click()
    await page.getByRole('button', { name: 'Preview', exact: true }).first().click()
    await expect(page.locator('.q-preview-row .q-year')).toHaveCount(2)

    await expectYearsInTitle(page, '.q-preview-row .tt', 2)
  })
}

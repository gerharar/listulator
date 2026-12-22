import { expect, test, type Page } from '@playwright/test'
import { HINTED_COLUMN_SLACK, hintedByRunner } from './runnerHinting.js'

/**
 * The owner, 2026-12-02 (eX-Zed, a screenshot of a Dungeon Siege list): on each group head the dot after `0/2` hung far from `72h left`. The time sits right-aligned in a slot
 * every head shares (BL-160), and the slot was sized for every minute a group passes through on the way down, `71h 59m left`, which two items of 54h and 18h can never
 * show. It is now sized by the sums of the items still unticked, and by the finished label as the theme draws it, so the dot is at most the finished label's extra width
 * from the time. Bars of one size still start in one column, every sentence ends at one edge, and the finished label still fits its slot. A head short of room shortens its own bar (H-050, X-041), so bars of
 * different sizes do not start together. Mocked API, so no list is written.
 */
const base = { description: null, externalRef: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }
const SHAPE: { group: string; minutes: number[]; done?: boolean }[] = [
  { group: 'Dungeon Siege', minutes: [54 * 60, 18 * 60] },
  { group: 'Dungeon Siege III', minutes: [8 * 60, 6 * 60] },
  { group: 'Finished', minutes: [30, 30], done: true },
]
const ITEMS = SHAPE.flatMap(({ group, minutes, done }, g) =>
  minutes.map((timeToConsumeMinutes, n) => ({
    id: `i${g}-${n}`,
    listId: 'L1',
    title: `${group} ${n + 1}`,
    orderIndex: g * 10 + n,
    timeToConsumeMinutes,
    timeToConsumeIsEstimated: false,
    consumedAt: done ? '2026-01-02T00:00:00Z' : null,
    source: 'manual',
    year: 2002 + g,
    yearUnk: 0,
    group,
    tags: null,
    notes: null,
    isNew: false,
  })),
)
const SUMMARY = { ...base, id: 'L1', title: 'Dungeon Siege', mediaType: 'game', source: 'manual', status: null, stats: { totalItems: 6, consumedItems: 2, newItems: 0, completionPercent: 33, timeRemainingMinutes: 86 * 60, lastConsumedAt: null } }

async function open(page: Page, theme: string, language: string) {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  await page.route('**/api/lists', (route) => route.fulfill({ json: [SUMMARY] }))
  await page.route('**/api/lists/L1', (route) => route.fulfill({ json: { ...SUMMARY, items: ITEMS, groups: [] } }))
  await page.addInitScript((entries) => {
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: 'exzed-1d', language }))
  await page.goto('/')
  await page.locator('.q-home-row').first().click()
  await expect(page.locator('.q-group')).toHaveCount(3)
  await page.evaluate(() => document.fonts.ready)
}

/** Per head: where the bar starts, the gap from the dot before the time to the time's text, the time slot's and its text's widths, and a character's width. */
const heads = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.q-group')].map((head) => {
      const dots = head.querySelectorAll('.q-progress .q-sep')
      const slot = head.querySelector('.q-slot.time')!
      const text = slot.querySelector('.q-left')!
      const probe = document.createElement('span')
      probe.textContent = '0'.repeat(10)
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre'
      slot.appendChild(probe)
      const ch = probe.getBoundingClientRect().width / 10
      probe.remove()

      return {
        bar: head.querySelector('.q-meter')!.getBoundingClientRect().left,
        barWidth: Math.round(head.querySelector('.q-meter')!.getBoundingClientRect().width),
        barEnd: head.querySelector('.q-meter')!.getBoundingClientRect().right,
        gap: text.getBoundingClientRect().left - dots[1]!.getBoundingClientRect().right,
        slot: slot.getBoundingClientRect().width,
        text: text.getBoundingClientRect().width,
        ch,
        done: text.classList.contains('all-done'),
      }
    }),
  )

/** Every bar ends in one column, so the percentages, counts and times after it do; bars of one width also start in one. The runner's Chromium hints the finished label to whole pixels: its column may move by under a character (BL-226). */
function expectOneColumn(all: Array<{ bar: number; barWidth: number; barEnd: number }>) {
  const slack = hintedByRunner() ? HINTED_COLUMN_SLACK : 0.5
  const spread = (values: number[]) => Math.max(...values) - Math.min(...values)
  expect(spread(all.map((head) => head.barEnd)), `bars end at ${all.map((head) => head.barEnd).join(', ')}`).toBeLessThan(slack)
  for (const width of new Set(all.map((head) => head.barWidth))) {
    const starts = all.filter((head) => head.barWidth === width).map((head) => head.bar)
    expect(spread(starts), `${width}px bars start at ${starts.join(', ')}`).toBeLessThan(slack)
  }
}

for (const theme of ['exzed', 'quantum'] as const) {
  test(`${theme}: the time sits close to its dot, as close as the finished label allows, and the bars stay in one column`, async ({ page }) => {
    await open(page, theme, 'en')
    const [first, second, finished] = await heads(page)

    // The finished label is the widest thing a head can show: its slot is that wide, and a time is no further from its dot than the label is wider than it.
    expect(finished!.done).toBe(true)
    expect(finished!.text).toBeLessThanOrEqual(finished!.slot + 0.5)
    for (const head of [first!, second!]) {
      const room = Math.max(0, finished!.text - head.text)
      // The sentence's own 8px gap, the finished label's extra width, and up to one character of rounding (Quantum counts the label in whole characters).
      expect(head.gap, `gap ${head.gap}px, text ${head.text}px, slot ${head.slot}px, finished ${finished!.text}px`).toBeLessThanOrEqual(8 + room + head.ch + 0.5)
    }
    expectOneColumn([first!, second!, finished!])
  })
}

for (const language of ['ru', 'de'] as const) {
  test(`exzed, ${language}: the finished label, icon and words, fits the slot it is counted in`, async ({ page }) => {
    await open(page, 'exzed', language)
    const all = await heads(page)
    const finished = all.find((head) => head.done)!

    expect(finished.text, `label ${finished.text}px in a ${finished.slot}px slot`).toBeLessThanOrEqual(finished.slot + 0.5)
    expectOneColumn(all)
  })
}

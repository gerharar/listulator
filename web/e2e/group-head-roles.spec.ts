import { expect, test, type Page } from '@playwright/test'

/**
 * A group head's time left and its all-done mark take their roles (59.7, design's answer: Quantum's X-029 and eX-Zed's): the time is `t-meta`, the finished mark `t-caps`, with no
 * size of their own. Quantum draws them at 12px and 11px as before, weight 500; eX-Zed at its one size, 16px, in all six skins, on the head's one-line box, so the head is 32px and
 * nothing moves. Mocked API, so no list is written.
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

async function open(page: Page, theme: string, exzedSkin: string) {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
  await page.route('**/api/lists', (route) => route.fulfill({ json: [SUMMARY] }))
  await page.route('**/api/lists/L1', (route) => route.fulfill({ json: { ...SUMMARY, items: ITEMS, groups: [] } }))
  await page.addInitScript((entries) => {
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin, language: 'en' }))
  await page.goto('/')
  await page.locator('.q-home-row').first().click()
  await expect(page.locator('.q-group')).toHaveCount(3)
  await page.evaluate(() => document.fonts.ready)
}


const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

const read = (page: Page) =>
  page.evaluate(() => {
    const type = (el: Element) => {
      const cs = getComputedStyle(el)

      return { size: cs.fontSize, weight: cs.fontWeight, line: cs.lineHeight, head: Math.round(el.closest('.q-group')!.getBoundingClientRect().height * 100) / 100 }
    }
    const heads = [...document.querySelectorAll('.q-group')]

    return {
      time: type(heads[0]!.querySelector('.q-slot.time .q-left')!),
      done: type(heads.find((head) => head.querySelector('.q-left.all-done'))!.querySelector('.q-left.all-done')!),
    }
  })

test('quantum: a group head’s time is 12px at weight 500 and its all-done mark 11px, as they were', async ({ page }) => {
  await open(page, 'quantum', 'exzed-1d')
  const { time, done } = await read(page)
  expect([time.size, time.weight, time.line]).toEqual(['12px', '500', '12px'])
  expect([done.size, done.weight, done.line]).toEqual(['11px', '500', '11px'])
})

for (const skin of SKINS)
  test(`exzed ${skin}: a group head’s time and its all-done mark are 16px on 16px lines, and the head is 32px`, async ({ page }) => {
    await open(page, 'exzed', skin)
    const { time, done } = await read(page)
    expect([time.size, time.line, done.size, done.line]).toEqual(['16px', '16px', '16px', '16px'])
    expect([time.head, done.head]).toEqual([32, 32])
  })

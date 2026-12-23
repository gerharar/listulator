import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * The filter bar (task 10.24) in a real browser against the dev server: a text
 * field, and the facets the category's convention derives from the items' tags
 * (Games: Platform). Real writes, removed in a `finally`.
 */
async function makeList(request: APIRequestContext, title: string, mediaType: string, items: object[]) {
  const list = await (await request.post('/api/lists', { data: { title, mediaType } })).json()
  await request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })

  return list.id as string
}

const GAMES = [
  { title: 'Prologue', timeToConsumeMinutes: 60 },
  { title: 'Assassin’s Creed', timeToConsumeMinutes: 900, group: 'Main', tags: ['PS3', 'X360', 'PC'] },
  { title: 'Assassin’s Creed II', timeToConsumeMinutes: 1200, group: 'Main', tags: ['PS3', 'X360', 'PC'] },
  { title: 'Revelations', timeToConsumeMinutes: 900, group: 'Main', tags: ['PS3', 'X360'] },
  { title: 'Altaïr’s Chronicles', timeToConsumeMinutes: 360, group: 'Handhelds', tags: ['NDS'] },
  { title: 'Bloodlines', timeToConsumeMinutes: 360, group: 'Handhelds', tags: ['PSP'] },
]

async function openList(page: Page, title: string) {
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await expect(page.locator('.q-item', { hasText: 'Prologue' })).toBeVisible()
}

const facetBar = (page: Page) => page.locator('.q-filterbar')
// The bar's own facets (every one is a dropdown, H-023).
const facets = (page: Page) => facetBar(page).locator(':scope > .q-facet')
const rows = (page: Page) => page.locator('.q-item .title')

// The fixture keeps old tags (PC, NDS): they read as today's codes, WIN and DS (10.24c).
// Platform is always a dropdown (owner, 2026-10-05): its chips are in the popover.
test('Games get a Platform facet; it filters additively and keeps the order', async ({ page }) => {
  const title = `e2e list-filter games ${Date.now()}`
  const id = await makeList(page.request, title, 'game', GAMES)

  try {
    await openList(page, title)
    await expect(facets(page).locator('.q-facet-seg')).toHaveCount(0)
    await expect(facetBar(page).getByText('6 items')).toBeVisible()
    await page.screenshot({ path: 'test-results/filter-bar-games.png' })

    await facetBar(page).getByRole('button', { name: 'Platform: All' }).click()
    const pop = page.getByRole('dialog')
    await expect(pop.locator('.q-facet button')).toHaveText(['All', 'DS', 'PS3', 'PSP', 'WIN', 'X360', q.list.filter.optionLabels['Untagged']!])

    await pop.getByRole('button', { name: 'DS', exact: true }).click()
    await expect(rows(page)).toHaveText(['Altaïr’s Chronicles'])
    await expect(facetBar(page).getByText('1 of 6 shown')).toBeVisible()

    await pop.getByRole('button', { name: 'WIN' }).click()
    await expect(rows(page)).toHaveText(['Assassin’s Creed', 'Assassin’s Creed II', 'Altaïr’s Chronicles'])

    await pop.getByRole('button', { name: 'All', exact: true }).click()
    await expect(rows(page)).toHaveCount(6)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('Hide Completed hides done items, keeps one ticked meanwhile, moves nothing on the bar, and is remembered (18.1, 18.2)', async ({ page }) => {
  const title = `e2e list-filter hide done ${Date.now()}`
  const id = await makeList(page.request, title, 'game', GAMES)

  try {
    await openList(page, title)
    await page.locator('.q-item', { hasText: 'Bloodlines' }).locator('.title').click()
    await expect(page.locator('.q-item', { hasText: 'Bloodlines' })).toHaveClass(/is-done/)

    const hide = facetBar(page).getByRole('button', { name: q.list.filter.hideDone })
    const places = async () =>
      Promise.all(['.q-hide-done', '.q-fold', '.q-facet-summary'].map(async (part) => (await facetBar(page).locator(`:scope ${part}`).first().boundingBox())!.x))
    const before = await places()

    await hide.click()
    await expect(hide).toHaveAttribute('aria-pressed', 'true')
    await expect(facetBar(page).getByText('5 of 6 shown')).toBeVisible()
    await expect(rows(page)).not.toContainText(['Bloodlines'])
    // The note changed from "6 items" to "5 of 6 shown" without shifting a button (owner, 2026-10-05),
    // and still sits level with them.
    expect(await places()).toEqual(before)
    // Collapse becoming Expand moves nothing either: fold-all keeps its longer word's width.
    await facetBar(page).getByRole('button', { name: q.list.filter.collapseAll }).click()
    await expect(facetBar(page).getByRole('button', { name: q.list.filter.expandAll })).toBeVisible()
    expect(await places()).toEqual(before)
    await facetBar(page).getByRole('button', { name: q.list.filter.expandAll }).click()
    const middle = async (part: string) => {
      const box = (await facetBar(page).locator(`:scope > ${part}, :scope > .q-filter-right > ${part}`).boundingBox())!
      return box.y + box.height / 2
    }
    expect(Math.abs((await middle('.q-filter-note')) - (await middle('.q-hide-done')))).toBeLessThan(2)
    await page.screenshot({ path: 'test-results/filter-bar-hide-done.png' })

    // Ticked while it is on: the row stays until the toggle is switched again.
    await page.locator('.q-item', { hasText: 'Revelations' }).locator('.title').click()
    await expect(page.locator('.q-item', { hasText: 'Revelations' })).toHaveClass(/is-done/)
    await hide.click()
    await hide.click()
    await expect(rows(page)).toHaveText(['Prologue', 'Assassin’s Creed', 'Assassin’s Creed II', 'Altaïr’s Chronicles'])

    // Remembered for the list (18.2): a reload opens it with the done items still hidden.
    await openList(page, title)
    await expect(hide).toHaveAttribute('aria-pressed', 'true')
    await expect(rows(page)).toHaveText(['Prologue', 'Assassin’s Creed', 'Assassin’s Creed II', 'Altaïr’s Chronicles'])
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('the text filter narrows a group’s rows and leaves its progress unchanged, with no count in front', async ({ page }) => {
  const title = `e2e list-filter text ${Date.now()}`
  const id = await makeList(page.request, title, 'game', GAMES)

  try {
    await openList(page, title)
    await page.getByPlaceholder('Filter items…').fill('assassin')

    await expect(rows(page)).toHaveText(['Assassin’s Creed', 'Assassin’s Creed II'])
    // The group keeps its whole progress and says nothing about how many rows the filter leaves (H-010; the "n shown" was dropped, owner 2026-10-31).
    await expect(page.locator('.q-group', { hasText: 'Main' })).toContainText(/0\/3/)
    await expect(page.locator('.q-group', { hasText: 'Main' })).not.toContainText(/\d+ shown/)
    await expect(page.locator('.q-group', { hasText: 'Handhelds' })).toHaveCount(0)
    await page.screenshot({ path: 'test-results/filter-bar-text.png' })

    await page.getByPlaceholder('Filter items…').fill('zzz')
    await expect(page.getByText(q.list.filter.nothing('zzz'))).toBeVisible()
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('the text filter also finds a row by its group’s name, and opens a folded group (owner, 2026-10-29)', async ({ page }) => {
  const title = `e2e list-filter group name ${Date.now()}`
  // The season 1 titles never say "Iron Fist": only their group does. The Defenders group is named otherwise and has one title that does.
  const id = await makeList(page.request, title, 'movie', [
    { title: 'Prologue', timeToConsumeMinutes: 60 },
    { title: 'S01E01 Snow Gives Way', timeToConsumeMinutes: 56, group: 'Iron Fist: Season 1' },
    { title: 'S01E02 Shadow Hawk Takes Flight', timeToConsumeMinutes: 60, group: 'Iron Fist: Season 1' },
    { title: 'S01E03 Rolling Thunder Cannon Punch', timeToConsumeMinutes: 59, group: 'Iron Fist: Season 1' },
    { title: 'S01E01 The H Word', timeToConsumeMinutes: 51, group: 'The Defenders' },
    { title: 'S01E02 Iron Fist cameo', timeToConsumeMinutes: 44, group: 'The Defenders' },
  ])

  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await expect(page.locator('.q-item', { hasText: 'Prologue' })).toBeVisible()
    // Fold every group: the matching one has to open by itself.
    await facetBar(page).getByRole('button', { name: q.list.filter.collapseAll }).click()
    await expect(page.getByText('S01E01 Snow Gives Way')).toHaveCount(0)

    await page.getByPlaceholder('Filter items…').fill('iron fist')

    await expect(rows(page)).toHaveText(['S01E01 Snow Gives Way', 'S01E02 Shadow Hawk Takes Flight', 'S01E03 Rolling Thunder Cannon Punch', 'S01E02 Iron Fist cameo'])
    // No group head says "shown": the named group shows all its rows, the other keeps its whole progress.
    await expect(page.locator('.q-group', { hasText: 'Iron Fist: Season 1' })).not.toContainText(/\d+ shown/)
    await expect(page.locator('.q-group', { hasText: 'The Defenders' })).not.toContainText(/\d+ shown/)
    await expect(page.locator('.q-group', { hasText: 'The Defenders' })).toContainText(/0\/2/)

    // A longer phrase narrows to the one group; a word no group or title has finds nothing.
    await page.getByPlaceholder('Filter items…').fill('Season 1')
    await expect(rows(page)).toHaveText(['S01E01 Snow Gives Way', 'S01E02 Shadow Hawk Takes Flight', 'S01E03 Rolling Thunder Cannon Punch'])
    await page.getByPlaceholder('Filter items…').fill('zzz')
    await expect(page.getByText(q.list.filter.nothing('zzz'))).toBeVisible()

    // Clearing the text brings the whole list back, the groups as they were folded: only the loose row is in view.
    await page.getByPlaceholder('Filter items…').fill('')
    await expect(rows(page)).toHaveText(['Prologue'])
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

/**
 * BL-156 (owner, 2026-10-31): typed text opens every group with a match, and the reader can still fold and open them by their heads (click, Enter), and with
 * Collapse / Expand, which act on the groups the text shows. None of it is saved: clearing the text, or a reload, shows the saved layout.
 */
const head = (page: Page, name: string) => page.locator('.q-group', { hasText: name })

test('while text is typed a group head folds and opens its group, by click and by Enter, and Collapse / Expand act on the groups shown (BL-156)', async ({ page }) => {
  const title = `e2e list-filter folds ${Date.now()}`
  const id = await makeList(page.request, title, 'game', GAMES)

  try {
    await openList(page, title)
    await page.getByPlaceholder('Filter items…').fill('l')
    // 'l' shows Prologue, Revelations (Main) and Chronicles and Bloodlines (Handhelds).
    await expect(rows(page)).toHaveText(['Prologue', 'Revelations', 'Altaïr’s Chronicles', 'Bloodlines'])

    // A click on Main's head shuts it, and Handhelds' head and rows stay.
    await head(page, 'Main').click()
    await expect(rows(page)).toHaveText(['Prologue', 'Altaïr’s Chronicles', 'Bloodlines'])
    await expect(head(page, 'Main')).toHaveAttribute('aria-expanded', 'false')
    await expect(head(page, 'Handhelds')).toHaveAttribute('aria-expanded', 'true')
    await head(page, 'Main').click()
    await expect(rows(page)).toHaveText(['Prologue', 'Revelations', 'Altaïr’s Chronicles', 'Bloodlines'])

    // Enter on a focused head does the same.
    await head(page, 'Handhelds').focus()
    await page.keyboard.press('Enter')
    await expect(rows(page)).toHaveText(['Prologue', 'Revelations'])
    await page.keyboard.press('Enter')
    await expect(rows(page)).toHaveText(['Prologue', 'Revelations', 'Altaïr’s Chronicles', 'Bloodlines'])

    // Collapse shuts every group the text shows, Expand opens them; the heads stay.
    await facetBar(page).getByRole('button', { name: q.list.filter.collapseAll }).click()
    await expect(rows(page)).toHaveText(['Prologue'])
    await expect(page.locator('.q-group')).toHaveCount(2)
    await facetBar(page).getByRole('button', { name: q.list.filter.expandAll }).click()
    await expect(rows(page)).toHaveText(['Prologue', 'Revelations', 'Altaïr’s Chronicles', 'Bloodlines'])

    // The reader's fold lasts through editing the text, and goes when it is cleared.
    await head(page, 'Main').click()
    // 'lo' shows Prologue and Bloodlines: Main is out of the result, and its fold is still there when it comes back.
    await page.getByPlaceholder('Filter items…').fill('lo')
    await expect(rows(page)).toHaveText(['Prologue', 'Bloodlines'])
    await page.getByPlaceholder('Filter items…').fill('l')
    await expect(rows(page)).toHaveText(['Prologue', 'Altaïr’s Chronicles', 'Bloodlines'])
    await page.getByPlaceholder('Filter items…').fill('')
    await expect(rows(page)).toHaveText(['Prologue', 'Assassin’s Creed', 'Assassin’s Creed II', 'Revelations', 'Altaïr’s Chronicles', 'Bloodlines'])
    // Typing again starts from the rule: a group with a match is open.
    await page.getByPlaceholder('Filter items…').fill('l')
    await expect(rows(page)).toHaveText(['Prologue', 'Revelations', 'Altaïr’s Chronicles', 'Bloodlines'])

    // Nothing was saved: after a reload every group is open, as the list was.
    await openList(page, title)
    await expect(rows(page)).toHaveCount(6)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('what the reader folds while text is typed leaves the saved folds alone: clearing the text, or a reload, shows the saved layout (BL-156)', async ({ page }) => {
  const title = `e2e list-filter saved folds ${Date.now()}`
  const id = await makeList(page.request, title, 'game', GAMES)

  try {
    await openList(page, title)
    // Saved: Main folded (no text typed).
    await head(page, 'Main').click()
    await expect(rows(page)).toHaveText(['Prologue', 'Altaïr’s Chronicles', 'Bloodlines'])

    // Text opens Main by itself; the reader folds Handhelds and uses Collapse then Expand meanwhile.
    await page.getByPlaceholder('Filter items…').fill('l')
    await expect(rows(page)).toHaveText(['Prologue', 'Revelations', 'Altaïr’s Chronicles', 'Bloodlines'])
    await head(page, 'Handhelds').click()
    await facetBar(page).getByRole('button', { name: q.list.filter.collapseAll }).click()
    await facetBar(page).getByRole('button', { name: q.list.filter.expandAll }).click()
    await head(page, 'Handhelds').click()
    await expect(rows(page)).toHaveText(['Prologue', 'Revelations'])

    // Cleared: Main is folded again, as saved; Handhelds is open, as saved.
    await page.getByPlaceholder('Filter items…').fill('')
    await expect(rows(page)).toHaveText(['Prologue', 'Altaïr’s Chronicles', 'Bloodlines'])

    // And a reload agrees: the saved layout is what the earlier click on Main made, nothing else.
    await openList(page, title)
    await expect(rows(page)).toHaveText(['Prologue', 'Altaïr’s Chronicles', 'Bloodlines'])
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('a category with no convention gets the text field and no facets', async ({ page }) => {
  const title = `e2e list-filter tv ${Date.now()}`
  const id = await makeList(page.request, title, 'tv', GAMES)

  try {
    await openList(page, title)
    await expect(facetBar(page).getByPlaceholder('Filter items…')).toBeVisible()
    await expect(facets(page)).toHaveCount(0)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('the platform chip opens a popover at least 240px wide with each full name on one line, never toggles the row, and Esc closes it', async ({ page }) => {
  const title = `e2e list-filter chip ${Date.now()}`
  const id = await makeList(page.request, title, 'game', GAMES)

  try {
    await openList(page, title)
    const row = page.locator('.q-item', { hasText: 'Assassin’s Creed II' })
    await expect(row.locator('.q-plat')).toHaveText('MULTI')

    await row.locator('.q-plat').click()
    const card = page.locator('.q-platcard')
    await expect(card).toContainText('Platforms · 3')
    await expect(card).toContainText('Xbox 360')
    expect((await page.locator('.q-pop.wfit').boundingBox())!.width).toBeGreaterThanOrEqual(239)
    // Content-wide (owner, 2026-09-27): no platform name wraps.
    for (const name of await card.locator('.name').all()) {
      const box = (await name.boundingBox())!
      const line = parseFloat(await name.evaluate((el) => getComputedStyle(el).lineHeight))
      expect(box.height).toBeLessThan(line * 1.5)
    }
    await page.screenshot({ path: 'test-results/platform-popover.png' })
    // The tail's fill sits exactly inside its outline, wherever the tail points: both are paths of one
    // drawing (popoverTail.ts), not two boxes that can land a device pixel apart.
    const tail = page.locator('.q-pop-tail')
    await expect(tail.locator('svg path')).toHaveCount(2)
    await expect(tail.locator('.q-pop-tail-rim')).toHaveCount(1)
    await expect(tail.locator('.q-pop-tail-fill')).toHaveCount(1)
    await expect(row).not.toHaveClass(/is-done/)

    await page.keyboard.press('Escape')
    await expect(card).toHaveCount(0)
    // Esc closed the popover only: the list layer is still open.
    await expect(row).toBeVisible()
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('the jump rail brings a far group to the top, and stays folded across a reload', async ({ page }) => {
  const title = `e2e list-filter rail ${Date.now()}`
  const many = (group: string) =>
    Array.from({ length: 14 }, (_, i) => ({ title: `${group} ep ${i + 1}`, timeToConsumeMinutes: 30, group }))
  const id = await makeList(page.request, title, 'tv', [...many('Season 1'), ...many('Season 2'), ...many('Season 3')])

  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    const rail = page.locator('.q-rail')
    await expect(rail.getByRole('button', { name: /Season 3/ })).toBeVisible()
    await page.screenshot({ path: 'test-results/jump-rail.png' })

    await rail.getByRole('button', { name: /Season 3/ }).click()
    const body = page.locator('.q-list-body')
    await expect
      .poll(async () => {
        const group = (await page.locator('.q-group', { hasText: 'Season 3' }).boundingBox())!
        const top = (await body.boundingBox())!
        return Math.abs(group.y - top.y)
      })
      .toBeLessThan(3)

    await rail.getByRole('button', { name: q.list.rail.hide }).click()
    await expect(rail).toHaveCount(0)
    await page.reload()
    await page.locator('.q-home-row', { hasText: title }).click()
    await expect(page.locator('.q-rail-stub')).toBeVisible()
    await expect(page.locator('.q-rail')).toHaveCount(0)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('many platforms: the dropdown keeps the bar one row, and names the picks (U4)', async ({ page }) => {
  const title = `e2e list-filter wrap ${Date.now()}`
  const codes = ['AND', 'CELL', 'DS', 'IOS', 'MAC', 'NSW', 'NSW2', 'PS3', 'PS4', 'PS5', 'PSP', 'VITA', 'VR', 'WIIU', 'WIN', 'WINP', 'X360', 'XONE', 'XSX']
  const id = await makeList(page.request, title, 'game', [
    { title: 'Prologue', timeToConsumeMinutes: 60 },
    ...codes.map((code) => ({ title: `On ${code}`, timeToConsumeMinutes: 60, group: 'Main', tags: [code] })),
    { title: 'Epilogue', timeToConsumeMinutes: 60, group: 'Other' },
  ])

  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openList(page, title)

    // One row: the text field, the dropdown, Hide Completed, fold-all and the note share a line.
    const summary = facetBar(page).getByRole('button', { name: 'Platform: All' })
    await expect(summary).toBeVisible()
    await expect(facets(page).locator('.q-facet-seg')).toHaveCount(0)
    const tops = await Promise.all(
      ['.q-filter-field', '.q-facet-summary', '.q-hide-done', '.q-fold', '.q-filter-note'].map(
        async (part) => (await facetBar(page).locator(`:scope > ${part}, :scope > .q-filter-right > ${part}, :scope > .q-facet > ${part}`).boundingBox())!,
      ),
    )
    const middles = tops.map((box) => box.y + box.height / 2)
    expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(4)

    // The chips live in the popover; picking keeps it open and the button names the picks.
    await summary.click()
    const pop = page.getByRole('dialog')
    await expect(pop.getByText('Platform · 20')).toBeVisible()
    // Below the button, from its left edge, pointing up at it (owner): the button grows as
    // platforms are picked, and a popover beside it would be pushed along.
    const button = (await summary.boundingBox())!
    const before = (await pop.boundingBox())!
    expect(before.y).toBeGreaterThan(button.y + button.height)
    expect(Math.abs(before.x - button.x)).toBeLessThan(2)
    await expect(pop.locator('.q-pop-tail')).toHaveClass(/\bup\b/)
    await pop.getByRole('button', { name: 'WIN', exact: true }).click()
    await pop.getByRole('button', { name: 'PS4', exact: true }).click()
    await pop.getByRole('button', { name: 'X360', exact: true }).click()
    // Two or more are counted on the button (H-023, H-034) and spelled out in its accessible name.
    await expect(facetBar(page).getByRole('button', { name: 'Platform: PS4, WIN, X360' })).toHaveText('3 of 20')
    expect((await facetBar(page).locator('.q-facet-summary').boundingBox())!.width).toBeLessThanOrEqual(180)
    const after = (await pop.boundingBox())!
    expect([after.x, after.y]).toEqual([before.x, before.y])
    await pop.getByRole('button', { name: 'X360', exact: true }).click()
    await expect(pop).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('u4-open.png') })
    await page.keyboard.press('Escape')
    await expect(pop).toBeHidden()

    const picked = facetBar(page).getByRole('button', { name: 'Platform: PS4, WIN' })
    await expect(picked).toHaveAttribute('data-on', 'true')
    // Two picks are counted, not named (H-034): a second name made the button jump wide on one click. The accessible name and the tooltip below still spell both out.
    await expect(picked).toHaveText(/^2 of \d+$/)
    // The full names are in the app's tooltip on hover (11.20), not a native title.
    await picked.hover()
    await expect(page.getByRole('tooltip')).toHaveText('PlayStation 4, Windows')
    await expect(rows(page)).toHaveText(['On PS4', 'On WIN'])
    await page.screenshot({ path: test.info().outputPath('u4-picked.png') })

    // A short list keeps the dropdown too, however wide the window (owner, 2026-10-05).
    const small = await makeList(page.request, `${title} small`, 'game', GAMES)
    try {
      await openList(page, `${title} small`)
      await expect(facetBar(page).getByRole('button', { name: 'Platform: All' })).toBeVisible()
      await expect(facets(page).locator('.q-facet-seg')).toHaveCount(0)
    } finally {
      await page.request.delete(`/api/lists/${small}`)
    }
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('Music’s Recording is a Live or Studio dropdown: Studio hides the live records, both is All (H-023)', async ({ page }) => {
  const title = `e2e list-filter recording ${Date.now()}`
  const id = await makeList(page.request, title, 'music', [
    { title: 'Prologue', timeToConsumeMinutes: 40, tags: ['Album'] },
    { title: 'Live In Town', timeToConsumeMinutes: 70, tags: ['Album', 'Live'] },
    { title: 'Short One', timeToConsumeMinutes: 20, tags: ['EP'] },
  ])

  try {
    await openList(page, title)
    const summary = facetBar(page).getByRole('button', { name: 'Recording: All' })
    await summary.click()
    const pop = page.getByRole('dialog')
    await expect(pop.locator('.q-facet button')).toHaveText(['All', 'Live', 'Studio'])
    await expect(pop.getByRole('button', { name: 'Studio', exact: true }).locator('.q-facet-mark')).toHaveCount(0)

    await pop.getByRole('button', { name: 'Studio', exact: true }).click()
    await expect(rows(page)).toHaveText(['Prologue', 'Short One'])
    await expect(facetBar(page).getByRole('button', { name: 'Recording: Studio' })).toHaveAttribute('data-on', 'true')

    await pop.getByRole('button', { name: 'Studio', exact: true }).click()
    await pop.getByRole('button', { name: 'Live', exact: true }).click()
    await expect(rows(page)).toHaveText(['Live In Town'])

    await pop.getByRole('button', { name: 'Studio', exact: true }).click()
    await expect(rows(page)).toHaveText(['Prologue', 'Live In Town', 'Short One'])
    await expect(facetBar(page).getByRole('button', { name: 'Recording: All' })).toHaveAttribute('data-on', 'false')
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

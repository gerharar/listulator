import { expect, test, type Page } from '@playwright/test'

/**
 * Task 72.3 (M-017), in both engines: the checks design lists that no other Moebius spec makes. Each header background with a title of one line and of three, in the
 * smallest window; theme and skin switches with three windows open; and no red but the two confirms. Every screen in every skin is the identity tool's walk.
 */
const SHORT = 'Saga'
const LONG = 'The Complete Adventures of a Very Long Winded Franchise, Its Sequels, Prequels and Holiday Specials'

async function open(page: Page, stored: Record<string, string>) {
  await page.addInitScript((values) => {
    localStorage.setItem('reducedMotion', 'true')
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value)
  }, stored)
  await page.goto('/')
  await expect(page.locator('.q-appheader')).toBeVisible({ timeout: 15_000 })
}

async function withList(page: Page, title: string, run: (title: string) => Promise<void>) {
  const own = `${title} ${test.info().project.name.slice(0, 2)} ${test.info().testId.slice(-10)}`
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: "${own}"\ncategory: movie\nitems:\n  - { title: "One", minutes: 30 }\n` } })
  expect(made.status()).toBe(201)
  const id = (await made.json()).id as string
  try {
    await run(own)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
}

/** The title's lines, whether all of it is inside the head and clear of the head's buttons, and what the page does sideways. */
const head = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready
    const list = document.querySelector('.q-list-head')!
    const title = list.querySelector('h1, h2')!
    const range = document.createRange()
    range.selectNodeContents(title)
    const lines = [...range.getClientRects()]
    const box = list.getBoundingClientRect()
    const buttons = [...list.querySelectorAll('button')].map((button) => button.getBoundingClientRect())
    return {
      lines: new Set(lines.map((line) => Math.round(line.top))).size,
      outside: lines.filter((line) => line.left < box.left || line.right > box.right + 0.5 || line.top < box.top || line.bottom > box.bottom).length,
      underButtons: lines.filter((line) => buttons.some((button) => line.left < button.right && line.right > button.left && line.top < button.bottom && line.bottom > button.top)).length,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }
  })

for (const [fill, className] of [['straight', ''], ['slant', 'ramp-slant'], ['sun', 'ramp-sun']] as const) {
  for (const [length, title, least] of [['one-line', SHORT, 1], ['three-line', LONG, 3]] as const) {
    test(`${fill}: a ${length} title sits whole in the head at 800 × 600`, async ({ page }) => {
      await page.setViewportSize({ width: 800, height: 600 })
      await withList(page, title, async (own) => {
        await open(page, { theme: 'moebius', moebiusSkin: 'moebius-01', 'moebius.fill': fill })
        await page.locator('.q-home-row', { hasText: own }).click()
        await page.locator('.q-item').first().waitFor()

        const found = await head(page)
        expect(found.lines).toBeGreaterThanOrEqual(least)
        if (least === 1) expect(found.lines).toBe(1)
        expect(found).toMatchObject({ outside: 0, underButtons: 0, sideways: 0 })
        const classes = await page.evaluate(() => [...document.documentElement.classList].filter((name) => name.startsWith('ramp-')))
        expect(classes).toEqual(className === '' ? [] : [className])
      })
    })
  }
}

test('three windows stay open, the front one taped, through every theme and a skin', async ({ page }) => {
  await withList(page, SHORT, async (own) => {
    await open(page, { theme: 'moebius', moebiusSkin: 'moebius-01' })
    await page.locator('.q-home-row', { hasText: own }).click()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const layers = page.locator('.q-stage > .q-layer')
    await expect(layers).toHaveCount(3)
    const tape = () => layers.evaluateAll((nodes) => nodes.map((node) => node.querySelectorAll('.q-tape').length))
    const choose = (name: string) => page.locator('.q-settings').getByRole('button', { name, exact: true }).click()

    for (const [theme, taped] of [['Quantum', 0], ['eX-Zed', 0], ['Moebius', 1]] as const) {
      await choose(theme)
      await expect(layers).toHaveCount(3)
      await expect.poll(tape).toEqual([0, 0, taped])
    }
    await page.getByRole('button', { name: 'Skin', exact: true }).click()
    await page.locator('.q-pop-menu').getByRole('button', { name: 'Barren', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'moebius-13')
    await expect(layers).toHaveCount(3)
    expect(await tape()).toEqual([0, 0, 1])
  })
})

test('the only red is the final confirm of Delete List and of Delete group', async ({ page }) => {
  const own = `Red ${test.info().project.name.slice(0, 2)} ${test.info().testId.slice(-10)}`
  const list = await (await page.request.post('/api/lists', { data: { title: own, mediaType: 'movie' } })).json()
  await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: [{ title: 'One', timeToConsumeMinutes: 30, group: 'Part' }] } })
  const id = list.id as string
  try {
    await open(page, { theme: 'moebius', moebiusSkin: 'moebius-01' })
    await page.locator('.q-home-row', { hasText: own }).click()
    await page.locator('.q-group').first().waitFor()
    const red = 'rgb(224, 67, 42)'
    const reds = () =>
      page.evaluate((wanted) => [...document.querySelectorAll('body *')].filter((node) => ['color', 'background-color'].some((name) => getComputedStyle(node).getPropertyValue(name) === wanted)).length, red)
    const confirm = async () => {
      await page.locator('.q-pop .q-btn.danger').waitFor()
      // It can open under the pointer, which turns it to paper.
      await page.mouse.move(0, 0)
      await expect(page.locator('.q-pop .q-btn.danger')).toHaveCSS('background-color', red)
      expect(await reds()).toBe(1)
    }
    expect(await reds()).toBe(0)
    await page.locator('.q-list-actions').getByRole('button', { name: 'List Actions', exact: true }).click()
    expect(await reds()).toBe(0)
    await page.locator('.q-pop .q-btn', { hasText: 'Delete List' }).click()
    await confirm()
    await page.keyboard.press('Escape')
    await expect(page.locator('.q-pop')).toHaveCount(0)
    await page.locator('.q-group').first().hover()
    await page.locator('.q-group').first().locator('.q-group-remove').click()
    await confirm()
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

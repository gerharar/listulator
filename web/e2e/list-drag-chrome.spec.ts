import { expect, test, type Locator, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * BL-209, after BL-208: while a row is carried, the controls OUTSIDE the rows stay as they were too. Chromium keeps matching `:hover` during a drag, so Collapse, Hide Done,
 * a rail entry and the header's button lit as the carried row passed over them. A hover is for a hand that is free: the carry is the only thing that answers the pointer.
 * Each control is read (its own look and its children's) at rest, under the carry, and under the pointer after the drop, in both themes and both engines.
 */
const paint = (target: Locator) =>
  target.evaluate((element) =>
    [element, ...element.querySelectorAll('*')]
      .map((node) => {
        const style = getComputedStyle(node)

        return [style.color, style.backgroundColor, style.backgroundImage, style.borderTopColor, style.boxShadow].join()
      })
      .join('|'),
  )

async function openList(page: Page, stored: Record<string, string>) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries({ reducedMotion: 'true', ...stored }))
  const title = `e2e drag chrome ${test.info().project.name} ${Date.now()} ${Math.random().toString(36).slice(2, 7)}`
  const { id } = (await (await page.request.post('/api/lists', { data: { title, mediaType: 'game' } })).json()) as { id: string }
  const items = ['Main', 'Side', 'Extra'].flatMap((group) =>
    ['One', 'Two', 'Three'].map((name) => ({ title: `${group} ${name}`, timeToConsumeMinutes: 60, group, tags: ['PS2'] })),
  )
  await page.request.post(`/api/lists/${id}/items/import`, { data: { source: 'import', items } })
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator('.q-item', { hasText: 'Extra Three' }).waitFor()
  await page.evaluate(() => document.fonts.ready)

  return {
    id,
    carried: page.locator('.q-item', { hasText: 'Main One' }),
    controls: {
      Collapse: page.getByRole('button', { name: q.list.filter.collapseAll, exact: true }),
      'Hide Done': page.getByRole('button', { name: q.list.filter.hideDone, exact: true }),
      'a rail entry': page.locator('.q-rail-entry').nth(1),
      'the header’s button': page.locator('.q-list-head button').first(),
    },
  }
}

for (const [theme, stored] of [['Quantum', { theme: 'quantum', skin: 'dark-orange' }], ['eX-Zed', { theme: 'exzed', exzedSkin: 'exzed-1d' }]] as const) {
  test(`${theme}: nothing outside the rows lights as a carried row passes over it, and it lights again after the drop (BL-209)`, async ({ page }) => {
    const { id, carried, controls } = await openList(page, stored)
    try {
      const rest = new Map<string, string>()
      await page.mouse.move(0, 0)
      for (const [name, control] of Object.entries(controls)) {
        await expect(control, name).toBeVisible()
        rest.set(name, await paint(control))
      }
      const over = async (target: Locator) => {
        const box = (await target.boundingBox())!
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 })
      }
      await over(carried.locator('.q-handle'))
      await page.mouse.down()
      for (const [name, control] of Object.entries(controls)) {
        await over(control)
        await expect(carried, 'the carry').toHaveClass(/dragging/)
        expect.soft(await paint(control), `${name}, under a carry`).toBe(rest.get(name))
      }
      await page.keyboard.press('Escape')
      await page.mouse.up()
      await expect(page.locator('.dragging')).toHaveCount(0)
      for (const [name, control] of Object.entries(controls)) {
        await page.mouse.move(0, 0)
        await control.hover()
        expect.soft(await paint(control), `${name} under the pointer after the carry`).not.toBe(rest.get(name))
      }
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

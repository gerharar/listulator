import { expect, test, type Page } from '@playwright/test'
import { useHomeFixture } from './fixtures.js'

/** Task 71.2 (M-006), in both engines: the printed window, the stack of three and the tape on the front one. */
async function open(page: Page, preferences: Record<string, string> = { theme: 'moebius', moebiusSkin: 'moebius-01' }) {
  await useHomeFixture(page)
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries(preferences))
  await page.goto('/')
  await expect(page.locator('.q-home-row').first()).toBeVisible({ timeout: 15_000 })
}

const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().length === 0)

async function threeWindows(page: Page) {
  await page.getByRole('button', { name: 'New List' }).click()
  await page.locator('.q-tile', { hasText: 'Movies' }).click()
  await expect(page.locator('.q-stage > .q-layer')).toHaveCount(3)
  await settled(page)
}

const windows = (page: Page) =>
  page.evaluate(() => {
    const colour = (value: string) => {
      const probe = document.body.appendChild(document.createElement('span'))
      probe.style.color = value
      const found = getComputedStyle(probe).color
      probe.remove()
      return found
    }
    return {
      paper: colour('var(--mb-paper)'),
      plate: colour('var(--mb-plateA)'),
      layers: [...document.querySelectorAll('.q-stage > .q-layer')].map((node) => {
        const box = node.getBoundingClientRect()
        const tab = node.querySelector('.q-layer-tab')?.getBoundingClientRect()
        return { shadow: getComputedStyle(node).boxShadow, top: box.top, left: box.left, right: box.right, bottom: box.bottom, tab: tab && { top: tab.top, height: tab.height }, tape: node.querySelectorAll('.q-tape').length }
      }),
      stage: (() => {
        const { top, bottom, width } = document.querySelector('.q-stage')!.getBoundingClientRect()
        return { top, bottom, width }
      })(),
    }
  })

test('three windows: each framed in paper and ink with plate A off register, the covered ones showing their tabs', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  await threeWindows(page)

  const { paper, plate, layers, stage } = await windows(page)
  for (const layer of layers) {
    expect(layer.shadow).toContain(`${paper} 0px 0px 0px 8px`)
    expect(layer.shadow).toContain(`${plate} 6px 6px 0px 10px`)
  }
  const [back, middle, front] = layers as [(typeof layers)[0], (typeof layers)[0], (typeof layers)[0]]
  // 32px under the header alone, 40px of room under the front one, and each step back 50px higher.
  expect(front.top - stage.top).toBeCloseTo(132, 0)
  expect(stage.bottom - front.bottom).toBeCloseTo(40, 0)
  expect(back.top - stage.top).toBeCloseTo(32, 0)
  // Each covered window's tab stands clear above the frame of the one in front (10px of it).
  expect(back.tab!.height).toBeGreaterThan(31)
  expect(back.tab!.top + back.tab!.height).toBeLessThanOrEqual(middle.top - 10 + 1)
  expect(middle.tab!.top + middle.tab!.height).toBeLessThanOrEqual(front.top - 10 + 1)
})

test('the tape holds the front window only, is hidden from a screen reader and takes no press', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  await threeWindows(page)

  expect((await windows(page)).layers.map((layer) => layer.tape)).toEqual([0, 0, 1])
  const tape = page.locator('.q-tape')
  await expect(tape).toHaveAttribute('aria-hidden', 'true')
  await expect(tape.locator('.q-tape-strip')).toHaveCount(4)
  // A strip lies across the window's corner, outside it as well as in, and a press there falls through to what is under it.
  const hit = await page.evaluate(() => {
    const front = [...document.querySelectorAll('.q-stage > .q-layer')].at(-1)!.getBoundingClientRect()
    const strips = [...document.querySelectorAll('.q-tape-strip')].map((strip) => strip.getBoundingClientRect())
    const under = document.elementFromPoint(front.left - 4, front.top - 4)
    return { outside: strips[0]!.left < front.left && strips[0]!.top < front.top, tape: !!under?.closest('.q-tape') }
  })
  expect(hit).toEqual({ outside: true, tape: false })
})

test('the tape keeps its shape while the window is open, and a window opened again has new tape', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  const shape = () => page.locator('.q-tape-strip').evaluateAll((strips) => strips.map((strip) => strip.getAttribute('style')).join('|'))
  const home = await shape()

  await page.getByRole('button', { name: 'Settings' }).click()
  await settled(page)
  const settings = await shape()
  expect(settings).not.toBe(home)

  await page.locator('.q-settings-head .q-icon-btn').click()
  await settled(page)
  expect(await shape()).toBe(home)

  await page.getByRole('button', { name: 'Settings' }).click()
  await settled(page)
  expect(await shape()).not.toBe(settings)
})

test('at 800×600 the window keeps 12px each side, and its body still scrolls inside it', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 })
  await open(page)
  await page.getByRole('button', { name: 'Settings' }).click()
  await settled(page)

  const { layers, stage } = await windows(page)
  const front = layers.at(-1)!
  expect(front.left).toBeCloseTo(12, 0)
  expect(stage.width - front.right).toBeCloseTo(12, 0)
  expect(front.bottom).toBeLessThanOrEqual(600 - 39)
  const body = await page.locator('.q-stage > .q-layer:last-child > .q-layer-body').evaluate((node) => ({ scrolls: node.scrollHeight > node.clientHeight, bottom: node.getBoundingClientRect().bottom }))
  expect(body.bottom).toBeLessThanOrEqual(front.bottom)
})

test('Quantum has no tape and no frame', async ({ page }) => {
  await open(page, {})
  await expect(page.locator('.q-tape')).toHaveCount(0)
  expect(await page.locator('.q-stage > .q-layer').evaluate((node) => getComputedStyle(node).boxShadow)).not.toContain('0px 0px 0px 8px')
})

test('a window drops in with plate A printing in under it, and not under reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  const playing = () => page.locator('.q-stage > .q-layer:last-child').evaluate((node) => node.getAnimations().map((animation) => (animation as CSSAnimation).animationName))

  await page.getByRole('button', { name: 'Settings' }).click()
  expect(await playing()).toEqual(['q-drumIn', 'mb-plate'])

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  await expect(page.locator('html[data-reduced]')).toHaveCount(1)
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.locator('.q-stage > .q-layer')).toHaveCount(2)
  expect(await playing()).toEqual([])
})

test('the jump rail outside the window is a drawer pulled out of its frame', async ({ page }, info) => {
  const items = Array.from({ length: 30 }, (_, n) => `  - { title: "Episode ${n}", minutes: 30, group: "Season ${Math.floor(n / 10)}" }`).join('\n')
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: "Drawer ${info.testId}"\ncategory: movie\nitems:\n${items}\n` } })
  const { id } = (await made.json()) as { id: string }
  // 1800 x 1125: a window wider than 1.6 times its height has paper beside a narrower app at a scale of 2 (M-005), and no room for the drawer.
  await page.setViewportSize({ width: 1800, height: 1125 })
  // The real home, not the fixture: the list just made has to be in it.
  await page.addInitScript(() => localStorage.setItem('theme', 'moebius'))
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: info.testId }).click()
  await expect(page.locator('.q-rail-out')).toBeVisible()
  await settled(page)

  const found = await page.evaluate(() => {
    const rail = document.querySelector('.q-rail-out')!
    const card = rail.closest('.q-layer')!.getBoundingClientRect()
    const box = rail.getBoundingClientRect()
    const style = getComputedStyle(rail)
    // It lies over the frame’s outer ink line (8 to 10px out), and ends at that line at the bottom.
    return { gap: card.left - box.right, below: box.bottom - card.bottom, left: box.left, border: [style.borderTopWidth, style.borderRightWidth], shadows: style.boxShadow.split('px 0px').length - 1 }
  })
  expect(found.gap).toBeCloseTo(8, 0)
  expect(found.below).toBeCloseTo(8, 0)
  expect(found.left).toBeGreaterThanOrEqual(2)
  expect(found.border).toEqual(['2px', '0px'])
  await page.request.delete(`/api/lists/${id}`)
})

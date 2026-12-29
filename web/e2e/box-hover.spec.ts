import { expect, test, type Locator, type Page } from '@playwright/test'

/** H-060 (Quantum): a box lights on its own only where it does something of its own. The other themes draw their own; theirs are in their specs. */
async function open(page: Page, theme: string, skin: string, exzedSkin = 'exzed-1d') {
  await page.addInitScript(
    (entries) => {
      for (const [key, value] of entries) localStorage.setItem(key, value)
    },
    Object.entries({ theme, skin, exzedSkin, moebiusSkin: 'moebius-01', reducedMotion: 'true', language: 'en' }),
  )
  const title = `Box hover ${theme} ${skin} ${test.info().project.name} ${Date.now()} ${Math.random().toString(36).slice(2, 8)}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'movie' } })).json()
  const items = ['One', 'Two'].map((name) => ({ title: name, group: 'G', timeToConsumeMinutes: 30 }))
  await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items } })
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator('.q-item .q-done').first().waitFor()
  await page.evaluate(() => document.fonts.ready)

  return list.id as string
}

const paint = (element: Locator) =>
  element.evaluate((node) => {
    const style = getComputedStyle(node)

    return { image: style.backgroundImage, size: style.backgroundSize, colour: style.backgroundColor, rim: style.outlineStyle === 'none' ? 'none' : `${style.outlineWidth} ${style.outlineColor}` }
  })

/** A token as the browser writes a colour. */
const token = (page: Page, name: string) =>
  page.evaluate((property) => {
    const probe = document.createElement('i')
    probe.style.color = `var(${property})`
    document.body.append(probe)
    const colour = getComputedStyle(probe).color
    probe.remove()

    return colour
  }, name)

for (const skin of ['dark-orange', 'light-bone', 'light-grey']) {
  test(`quantum ${skin}: the group head and its box light under the pointer, an item row's box never`, async ({ page }) => {
    const id = await open(page, 'quantum', skin)
    try {
      const head = page.locator('.q-group').first()
      const box = head.locator('.q-done')
      const [empty, hover] = [await token(page, '--c-meter-empty'), await token(page, '--c-hover-ground')]
      const surface = (await paint(head)).colour
      const fill = await paint(box.locator('> span'))

      // Anywhere on the head: the head's wash, over its own ground, so a stuck head stays opaque.
      await head.locator('.name').hover()
      const lit = await paint(head)
      expect(lit.image).toContain(hover)
      expect(lit.colour).toBe(surface)
      expect((await paint(box)).image, 'the box is as at rest with the pointer on the name').toBe('none')

      await box.hover()
      const washed = await paint(box)
      expect(washed.image).toContain(empty)
      expect(washed.size).toBe('26px 26px')
      expect(await paint(box.locator('> span')), 'the box keeps its own fill').toEqual(fill)

      await page.locator('.q-item .q-done').first().hover()
      expect((await paint(page.locator('.q-item .q-done').first())).image, 'an item row’s box').toBe('none')
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })

  test(`quantum ${skin}: a setting's box lights from anywhere on its label`, async ({ page }) => {
    const id = await open(page, 'quantum', skin)
    try {
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const row = page.locator('.q-settings-check').first()
      const input = row.locator('input')
      await input.waitFor()
      const empty = await token(page, '--c-meter-empty')
      await page.mouse.move(0, 0)
      expect((await paint(input)).rim).toBe('none')
      const at = (await input.boundingBox())!
      const around = () => page.screenshot({ clip: { x: at.x - 6, y: at.y - 6, width: at.width + 12, height: at.height + 12 } })
      const rest = await around()
      await row.hover()
      expect((await paint(input)).rim).toBe(`6px ${empty}`)
      // Painted, not only said: an engine may ignore a property on its own control.
      expect((await around()).equals(rest)).toBe(false)
      // The (?) beside a label is a button of its own.
      const help = page.locator('.q-settings-line > .q-settings-check + button').first()
      if ((await help.count()) > 0) {
        await help.hover()
        expect((await paint(page.locator('.q-settings-line > .q-settings-check input').first())).rim).toBe('none')
      }
      await input.evaluate((element: HTMLInputElement) => (element.disabled = true))
      await row.hover()
      expect((await paint(input)).rim, 'a disabled box does not light').toBe('none')
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

// The head already lights in the other two themes (H-060, item 5), and their Settings' boxes get nothing of Quantum's.
for (const theme of ['exzed', 'moebius'] as const) {
  test(`${theme}: the group head lights, and a setting's box draws none of Quantum's wash`, async ({ page }) => {
    const id = await open(page, theme, 'dark-orange')
    try {
      const head = page.locator('.q-group').first()
      await page.mouse.move(0, 0)
      const rest = await head.screenshot()
      await head.locator('.name').hover()
      expect((await head.screenshot()).equals(rest), 'the head').toBe(false)
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      const row = page.locator('.q-settings-check').first()
      await row.locator('input').waitFor()
      await row.hover()
      expect((await paint(row.locator('input'))).rim).not.toContain('6px')
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

// X-060: eX-Zed's group head box under the pointer is its row icons' block; the frame takes the accent and the mark keeps `ink`.
for (const exzed of ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l']) {
  test(`${exzed}: a group head's box lights on its own, an item row's does not`, async ({ page }) => {
    const id = await open(page, 'exzed', 'dark-orange', exzed)
    try {
      const [hlInk, hlBg] = [await token(page, '--zx-hl-ink'), await token(page, '--zx-hl-bg')]
      const head = page.locator('.q-group').first()
      const box = head.locator('.q-done')
      const span = box.locator('> span')
      const look = () =>
        box.evaluate((button) => {
          const inner = getComputedStyle(button.querySelector('span')!)
          const mark = getComputedStyle(button.querySelector('span')!, '::after')

          return { block: getComputedStyle(button).backgroundColor, image: getComputedStyle(button).backgroundImage, frame: inner.borderTopColor, inside: inner.backgroundColor, cell: inner.outlineColor, mark: mark.backgroundColor }
        })
      // Empty, then ticked, then partly ticked: one item unticked again.
      for (const state of ['false', 'true', 'mixed']) {
        if (state === 'true') await box.click()
        if (state === 'mixed') await page.locator('.q-item .q-done').first().click()
        await expect(box).toHaveAttribute('aria-checked', state)
        await page.mouse.move(0, 0)
        await head.locator('.name').hover()
        const rest = await look()
        expect(rest.block, `${state}: no block with the pointer on the name`).toBe('rgba(0, 0, 0, 0)')
        await box.hover()
        const lit = await look()
        expect(lit, state).toEqual({ block: hlInk, image: 'none', frame: hlBg, inside: hlInk, cell: hlInk, mark: rest.mark })
        expect(await box.evaluate((button) => [button.clientWidth, button.clientHeight]), 'the box’s own button').toEqual([32, 32])
      }
      await expect(span).toBeVisible()
      const item = page.locator('.q-item .q-done').first()
      await item.locator('..').hover()
      const beside = await item.screenshot()
      await item.hover()
      expect((await item.screenshot()).equals(beside), 'an item row’s box').toBe(true)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

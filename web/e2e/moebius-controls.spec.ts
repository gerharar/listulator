import { expect, test, type Locator, type Page } from '@playwright/test'

/** Task 71.3 (M-008, the Button, Toolbar, Field, Link and Glyph cards), in both engines. */
async function open(page: Page, skin = 'moebius-01') {
  await page.addInitScript((chosen) => {
    localStorage.setItem('theme', 'moebius')
    localStorage.setItem('moebiusSkin', chosen)
  }, skin)
  await page.goto('/')
  await expect(page.locator('.q-appheader')).toBeVisible({ timeout: 15_000 })
}

const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().length === 0)

/** A colour of the skin as the browser computes it. */
const colour = (page: Page, value: string) =>
  page.evaluate((wanted) => {
    const probe = document.body.appendChild(document.createElement('span'))
    probe.style.color = wanted
    const found = getComputedStyle(probe).color
    probe.remove()
    return found
  }, value)

const style = (target: Locator, ...names: string[]) => target.evaluate((node, wanted) => wanted.map((name) => getComputedStyle(node).getPropertyValue(name)), names)

async function seed(page: Page, title: string): Promise<string> {
  const items = Array.from({ length: 4 }, (_, n) => `  - { title: "Episode ${n}", minutes: 30${n === 0 ? ', notes: "A curator’s note"' : ''} }`).join('\n')
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: "${title}"\ncategory: movie\nitems:\n${items}\n` } })
  expect(made.ok()).toBe(true)
  return ((await made.json()) as { id: string }).id
}

test('a list: rows of 46px with 2px dividers, 2px edges on every control, a keyed checkbox and the round (i)', async ({ page }, info) => {
  const id = await seed(page, `Controls ${info.testId}`)
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  await page.locator('.q-home-row', { hasText: info.testId }).click()
  const row = page.locator('.q-item').first()
  await expect(row).toBeVisible()
  await settled(page)

  expect((await row.boundingBox())!.height).toBe(46)
  expect(await style(row, 'border-bottom-width')).toEqual(['2px'])

  const close = page.locator('.q-list-head .q-icon-btn').last()
  expect(await style(close, 'border-top-width', 'border-top-color', 'background-color')).toEqual(['2px', await colour(page, 'var(--mb-text2)'), await colour(page, 'var(--mb-ground)')])
  expect(await style(page.locator('.q-hide-done'), 'border-top-width', 'border-top-color')).toEqual(['2px', await colour(page, 'var(--mb-plateB)')])

  await row.locator('.q-done').click()
  await expect(row.locator('.q-done')).toHaveAttribute('aria-checked', 'true')
  expect(await style(row.locator('.q-done > span'), 'border-top-color', 'background-color')).toEqual([await colour(page, 'var(--mb-ink)'), await colour(page, 'var(--mb-plateA)')])

  const note = row.locator('.q-icon-btn.info .q-gl')
  await expect(note).toHaveText('i')
  await expect(note).toHaveAttribute('aria-hidden', 'true')
  expect(await style(note, 'width', 'height', 'border-top-width', 'border-top-left-radius')).toEqual(['18px', '18px', '2px', '50%'])
  await page.request.delete(`/api/lists/${id}`)
})

test('what is chosen, Hide Done when on and the current skin, stands on the skin’s own tint (BL-286)', async ({ page }, info) => {
  const id = await seed(page, `Chosen ${info.testId}`)
  try {
    for (const skin of ['moebius-01', 'moebius-04']) {
      await open(page, skin)
      await page.locator('.q-home-row', { hasText: info.testId }).click()
      const hide = page.locator('.q-hide-done')
      if ((await hide.getAttribute('aria-pressed')) !== 'true') await hide.click()
      await page.mouse.move(0, 0)
      const chosen = await colour(page, 'var(--mb-selected)')
      expect(chosen).not.toBe(await colour(page, 'var(--mb-hover)'))
      await expect.poll(() => style(hide, 'background-color')).toEqual([chosen])
      await page.locator('.q-skin-btn').click()
      const current = page.locator('.q-pop-menu button[aria-current="true"]')
      await page.mouse.move(0, 0)
      await expect.poll(() => style(current, 'background-color')).toEqual([chosen])
      await page.keyboard.press('Escape')
    }
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('the primary button is plate A with an ink keyline and an off-register offset, and turns to paper under the pointer', async ({ page }) => {
  await open(page)
  const primary = page.locator('.q-home-head .q-btn.primary')
  const ink = await colour(page, 'var(--mb-ink)')

  const [border, edge, ground, shadow] = await style(primary, 'border-top-width', 'border-top-color', 'background-color', 'box-shadow')
  expect([border, edge, ground]).toEqual(['2px', ink, await colour(page, 'var(--mb-plateA)')])
  expect(shadow).toContain('3px 3px 0px')
  await primary.hover()
  expect(await style(primary, 'background-color')).toEqual([await colour(page, 'var(--mb-paper)')])
})

test('keyboard focus is a 2px plate A outline, 2px off', async ({ page }) => {
  await open(page)
  const primary = page.locator('.q-home-head .q-btn.primary')
  // A key first, so the browser counts the focus as the keyboard's (WebKit's Tab passes buttons by).
  await page.keyboard.press('Shift')
  await primary.focus()
  expect(await style(primary, 'outline-width', 'outline-offset', 'outline-color')).toEqual(['2px', '2px', await colour(page, 'var(--mb-plateA)')])
})

test('tabs grow out of a plate B rule, and an unchosen one in a head has ground under its words', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'New List' }).click()
  await page.locator('.q-tile', { hasText: 'Movies' }).click()
  const tabs = page.locator('.q-create-head .q-tabs')
  await expect(tabs).toBeVisible()
  await settled(page)

  // The rule under the strip is New List's head's own, edge to edge.
  expect(await style(page.locator('.q-create-head'), 'border-bottom-width', 'border-bottom-color')).toEqual(['2px', await colour(page, 'var(--mb-plateB)')])
  expect(await style(tabs.locator('[aria-selected="false"]').first(), 'background-color')).toEqual([await colour(page, 'var(--mb-ground)')])
  const [shadow] = await style(tabs.locator('[aria-selected="true"]'), 'box-shadow')
  expect(shadow).toContain('0px 2px 0px 0px inset')
})

test('a wrong value turns the field’s line to the text colour and says so after a plate A disc, without moving the words', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'New List' }).click()
  await page.locator('.q-tile', { hasText: 'Movies' }).click()
  await page.getByRole('tab', { name: 'Use Hands' }).click()
  const field = page.locator('.q-hand input.q-input').first()
  const before = await style(field, 'padding-left', 'border-top-width', 'border-top-color')
  expect(before.slice(1)).toEqual(['2px', await colour(page, 'var(--mb-plateB)')])

  await page.locator('.q-hand-actions button').first().click()
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  expect(await style(field, 'padding-left', 'border-top-width', 'border-top-color')).toEqual([before[0], '2px', await colour(page, 'var(--mb-text)')])
  const disc = page.locator('.q-field-msg .q-gl')
  await expect(disc).toHaveText('!')
  expect(await style(disc, 'background-color', 'border-top-color')).toEqual([await colour(page, 'var(--mb-plateA)'), await colour(page, 'var(--mb-ink)')])
})

test('the (?) is a ring with its mark, and a web link has a 2px plate A underline', async ({ page }) => {
  await open(page, 'moebius-12')
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.locator('.q-help .q-gl').first()).toHaveText('?')
  await expect(page.locator('.q-appheader .q-gl')).toHaveText('?')
  await page.locator('.q-settings-head .q-icon-btn').click()

  await page.getByRole('button', { name: 'About' }).click()
  const link = page.locator('.q-stage > .q-layer:last-child a').first()
  await expect(link).toBeVisible()
  expect(await style(link, 'text-decoration-thickness', 'text-decoration-color')).toEqual(['2px', await colour(page, 'var(--mb-plateA)')])
})

test('Quantum keeps its icons and 1px edges', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.locator('.q-help svg').first()).toBeVisible()
  await expect(page.locator('.q-gl')).toHaveCount(0)
  expect(await style(page.locator('.q-settings-head .q-icon-btn'), 'border-top-width')).toEqual(['1px'])
})

test('Settings: a checkbox is a 20px box keyed like the row’s, and ticked it is plate A with an ink tick (BL-272)', async ({ page }) => {
  // Off to begin with, so both states are one click apart.
  await page.addInitScript(() => localStorage.setItem('moebius.dashed', 'false'))
  await open(page)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const box = page.getByRole('checkbox', { name: 'Make disabled controls dashed' })
  await expect(box).not.toBeChecked()
  const tick = () => box.evaluate((node) => {
    const after = getComputedStyle(node, '::after')
    return [after.content, after.backgroundColor, after.width, after.height]
  })

  const look = () => style(box, 'appearance', 'width', 'height', 'border-top-width', 'border-top-color', 'background-color')
  await page.mouse.move(0, 0)
  expect(await look()).toEqual(['none', '20px', '20px', '2px', await colour(page, 'var(--mb-text2)'), await colour(page, 'var(--mb-ground)')])
  expect((await tick())[0]).toBe('none')

  // The keyboard works it, and the ring shows where it is.
  await box.focus()
  await page.keyboard.press('Space')
  await expect(box).toBeChecked()
  await settled(page)
  expect((await style(box, 'outline-style'))[0]).toBe('solid')
  expect(await look()).toEqual(['none', '20px', '20px', '2px', await colour(page, 'var(--mb-ink)'), await colour(page, 'var(--mb-plateA)')])
  expect(await tick()).toEqual(['""', await colour(page, 'var(--mb-ink)'), '12px', '12px'])
  await box.uncheck()
})

import { expect, test } from '@playwright/test'

/**
 * A list's description in the header (owner, 2026-10-25): it is not held to a narrow column. A long one runs the width the header has, up to the
 * list's action buttons, so it takes fewer lines.
 */
// Long enough to fold (past two lines) at the widest list card, 1280px.
const FOLDS = Array.from({ length: 90 }, (_, n) => `word${n}`).join(' ')
const LONG = Array.from({ length: 40 }, (_, n) => `word${n}`).join(' ')

test('a long description runs the width of the header, up to the buttons at its right', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const title = `e2e description ${Date.now()}`
  const made = await page.request.post('/api/lists/from-file', {
    data: { yaml: `title: ${title}\ncategory: movie\ndescription: ${LONG}\nitems:\n  - { title: "One", minutes: 30 }\n  - { title: "Two", minutes: 30 }\n` },
  })
  expect(made.status()).toBe(201)
  const id = (await made.json()).id as string

  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-item').first().waitFor()
    await page.waitForFunction(() => document.getAnimations().length === 0)

    const read = await page.evaluate(() => {
      const description = document.querySelector('.q-list-description')!.getBoundingClientRect()
      const actions = document.querySelector('.q-list-actions')!.getBoundingClientRect()
      const head = document.querySelector('.q-list-top')!.getBoundingClientRect()

      return { width: description.width, gapToActions: actions.left - description.right, headWidth: head.width }
    })

    // Wider than the old 640px column, and ending at the buttons (their 16px gap), not short of them.
    expect(read.width).toBeGreaterThan(700)
    expect(read.gapToActions).toBeLessThanOrEqual(20)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('the Create layer’s category description runs the width of its header, up to the close button', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/api/media-types', async (route) => {
    const response = await route.fetch()
    const types = (await response.json()) as Array<{ key: string; description?: string }>
    for (const type of types) if (type.key === 'movie') type.description = LONG

    await route.fulfill({ json: types })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'New List' }).click()
  await page.locator('.q-tile', { hasText: 'Movies' }).click()
  await page.locator('.q-create-sub').waitFor()
  await page.waitForFunction(() => document.getAnimations().length === 0)

  const read = await page.evaluate(() => {
    const sub = document.querySelector('.q-create-sub')!.getBoundingClientRect()
    const close = document.querySelector('.q-create-top .q-icon-btn')!.getBoundingClientRect()

    return { width: sub.width, gapToClose: close.left - sub.right }
  })

  expect(read.width).toBeGreaterThan(700)
  expect(read.gapToClose).toBeLessThanOrEqual(20)
})

test('the More control is a control, not a link: the text colour, no underline, and a wash 6px wider than its words each side on hover (design, 2026-12-11)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const title = `e2e description control ${Date.now()}`
  const made = await page.request.post('/api/lists/from-file', {
    data: { yaml: `title: ${title}\ncategory: movie\ndescription: ${FOLDS}\nitems:\n  - { title: "One", minutes: 30 }\n` },
  })
  expect(made.status()).toBe(201)
  const id = (await made.json()).id as string

  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-desc-toggle').waitFor()
    await page.waitForFunction(() => document.getAnimations().length === 0)
    const control = page.locator('.q-desc-toggle')
    const read = () =>
      control.evaluate((element) => {
        const words = getComputedStyle(document.querySelector('.q-list-description')!)
        const style = getComputedStyle(element)
        const box = element.getBoundingClientRect()
        const range = document.createRange()
        range.selectNodeContents(element)
        const text = range.getBoundingClientRect()
        const ink = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()
        const probe = document.createElement('i')
        probe.style.color = ink
        document.body.append(probe)
        const inkRgb = getComputedStyle(probe).color
        probe.remove()

        return { words: words.color, color: style.color, ink: inkRgb, line: style.textDecorationLine, background: style.backgroundColor, left: box.left, right: box.right, textLeft: text.left, textRight: text.right }
      })

    const rest = await read()
    expect(rest.color).not.toBe(rest.words)
    expect(rest.color).toBe(rest.ink)
    expect(rest.line).toBe('none')
    expect(rest.background).toBe('rgba(0, 0, 0, 0)')

    await control.hover()
    const hover = await read()
    expect(hover.background).not.toBe('rgba(0, 0, 0, 0)')
    expect(hover.line).toBe('none')
    expect(hover.textLeft - hover.left).toBeCloseTo(6, 0)
    expect(hover.right - hover.textRight).toBeCloseTo(6, 0)
    // The words stay where they are.
    expect(hover.textLeft).toBeCloseTo(rest.textLeft, 0)

    // Open, the control follows the last word 4px after it, so its wash never touches the text (owner, 2026-12-11: no space between the text and "Less").
    await control.click()
    await page.mouse.move(0, 0)
    const gap = await page.evaluate(() => {
      const range = document.createRange()
      range.selectNodeContents(document.querySelector('.q-list-description')!)
      const rects = [...range.getClientRects()]

      return document.querySelector('.q-desc-toggle')!.getBoundingClientRect().left - rects[rects.length - 1]!.right
    })
    expect(gap).toBeCloseTo(4, 0)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('the ⋮ is "List Actions" with the same tooltip, and the fold control is the header’s only "More" (H-046)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const title = `e2e header menu name ${Date.now()}`
  const made = await page.request.post('/api/lists/from-file', {
    data: { yaml: `title: ${title}\ncategory: movie\ndescription: ${FOLDS}\nitems:\n  - { title: "One", minutes: 30 }\n` },
  })
  expect(made.status()).toBe(201)
  const id = (await made.json()).id as string

  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-desc-toggle').waitFor()

    const names = await page.locator('.q-list-head button').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? ''))
    expect(new Set(names).size).toBe(names.length)
    expect(names.filter((name) => name === 'More')).toHaveLength(1)

    const actions = page.locator('.q-list-head').getByRole('button', { name: 'List Actions', exact: true })
    await actions.hover()
    await expect(page.locator('.q-tooltip')).toHaveText('List Actions')
    await expect(page.locator('.q-list-head .q-desc-toggle')).toHaveText('More')
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('More is one line of the description: folded it ends with the second line, open it stands on the last one (design, Checkpoint N; BL-212)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const title = `e2e description line ${Date.now()}`
  const made = await page.request.post('/api/lists/from-file', {
    data: { yaml: `title: ${title}\ncategory: movie\ndescription: ${FOLDS}\nitems:\n  - { title: "One", minutes: 30 }\n` },
  })
  expect(made.status()).toBe(201)
  const id = (await made.json()).id as string

  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-desc-toggle').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.waitForFunction(() => document.getAnimations().length === 0)
    const read = () =>
      page.evaluate(() => {
        const words = document.querySelector('.q-list-description')!
        const range = document.createRange()
        range.selectNodeContents(words)
        const lines = [...range.getClientRects()]
        const last = lines[lines.length - 1]!
        const control = document.querySelector('.q-desc-toggle')!.getBoundingClientRect()
        const box = document.querySelector('.q-list-desc')!.getBoundingClientRect()

        return { line: parseFloat(getComputedStyle(words).lineHeight), height: control.height, top: control.top, bottom: control.bottom, middle: control.top + control.height / 2, boxTop: box.top, boxBottom: box.bottom, lastMiddle: last.top + last.height / 2 }
      })

    const folded = await read()
    expect(folded.height, 'one line tall').toBeCloseTo(folded.line, 0)
    expect(folded.bottom, 'on the second line, not below it').toBeCloseTo(folded.boxBottom, 0)
    expect(folded.top - folded.boxTop, 'and not reaching into the first').toBeGreaterThanOrEqual(folded.line - 0.5)

    await page.locator('.q-desc-toggle').click()
    await page.mouse.move(0, 0)
    const open = await read()
    expect(open.height).toBeCloseTo(open.line, 0)
    expect(Math.abs(open.middle - open.lastMiddle), 'on the last word’s line').toBeLessThanOrEqual(1.5)
    expect(open.boxBottom - open.bottom, 'and adding nothing under it').toBeLessThanOrEqual(1)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

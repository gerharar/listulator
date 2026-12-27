import { expect, test, type Locator, type Page } from '@playwright/test'

/** Task 71.4 (M-009, M-010: the Caption, ItemRow, GroupHead, HomeRow, Meter and DragAndDrop cards), in both engines. */
async function open(page: Page, skin = 'moebius-01') {
  await page.addInitScript((chosen) => {
    localStorage.setItem('theme', 'moebius')
    localStorage.setItem('moebiusSkin', chosen)
  }, skin)
  await page.goto('/')
  await expect(page.locator('.q-appheader')).toBeVisible({ timeout: 15_000 })
}

const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().length === 0)

const colour = (page: Page, value: string) =>
  page.evaluate((wanted) => {
    const probe = document.body.appendChild(document.createElement('span'))
    probe.style.color = wanted
    const found = getComputedStyle(probe).color
    probe.remove()
    return found
  }, value)

const style = (target: Locator, ...names: string[]) => target.evaluate((node, wanted) => wanted.map((name) => getComputedStyle(node).getPropertyValue(name)), names)

/** A game list: a finished group, a started one, platform chips. */
async function openList(page: Page, title: string, width = 1440): Promise<() => Promise<void>> {
  const rows = [
    '  - { title: "Alpha", minutes: 30, group: "First", tags: [PS5] }',
    '  - { title: "Beta", minutes: 30, group: "Second", tags: [WIN] }',
    '  - { title: "Gamma", minutes: 30, group: "Second" }',
  ].join('\n')
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: "${title}"\ncategory: game\nstatus: ongoing\nitems:\n${rows}\n` } })
  expect(made.ok()).toBe(true)
  const { id } = (await made.json()) as { id: string }
  await page.setViewportSize({ width, height: 900 })
  await open(page)
  await page.locator('.q-home-row', { hasText: title }).click()
  await expect(page.locator('.q-item').first()).toBeVisible()
  await settled(page)
  return async () => void (await page.request.delete(`/api/lists/${id}`))
}

test('the bars are flat plate A on ground, and a finished one is hatched with its figure left in text', async ({ page }, info) => {
  const remove = await openList(page, `Bars ${info.testId}`)
  const first = page.locator('.q-group', { hasText: 'First' })
  await page.locator('.q-item', { hasText: 'Alpha' }).locator('.q-done').click()
  await expect(first.locator('.q-meter.full')).toBeVisible()
  await page.locator('.q-item', { hasText: 'Beta' }).locator('.q-done').click()

  const [hatch] = await style(first.locator('.q-meter'), 'background-image')
  expect(hatch).toContain('repeating-linear-gradient(45deg')
  expect(await style(first.locator('.q-pct'), 'color')).toEqual([await colour(page, 'var(--mb-text)')])
  const second = page.locator('.q-group', { hasText: 'Second' })
  expect(await style(second.locator('.q-meter'), 'background-color')).toEqual([await colour(page, 'var(--mb-ground2)')])
  const [fill] = await style(second.locator('.q-meter-fill'), 'background-image')
  const plate = await colour(page, 'var(--mb-plateA)')
  expect(fill).toBe(`linear-gradient(90deg, ${plate}, ${plate})`)

  // The sentence's figures are Moebius's roles: 13px on a group head, 15px in the list's head.
  expect(await style(second.locator('.q-pct'), 'font-size')).toEqual(['13px'])
  expect(await style(page.locator('.q-list-head .q-pct'), 'font-size')).toEqual(['15px'])
  await remove()
})

test('chips are 22px tall, a done title is muted with a 2px line, and a half-done group box is plate A with an ink dash', async ({ page }, info) => {
  const remove = await openList(page, `Chips ${info.testId}`)
  expect((await page.locator('.q-item .q-plat').first().boundingBox())!.height).toBe(22)

  const row = page.locator('.q-item', { hasText: 'Beta' })
  await row.locator('.q-done').click()
  await page.mouse.move(0, 0)
  expect(await style(row.locator('.title'), 'color', 'text-decoration-line', 'text-decoration-thickness')).toEqual([await colour(page, 'var(--mb-text3)'), 'line-through', '2px'])
  await row.hover()
  expect(await style(row.locator('.title'), 'color')).toEqual([await colour(page, 'var(--mb-text2)')])

  const box = page.locator('.q-group', { hasText: 'Second' }).locator('.q-done > span')
  expect(await style(box, 'background-color', 'border-top-color')).toEqual([await colour(page, 'var(--mb-plateA)'), await colour(page, 'var(--mb-ink)')])
  const dash = await box.evaluate((node) => [getComputedStyle(node, '::after').width, getComputedStyle(node, '::after').backgroundColor])
  expect(dash).toEqual(['8px', await colour(page, 'var(--mb-ink)')])
  await remove()
})

test('a row the app brought you to is printed in the pulse plate with a 6px plate A bar, under reduced motion too', async ({ page }, info) => {
  const remove = await openList(page, `Pulse ${info.testId}`)
  const lit = async () => {
    const row = page.locator('.q-item').first()
    await row.evaluate((node) => node.classList.add('pulse'))
    const shadow = await row.evaluate((node) => {
      for (const animation of node.getAnimations()) animation.pause()
      return [getComputedStyle(node).backgroundColor, getComputedStyle(node).boxShadow]
    })
    await row.evaluate((node) => node.classList.remove('pulse'))
    return shadow
  }
  const expected = [await colour(page, 'var(--mb-pulse)'), `${await colour(page, 'var(--mb-plateA)')} 6px 0px 0px 0px inset`]

  expect(await lit()).toEqual(expected)
  await page.locator('html').evaluate((node) => node.setAttribute('data-reduced', ''))
  expect(await lit()).toEqual(expected)
  await remove()
})

test('the drop line has an ink edge either side', async ({ page }) => {
  await open(page)
  const [shadow, height] = await page.evaluate(() => {
    const line = document.body.appendChild(document.createElement('div'))
    line.className = 'q-dropline'
    const found = [getComputedStyle(line).boxShadow, getComputedStyle(line).height]
    line.remove()
    return found
  })
  const ink = await colour(page, 'var(--mb-ink)')
  expect(shadow).toBe(`${ink} 0px -1px 0px 0px, ${ink} 0px 1px 0px 0px`)
  expect(height).toBe('3px')
})

test('the status chip beside a list’s title is centred on the title’s lowercase', async ({ page }, info) => {
  const remove = await openList(page, `Chip ${info.testId}`.slice(0, 20))
  // Removed even when the check fails: a retry makes a list of the same name.
  try {
    const off = await page.locator('.q-list-title').evaluate((title) => {
      const chip = title.querySelector('.q-status')!
      const mark = document.createElement('span')
      mark.style.cssText = 'display:inline-block;height:0;width:0;vertical-align:baseline'
      chip.before(mark)
      const baseline = mark.getBoundingClientRect().top
      mark.remove()
      const context = document.createElement('canvas').getContext('2d')!
      const { fontWeight, fontSize, fontFamily } = getComputedStyle(title)
      context.font = `${fontWeight} ${fontSize} ${fontFamily}`
      const box = chip.getBoundingClientRect()
      return box.top + box.height / 2 - (baseline - context.measureText('x').actualBoundingBoxAscent / 2)
    })
    // 0 on the Mac; the Linux runner's rasteriser puts the same page 1.1px off.
    expect(Math.abs(off)).toBeLessThanOrEqual(1.5)
  } finally {
    await remove()
  }
})

test('a status mark on My Lists is 20px, and its figures are the 15px role', async ({ page }, info) => {
  const remove = await openList(page, `Mark ${info.testId}`.slice(0, 20))
  await page.goto('/')
  const row = page.locator('.q-home-row', { hasText: `Mark ${info.testId}`.slice(0, 20) })
  expect((await row.locator('.q-status-mark').boundingBox())!.width).toBe(20)
  expect(await style(row.locator('.q-pct'), 'font-size')).toEqual(['15px'])
  await remove()
})

test('an API key’s pill is 124 by 28', async ({ page }) => {
  await open(page)
  // The keys are the desktop app's (`isDesktop()` is whether Tauri's internals exist): a stand-in that answers every stored key with a made-up one.
  await page.evaluate(() => {
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        invoke: async (command: string) => (command === 'plugin:store|load' ? 1 : command === 'plugin:store|get' ? ['x'.repeat(32), true] : null),
        transformCallback: () => 0,
        metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
      },
    })
  })
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const pill = page.locator('.q-key-pill').first()
  await expect(pill).toBeVisible()
  await settled(page)
  const box = (await pill.boundingBox())!
  expect([Math.round(box.width), box.height]).toEqual([124, 28])
})

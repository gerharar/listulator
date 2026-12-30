import { expect, test, type Page } from '@playwright/test'

/** Task 72.1 (M-002, the Header and Popover cards): Moebius in Settings and in the header's skin menu, in both engines. */
const NAMES = ['Deus', 'Stasis', 'Hurlant', 'Blade', 'Cell', 'Derelict', 'Trench', 'Venus', 'Slumber', 'Ochros', 'Nox', 'Altair', 'Barren']

/** Seeds the preferences once, not on every load: a restart must show what the app itself kept. */
async function open(page: Page, stored: Record<string, string> = { theme: 'moebius', moebiusSkin: 'moebius-01' }) {
  await page.addInitScript((values) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    localStorage.setItem('reducedMotion', 'true')
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value)
  }, stored)
  await page.goto('/')
  await expect(page.locator('.q-appheader')).toBeVisible({ timeout: 15_000 })
}

async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.locator('.q-settings').waitFor()
}

const onPage = (page: Page) =>
  page.evaluate(() => ({
    classes: ['theme-moebius', 'mb-dashed', 'ramp-slant', 'ramp-sun'].filter((name) => document.documentElement.classList.contains(name)),
    skin: document.documentElement.getAttribute('data-theme'),
    scheme: getComputedStyle(document.documentElement).colorScheme,
    tape: document.querySelectorAll('.q-tape').length,
  }))

const stored = (page: Page) => page.evaluate(() => ['theme', 'moebiusSkin', 'moebius.tape', 'moebius.dashed', 'moebius.fill'].map((key) => localStorage.getItem(key)))

test('choosing Moebius redraws the open Settings, which stays open, and shows its options and thirteen cards', async ({ page }) => {
  await open(page, { theme: 'quantum', moebiusSkin: 'moebius-03' })
  await openSettings(page)
  await expect(page.getByRole('checkbox', { name: 'Tape up the corners' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Moebius', exact: true }).click()

  expect(await onPage(page)).toMatchObject({ classes: ['theme-moebius', 'mb-dashed'], skin: 'moebius-03' })
  await expect(page.getByRole('checkbox', { name: 'Tape up the corners' })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'Use stylish disabled controls' })).toBeChecked()
  await expect(page.locator('.q-mb-card')).toHaveText(NAMES)
  await expect(page.getByRole('button', { name: 'Hurlant', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Straight', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('the cards are seven to a row, each with 84px of its own art and a window in its own colours', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page)
  await openSettings(page)

  const boxes = await page.locator('.q-mb-card').evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect()).map(({ x, y, width }) => ({ x, y, width })))
  expect(boxes.filter((box) => box.y === boxes[0]!.y)).toHaveLength(7)
  expect(new Set(boxes.map((box) => Math.round(box.width))).size).toBe(1)

  const drawn = await page.locator('.q-mb-art').evaluateAll((arts) =>
    arts.map((art) => ({
      height: art.getBoundingClientRect().height,
      art: getComputedStyle(art).backgroundImage,
      window: getComputedStyle(art.querySelector('.q-mb-win')!).backgroundColor,
    })),
  )
  expect(drawn.map((card) => card.height)).toEqual(NAMES.map(() => 84))
  expect(drawn.map((card) => /s(\d\d)-/.exec(card.art)?.[1])).toEqual(NAMES.map((_, index) => String(index + 1).padStart(2, '0')))
  expect(new Set(drawn.map((card) => card.window)).size).toBeGreaterThan(8)
  const width = await page.evaluate(async () => {
    const image = new Image()
    image.src = /url\("(.*)"\)/.exec(getComputedStyle(document.querySelector('.q-mb-art')!).backgroundImage)![1]!
    await image.decode()
    return image.naturalWidth
  })
  expect(width, 'a small copy, never the full picture').toBe(400)
})

test('a restart keeps the theme, the skin and all three options', async ({ page }) => {
  await open(page)
  await openSettings(page)
  await page.getByRole('button', { name: 'Altair', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Tape up the corners' }).uncheck()
  await page.getByRole('checkbox', { name: 'Use stylish disabled controls' }).uncheck()
  await page.getByRole('button', { name: 'Sun', exact: true }).click()
  await expect.poll(() => stored(page)).toEqual(['moebius', 'moebius-12', 'false', 'false', 'sun'])

  await page.reload()
  await expect(page.locator('.q-appheader')).toBeVisible({ timeout: 15_000 })

  expect(await onPage(page)).toEqual({ classes: ['theme-moebius', 'ramp-sun'], skin: 'moebius-12', scheme: 'light', tape: 0 })
  await openSettings(page)
  await expect(page.getByRole('checkbox', { name: 'Tape up the corners' })).not.toBeChecked()
  await expect(page.getByRole('button', { name: 'Sun', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('the tape goes and comes back on the front window at once', async ({ page }) => {
  await open(page)
  await openSettings(page)
  await expect.poll(async () => (await onPage(page)).tape).toBeGreaterThan(0)

  await page.getByRole('checkbox', { name: 'Tape up the corners' }).uncheck()
  expect((await onPage(page)).tape).toBe(0)
  await page.getByRole('checkbox', { name: 'Tape up the corners' }).check()
  await expect.poll(async () => (await onPage(page)).tape).toBeGreaterThan(0)
})

test('the header’s menu lists the eleven dark skins, a plate B rule and the two light ones, and picks one', async ({ page }) => {
  await open(page)
  const button = page.getByRole('button', { name: 'Skin', exact: true })
  expect((await button.boundingBox())!.width).toBe(54)
  expect((await button.boundingBox())!.height).toBe(36)
  await button.click()

  const menu = page.locator('.q-pop-menu')
  await expect(menu.getByRole('button')).toHaveText(NAMES)
  await expect(menu.getByRole('button', { name: 'Deus', exact: true })).toHaveAttribute('aria-current', 'true')
  const rule = menu.locator('hr')
  const [nox, line, altair] = await Promise.all([menu.getByRole('button', { name: 'Nox' }).boundingBox(), rule.boundingBox(), menu.getByRole('button', { name: 'Altair' }).boundingBox()])
  expect(line!.height).toBe(2)
  expect(line!.y).toBeGreaterThan(nox!.y)
  expect(line!.y).toBeLessThan(altair!.y)
  expect((await menu.getByRole('button', { name: 'Nox' }).boundingBox())!.height).toBe(36)

  await menu.getByRole('button', { name: 'Barren', exact: true }).click()
  await expect.poll(() => onPage(page)).toMatchObject({ skin: 'moebius-13', scheme: 'light' })
  expect((await stored(page))[1]).toBe('moebius-13')
})

test('the menu fits a short window by scrolling, its last row reachable', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 520 })
  await open(page)
  await page.getByRole('button', { name: 'Skin', exact: true }).click()
  const last = page.locator('.q-pop-menu').getByRole('button', { name: 'Barren', exact: true })

  await last.scrollIntoViewIfNeeded()
  await expect(last).toBeInViewport()
  await last.click()
  await expect.poll(async () => (await onPage(page)).skin).toBe('moebius-13')
})

test('a list’s filter and half-typed Add row survive a change to Moebius, of its skin, and back', async ({ page }) => {
  const title = `e2e moebius switch ${test.info().project.name.slice(0, 2)} ${test.info().testId.slice(-10)}`
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: ${title}\ncategory: movie\nitems:\n  - { title: "One", minutes: 30 }\n  - { title: "Two", minutes: 30 }\n` } })
  expect(made.status()).toBe(201)
  const id = (await made.json()).id as string

  try {
    await open(page, { theme: 'quantum', moebiusSkin: 'moebius-01' })
    await page.locator('.q-home-row', { hasText: title }).click()
    const filter = page.getByPlaceholder('Filter items…')
    const half = page.locator('.q-add-item').getByLabel('Title')
    await filter.fill('One')
    await half.fill('Half typed')
    const kept = async () => {
      await expect(filter).toHaveValue('One')
      await expect(half).toHaveValue('Half typed')
    }
    const choose = async (theme: string) => {
      await openSettings(page)
      await page.locator('.q-settings').getByRole('button', { name: theme, exact: true }).click()
      await page.locator('.q-settings').getByRole('button', { name: 'Close', exact: true }).click()
      await expect(page.locator('.q-settings')).toHaveCount(0)
    }

    await choose('Moebius')
    await kept()
    await page.getByRole('button', { name: 'Skin', exact: true }).click()
    await page.locator('.q-pop-menu').getByRole('button', { name: 'Trench', exact: true }).click()
    expect((await onPage(page)).skin).toBe('moebius-07')
    await kept()
    await choose('Quantum')
    // The option’s class stays under another theme, where no rule reads it.
    expect((await onPage(page)).classes).toEqual(['mb-dashed'])
    await kept()
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

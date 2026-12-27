import { expect, test, type Page } from '@playwright/test'

/** Task 71.1 (M-007), in both engines: a window head's halftone ramp and the lettering knocked out of it. */
const TITLE = 'The Complete Adventures of a Very Long Winded Franchise, Its Sequels, Prequels, Spin-offs, Holiday Specials and Everything Else That Was Ever Made of It'
const WORDS = Array.from({ length: 30 }, (_, n) => `word${n}`).join(' ')

async function preferences(page: Page, entries: Record<string, string>) {
  await page.addInitScript((all) => {
    for (const [key, value] of all) localStorage.setItem(key, value)
  }, Object.entries(entries))
}

async function withList(page: Page, run: () => Promise<void>) {
  const title = `${TITLE} ${test.info().testId}`
  const made = await page.request.post('/api/lists/from-file', {
    data: { yaml: `title: "${title}"\ncategory: movie\ndescription: ${WORDS}\nitems:\n  - { title: "One", minutes: 30 }\n  - { title: "Two", minutes: 30 }\n` },
  })
  expect(made.status()).toBe(201)
  const id = (await made.json()).id as string
  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-item').first().waitFor()
    await page.waitForFunction(() => document.getAnimations().length === 0)
    await run()
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
}

const read = (page: Page, selector: string, property: string) =>
  page.locator(selector).first().evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property)

const token = (page: Page, value: string) =>
  page.evaluate((color) => {
    const probe = document.body.appendChild(document.createElement('span'))
    probe.style.color = color
    const found = getComputedStyle(probe).color
    probe.remove()
    return found
  }, value)

test('a list’s head is the ramp in plate A on the window’s ground, with its words knocked out of it', async ({ page }) => {
  await preferences(page, { theme: 'moebius', moebiusSkin: 'moebius-01' })
  await withList(page, async () => {
    const ramp = '.q-list-head .q-ramp'
    expect(await read(page, ramp, 'background-color')).toBe(await token(page, 'var(--mb-plateA)'))
    expect(await read(page, ramp, '-webkit-mask-image')).toContain('halftone-ramp.')
    expect(await read(page, ramp, '-webkit-mask-repeat')).toMatch(/repeat-y|no-repeat repeat/)
    expect(await read(page, '.q-list-head', 'background-color')).toBe(await token(page, 'var(--c-surface-ground)'))

    // The title and the progress line each carry one ground layer under the whole of them; small text its own outline.
    for (const whole of ['.q-list-title', '.q-list-head .q-progress']) {
      expect(await read(page, whole, 'text-shadow'), whole).toContain(await token(page, 'var(--c-surface-ground)'))
      // No filter over text: in Chromium it held a frame for half a second as a long list opened and scrolled.
      expect(await read(page, whole, 'filter'), whole).toBe('none')
    }
    expect(await read(page, '.q-list-head .q-meter', 'box-shadow')).not.toBe('none')
    for (const small of ['.q-list-head .q-kicker', '.q-list-description']) {
      expect(await read(page, small, '-webkit-text-stroke-width'), small).toBe('9px')
      expect(await read(page, small, 'paint-order'), small).toMatch(/^stroke/)
    }
    expect(await read(page, '.q-list-title', '-webkit-text-stroke-width')).toBe('0px')

    // A button standing in the dots has the window's ground under it, at rest and under the pointer.
    const close = page.locator('.q-list-actions .q-icon-btn').last()
    const surface = await token(page, 'var(--c-surface-ground)')
    expect(await read(page, '.q-list-actions .q-icon-btn', 'background-color')).toBe(surface)
    await close.hover()
    expect(await close.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe(surface)
    expect(await close.evaluate((node) => getComputedStyle(node).backgroundImage)).toContain('linear-gradient')
  })
})

test('the other two shapes are the root’s classes, drawn once and not repeated', async ({ page }) => {
  await preferences(page, { theme: 'moebius', moebiusSkin: 'moebius-01' })
  await withList(page, async () => {
    for (const shape of ['slant', 'sun']) {
      await page.evaluate((name) => {
        document.documentElement.classList.remove('ramp-slant', 'ramp-sun')
        document.documentElement.classList.add(`ramp-${name}`)
      }, shape)
      expect(await read(page, '.q-list-head .q-ramp', '-webkit-mask-image')).toContain(`halftone-ramp-${shape}`)
      expect(await read(page, '.q-list-head .q-ramp', '-webkit-mask-repeat')).toContain('no-repeat')
    }
  })
})

test('Quantum’s head has no ramp and no knocked-out words', async ({ page }) => {
  await withList(page, async () => {
    await expect(page.locator('.q-ramp')).toHaveCount(0)
    expect(await read(page, '.q-list-title', 'text-shadow')).toBe('none')
    expect(await read(page, '.q-list-description', '-webkit-text-stroke-width')).toBe('0px')
  })
})

import { readFileSync } from 'node:fs'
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

test('More / Less’s arrow has the words’ ground around it (BL-285)', async ({ page }) => {
  // Narrow enough that the description folds.
  await page.setViewportSize({ width: 800, height: 600 })
  await preferences(page, { theme: 'moebius', moebiusSkin: 'moebius-01' })
  await withList(page, async () => {
    const arrow = page.locator('.q-desc-toggle svg')
    const path = arrow.locator('path, polygon').first()
    const surface = await token(page, 'var(--c-surface-ground)')
    expect(await arrow.evaluate((node) => getComputedStyle(node).overflow)).toBe('visible')
    expect(await path.evaluate((node) => ['stroke', 'stroke-width', 'paint-order'].map((name) => getComputedStyle(node).getPropertyValue(name)))).toEqual([surface, '9px', expect.stringMatching(/^stroke/)])
  })
})

/** How much of a picture of the element is the given colour: the selection is drawn by the engine, and its style cannot be read back in both. */
async function share(page: Page, selector: string, wanted: string) {
  const picture = (await page.locator(selector).first().screenshot()).toString('base64')

  return page.evaluate(
    async ([data, colour]) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!
      context.drawImage(image, 0, 0)
      const pixels = context.getImageData(0, 0, image.width, image.height).data
      const target = colour!.match(/\d+/g)!.map(Number)
      let same = 0
      for (let at = 0; at < pixels.length; at += 4) if (target.slice(0, 3).every((value, c) => Math.abs(pixels[at + c]! - value) <= 6)) same += 1

      return same / (pixels.length / 4)
    },
    [picture, wanted] as const,
  )
}

for (const skin of ['moebius-01', 'moebius-12']) {
  test(`${skin}: selected words in a head are ink on plate A, with no ground painted over the selection (BL-285)`, async ({ page, browserName }) => {
    // A hidden WebKit paints no selection at all; it was looked at in a visible window (DECISIONS, 2026-12-29).
    test.skip(browserName === 'webkit', 'headless WebKit draws no selection')
    await preferences(page, { theme: 'moebius', moebiusSkin: skin })
    await withList(page, async () => {
      for (const words of ['.q-list-title', '.q-list-description']) {
        const plate = await token(page, 'var(--mb-plateA)')
        await page.locator(words).first().evaluate((node) => window.getSelection()!.selectAllChildren(node))
        expect(await share(page, words, plate), words).toBeGreaterThan(0.4)
        await page.evaluate(() => window.getSelection()!.removeAllRanges())
      }
    })
  })
}

test('the selection rule takes the outline off by both names, the second for WebKit (BL-285)', () => {
  const css = readFileSync(new URL('../src/styles/theme/moebius-heads.css', import.meta.url), 'utf8')
  const rule = /html\.theme-moebius ::selection \{[^}]*\}/.exec(css)![0]
  expect(rule).toContain('-webkit-text-stroke-color: transparent;')
  expect(rule).toMatch(/\n {2}stroke-color: transparent;/)
})

// WebKit darkens a fully opaque selection colour on a dark ground, and leaves alone one with some transparency (BL-287, design's M-007).
test('the selection colour is plate A at 99%, so WebKit does not darken it (BL-287)', () => {
  const css = readFileSync(new URL('../src/styles/theme/moebius-heads.css', import.meta.url), 'utf8')
  expect(/html\.theme-moebius ::selection \{[^}]*\}/.exec(css)![0]).toContain('background: color-mix(in srgb, var(--mb-plateA) 99%, transparent);')
})

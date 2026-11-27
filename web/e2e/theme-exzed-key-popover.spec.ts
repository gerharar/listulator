import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * eX-Zed's API-key info popover (57.12q: ST5, D65 answer (b)), on the real screen, in both engines and all six skins. **The popover a key's (?) opens is 560px wide (the board draws 720, which is
 * not one of the Popover card's widths: D65 says 560), a column of 12px gaps in 16px type on 24px lines at weight 400: the source's full name in `ink`, the sentence of what it is used for in
 * `ink`, and the two notes under it (what is missing without a key, where keys are stored) in `ink2`.** The keys live in the desktop app only, so the page stands in for it, as
 * `theme-exzed-keyrows.spec.ts` does. Quantum's 300px popover is as it was.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

async function openKeys(page: Page, theme: 'exzed' | 'quantum', skin: string, width = 1440) {
  await page.setViewportSize({ width, height: 1000 })
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
    } catch {
      return
    }
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: skin }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.evaluate(() => {
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        invoke: async (command: string) => {
          if (command === 'plugin:store|load') return 1
          if (command === 'plugin:store|get') return ['x'.repeat(32), true]
          return null
        },
        transformCallback: () => 0,
        metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
      },
    })
  })
  await page.getByRole('button', { name: q.settings.title, exact: true }).click()
  await page.locator('.q-key-row').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.locator('.q-key-info').first().click()
  await page.locator('.q-key-pop').waitFor()
  await page.waitForTimeout(300)
}

const token = (page: Page, name: string) =>
  page.evaluate((n) => {
    const probe = document.createElement('i')
    probe.style.color = `var(${n})`
    document.body.append(probe)
    const colour = getComputedStyle(probe).color
    probe.remove()

    return colour
  }, name)

for (const skin of SKINS) {
  test(`${skin}: the key popover is 560px, in 16px type on 24px lines 12px apart, the name and what it is used for in ink and the notes in ink2 (ST5)`, async ({ page }) => {
    await openKeys(page, 'exzed', skin)
    const [ink, ink2] = [await token(page, '--zx-ink'), await token(page, '--zx-ink2')]
    const at = await page.evaluate(() => {
      const pop = document.querySelector('.q-pop')!.getBoundingClientRect()
      const column = document.querySelector('.q-key-pop')!
      const style = getComputedStyle(column)
      const parts = [...column.children].map((el) => {
        const s = getComputedStyle(el)

        return { tag: el.tagName.toLowerCase(), dim: el.classList.contains('dim'), size: s.fontSize, weight: s.fontWeight, line: s.lineHeight, colour: s.color, spacing: s.letterSpacing }
      })

      return { width: pop.width, right: pop.right, viewport: window.innerWidth, gap: style.rowGap, display: style.display, direction: style.flexDirection, size: style.fontSize, line: style.lineHeight, parts }
    })

    expect(Math.abs(at.width - 560), `the popover is ${at.width}px`).toBeLessThanOrEqual(0.75)
    expect(at.right, 'inside the window').toBeLessThanOrEqual(at.viewport)
    expect([at.display, at.direction, at.gap], 'a column of 12px gaps').toEqual(['flex', 'column', '12px'])
    expect([at.size, at.line], '16px on 24px lines').toEqual(['16px', '24px'])
    expect(at.parts.length, 'the name, what it is used for, and the two notes').toBe(4)
    for (const part of at.parts) {
      expect([part.size, part.weight, part.line], `${part.tag}: 16px, 400, 24px`).toEqual(['16px', '400', '24px'])
      expect(part.spacing, 'no letter-spacing').toMatch(/^(0px|normal)$/)
    }
    expect(at.parts[0]!.colour, 'the name is ink').toBe(ink)
    expect(at.parts[1]!.colour, 'what it is used for is ink').toBe(ink)
    expect(at.parts[2]!.colour, 'the first note is ink2').toBe(ink2)
    expect(at.parts[3]!.colour, 'the second note is ink2').toBe(ink2)
  })

  test(`${skin}: at the narrowest window the key popover still fits inside it (ST5)`, async ({ page }) => {
    await openKeys(page, 'exzed', skin, 1128)
    const box = await page.locator('.q-pop').evaluate((node) => {
      const r = node.getBoundingClientRect()

      return { left: r.left, right: r.right, viewport: window.innerWidth }
    })

    expect(box.left, 'inside the window, left').toBeGreaterThanOrEqual(0)
    expect(box.right, 'inside the window, right').toBeLessThanOrEqual(box.viewport)
  })
}

test('under Quantum the key popover is the 300px it was', async ({ page }) => {
  await openKeys(page, 'quantum', 'exzed-1d')
  const width = (await page.locator('.q-pop').boundingBox())!.width

  expect(Math.abs(width - 300)).toBeLessThanOrEqual(0.75)
})

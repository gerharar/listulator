import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * Two field parts under eX-Zed, drawn as design's D66 answered (2026-11-29), on the real screens, in both engines and all six skins. **The "CLICK TO EDIT" hint in Import's read-only box (BL-186) is the
 * kicker's style, 16px capitals in `lab`, inside the box, 8px from its top-right corner, on the `paper`, with no box of its own. The key fields' eye (BL-187) is a 32x32 block of `ctl` inside the field,
 * 4px from its top, right and bottom edge (2px inside the border), drawn as design's pixel icons: `show-done`, the eye, while the key is masked (the toggle that shows it), and `hide-done`, the eye with
 * the slash, while it is shown (the toggle that hides it); the highlight on hover.** Quantum is not touched.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

async function seed(page: Page, skin: string) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(
    (entries) => {
      try {
        if (sessionStorage.getItem('__seeded')) return
        sessionStorage.setItem('__seeded', '1')
      } catch {
        return
      }
      for (const [key, value] of entries) localStorage.setItem(key, value)
    },
    Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: skin }),
  )
}

const token = (page: Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name)

/** A colour token as the browser computes it back (`rgb(...)`), so it can be compared with a computed style. */
const asRgb = (page: Page, value: string) =>
  page.evaluate((v) => {
    const probe = document.createElement('span')
    probe.style.color = v
    document.body.append(probe)
    const out = getComputedStyle(probe).color
    probe.remove()

    return out
  }, value)

for (const skin of SKINS) {
  test(`${skin}: "CLICK TO EDIT" in Import's read-only box is a lab kicker on the paper, 8px from the box's top-right corner, with no box of its own (BL-186)`, async ({ page }) => {
    await seed(page, skin)
    await page.goto('/')
    await page.getByRole('button', { name: q.home.newList }).click()
    await page.locator('.q-tile', { hasText: /^Movies/ }).click()
    await page.getByRole('tab', { name: q.createList.importTab }).click()
    await page.locator('.q-import input[type="file"]').setInputFiles({ name: 'drinks.yaml', mimeType: 'text/yaml', buffer: Buffer.from('title: Drinks\ncategory: movie\nitems:\n  - { title: A }\n') })
    const hint = page.locator('.q-import .q-buffer-hint')
    await hint.waitFor()
    await page.evaluate(() => document.fonts.ready)

    const [lab, paper] = await Promise.all([asRgb(page, await token(page, '--zx-lab')), asRgb(page, await token(page, '--zx-paper'))])
    const read = await hint.evaluate((node) => {
      const style = getComputedStyle(node)
      const box = node.getBoundingClientRect()
      const outer = node.closest('.q-buffer')!.getBoundingClientRect()

      return {
        borders: [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth],
        background: style.backgroundColor,
        colour: style.color,
        // `letter-spacing: 0` computes to `normal` in one engine and `0px` in another: both mean none.
        font: [style.fontSize, style.fontWeight, style.lineHeight, style.letterSpacing === 'normal' ? '0px' : style.letterSpacing, style.textTransform],
        right: outer.right - box.right,
        top: box.top - outer.top,
        height: box.height,
      }
    })

    expect(read.borders, 'no box of its own').toEqual(['0px', '0px', '0px', '0px'])
    expect(read.background, 'on the paper').toBe(paper)
    expect(read.colour, 'in lab').toBe(lab)
    expect(read.font, 'the kicker: 16px capitals at weight 400 on a 16px line, no spacing').toEqual(['16px', '400', '16px', '0px', 'uppercase'])
    expect(read.right, '8px from the right edge').toBe(8)
    expect(read.top, '8px from the top').toBe(8)
    expect(read.height, 'one line').toBe(16)
  })

  test(`${skin}: a key field's eye is a 32x32 ctl block 4px in, show-done while the key is masked and hide-done while it is shown, the highlight on hover (BL-187)`, async ({ page }) => {
    await seed(page, skin)
    await page.goto('/')
    await page.locator('.q-home-row').first().waitFor()
    // The keys live in the desktop app only: the same stand-in as `theme-exzed-keyrows.spec.ts`.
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
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.locator('.q-key-row').first().waitFor()
    await page.evaluate(() => document.fonts.ready)

    const field = page.locator('.q-key').first()
    const eye = field.locator('button')
    const [ctl, acc, accInk] = await Promise.all(['--zx-ctl', '--zx-acc', '--zx-acc-ink'].map(async (name) => asRgb(page, await token(page, name))))
    const read = () =>
      eye.evaluate((node) => {
        const box = node.getBoundingClientRect()
        const outer = node.parentElement!.getBoundingClientRect()
        const style = getComputedStyle(node)

        return {
          size: [box.width, box.height],
          inset: [box.top - outer.top, outer.right - box.right, outer.bottom - box.bottom],
          colour: style.color,
          background: style.backgroundColor,
          icon: node.querySelector('svg')?.getAttribute('data-pixel-icon') ?? null,
          input: (node.parentElement!.querySelector('input') as HTMLInputElement).type,
        }
      })

    await page.mouse.move(0, 0)
    const masked = await read()
    expect(masked.input, 'the key is masked').toBe('password')
    expect(masked.icon, 'the toggle that shows it is the eye').toBe('show-done')
    expect(masked.size, '32x32').toEqual([32, 32])
    expect(masked.inset, '4px from the field’s top, right and bottom edge').toEqual([4, 4, 4])
    expect(masked.colour, 'ctl at rest').toBe(ctl)
    expect(masked.background, 'no fill at rest').toBe('rgba(0, 0, 0, 0)')

    await eye.hover()
    const hovered = await read()
    expect(hovered.background, 'the highlight on hover').toBe(acc)
    expect(hovered.colour, 'in acc-ink').toBe(accInk)

    await eye.click()
    await page.mouse.move(0, 0)
    const shown = await read()
    expect(shown.input, 'the key is shown').toBe('text')
    expect(shown.icon, 'the toggle that hides it is the eye with the slash').toBe('hide-done')
    expect(shown.size, 'still 32x32').toEqual([32, 32])
  })
}

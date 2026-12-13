import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { read, drawnUnderExzed } from './cssGuard.js'

/**
 * eX-Zed's notices (51.10, X-007), `styles/theme/exzed-notices.css`: under `html.theme-exzed` only, in the skin's roles only, the Toast and Banner cards' sizes (2px borders, 16px type on 24px lines, the 52px toast,
 * the 24px banner buttons, 8px and 16px gaps), the toast's one FLASH step (320ms, `steps(1)`, once, off under reduced motion), and no shadow, alpha, radius, opacity, filter or fill of its own (the toast's ring is
 * `--e-toast`).
 */
const FILE = 'styles/theme/exzed-notices.css'
const exists = existsSync(join(import.meta.dirname, 'exzed-notices.css'))
const css = exists ? read(FILE) : ''
const rules = (): [string, string][] => [...css.matchAll(/([^{}@]+){([^{}]*)}/g)].map((m) => [m[1]!.trim(), m[2]!])
const body = (selector: string) => rules().filter(([list]) => list.split(',').some((part) => part.trim() === selector)).map(([, declarations]) => declarations).join('')

describe('eX-Zed’s notices', () => {
  it('is a stylesheet main.tsx imports after the popovers', () => {
    expect(exists).toBe(true)
    const main = readFileSync(join(import.meta.dirname, '..', '..', 'main.tsx'), 'utf8')
    expect(main).toMatch(/import '\.\/styles\/theme\/exzed-notices\.css'/)
    expect(main.indexOf('exzed-notices.css')).toBeGreaterThan(main.indexOf('exzed-popover.css'))
  })

  it('applies to eX-Zed only', () => {
    const selectors = rules()
      .filter(([list]) => !/^\d+%$/.test(list))
      .flatMap(([list]) => list.split(',').map((s) => s.trim()))
    expect(selectors.length).toBeGreaterThan(15)
    for (const selector of selectors) expect(selector, selector).toMatch(/^html\.theme-exzed\b/)
  })

  it('has no shadow, alpha, radius, opacity, filter or literal colour of its own, and only the cards’ sizes', () => {
    expect(css).not.toMatch(/box-shadow|border-radius|opacity\s*:|[;{\s]filter\s*:|rgba?\(|hsla?\(|color-mix|#[0-9a-f]{3,8}\b/i)
    for (const [, size] of css.matchAll(/(\d+)px/g)) expect(['0', '2', '4', '8', '16', '24', '52']).toContain(size)
  })

  it('draws the toast: a 2px frame-hi border on paper, 16px ink on 24px lines, 16px gaps, 52px high, 4px 4px 4px 16px', () => {
    expect(body('html.theme-exzed .q-toast')).toMatch(/gap:\s*16px;\s*min-height:\s*52px;\s*padding:\s*4px 4px 4px 16px;\s*border:\s*2px solid var\(--zx-frame-hi\);[^}]*line-height:\s*24px;/)
    expect(drawnUnderExzed(".q-toast", 'background')).toBe('var(--zx-paper)')
    expect(drawnUnderExzed(".q-toast", 'color')).toBe('var(--zx-ink)')
    expect(body('html.theme-exzed .q-toast:not(:has(.q-btn))')).toMatch(/padding-right:\s*16px;/)
  })

  it('flashes the toast once, in 320ms with one step, and not under reduced motion', () => {
    expect(body('html.theme-exzed .q-toast.fixed')).toMatch(/animation:\s*zx-toast-flash 320ms steps\(1\) 1;/)
    expect(body('html.theme-exzed .q-toast.fixed .q-btn')).toMatch(/animation:\s*zx-toast-flash-ink 320ms steps\(1\) 1;/)
    expect(css).toMatch(/html\.theme-exzed\[data-reduced\] \.q-toast\.fixed,\s*html\.theme-exzed\[data-reduced\] \.q-toast\.fixed \.q-btn\s*{\s*animation:\s*none;/)
    expect(css).toMatch(/@keyframes zx-toast-flash\s*{\s*0%\s*{\s*background-color:\s*var\(--zx-acc\);\s*color:\s*var\(--zx-acc-ink\);/)
  })

  it('draws the Banner with an info-line border on the paper (it sits over the skin’s art, 51.13), and its buttons the card’s 24px', () => {
    expect(body('html.theme-exzed .q-banner')).toMatch(/padding:\s*2px 2px 2px 16px;\s*border:\s*2px solid var\(--zx-info-line\);/)
    expect(drawnUnderExzed(".q-banner", 'background')).toBe('var(--zx-paper)')
    expect(body('html.theme-exzed .q-banner .q-btn')).toMatch(/height:\s*24px;\s*padding:\s*0 8px;/)
    expect(body('html.theme-exzed .q-banner-actions')).toMatch(/gap:\s*8px;/)
  })

  it('draws the strip and the block with a 2px frame border on the paper (the art stops behind them, D43, as behind a banner); neither is red', () => {
    expect(body('html.theme-exzed .q-error-strip')).toMatch(/border:\s*2px solid var\(--zx-frame\);/)
    expect(drawnUnderExzed(".q-error-strip", 'background')).toBe('var(--zx-paper)')
    expect(body('html.theme-exzed .q-error-block')).toMatch(/gap:\s*8px;\s*padding:\s*16px;\s*border:\s*2px solid var\(--zx-frame\);/)
    expect(drawnUnderExzed(".q-error-block", 'background')).toBe('var(--zx-paper)')
    expect(drawnUnderExzed(".q-error-block p", 'color')).toBe('var(--zx-ink2)')
    expect(css).not.toMatch(/--zx-danger/)
  })

  it('draws the narrow-window notice filled (D49): info ground, chip-ink text, a border of the ground’s own colour (none to see, the box stays 32px), its buttons bracketed in chip-ink and a chip-ink block with info text on hover', () => {
    expect(body('html.theme-exzed .q-banner.q-banner-narrow')).toMatch(/border-color:\s*var\(--zx-info\);\s*background:\s*var\(--zx-info\);\s*color:\s*var\(--zx-chip-ink\);/)
    expect(body('html.theme-exzed .q-banner-narrow .q-btn:not(.primary):not(.danger)')).toMatch(/color:\s*var\(--zx-chip-ink\);/)
    expect(body('html.theme-exzed .q-banner-narrow .q-btn:not(.primary):not(.danger):where(:not(:disabled)):hover')).toMatch(/background:\s*var\(--zx-chip-ink\);\s*border-color:\s*var\(--zx-chip-ink\);\s*color:\s*var\(--zx-info\);/)
  })

  it('draws Embiggen as the primary on the cyan (D53): a solid chip-ink block with info text, white block and black text on hover; and a 2px chip-ink focus outline, only inside this banner', () => {
    expect(body('html.theme-exzed .q-banner-narrow .q-btn.primary')).toMatch(/background:\s*var\(--zx-chip-ink\);\s*border-color:\s*var\(--zx-chip-ink\);\s*color:\s*var\(--zx-info\);/)
    expect(body('html.theme-exzed .q-banner-narrow .q-btn.primary:where(:not(:disabled)):hover')).toMatch(/background:\s*var\(--zx-pri-hv\);\s*border-color:\s*var\(--zx-pri-hv-line\);\s*color:\s*var\(--zx-pri-hv-ink\);/)
    expect(body('html.theme-exzed .q-banner-narrow :focus-visible')).toMatch(/outline:\s*2px solid var\(--zx-chip-ink\);\s*outline-offset:\s*2px;/)
  })

  it('comes in with one FLASH step: 320ms, `steps(1)`, once, inverse (chip-ink ground, info text), and not under reduced motion; only this banner is filled', () => {
    expect(body('html.theme-exzed .q-banner.q-banner-narrow')).toMatch(/animation:\s*zx-narrow-flash 320ms steps\(1\) 1;/)
    expect(body('html.theme-exzed .q-banner-narrow .q-btn')).toMatch(/animation:\s*zx-narrow-flash-ink 320ms steps\(1\) 1;/)
    expect(css).toMatch(/html\.theme-exzed\[data-reduced\] \.q-banner-narrow,\s*html\.theme-exzed\[data-reduced\] \.q-banner-narrow \.q-btn\s*{\s*animation:\s*none;/)
    expect(css).toMatch(/@keyframes zx-narrow-flash\s*{\s*0%\s*{\s*background-color:\s*var\(--zx-chip-ink\);\s*color:\s*var\(--zx-info\);/)
    expect(drawnUnderExzed(".q-banner", 'background')).toBe('var(--zx-paper)')
  })
})

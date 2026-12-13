import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { read } from './cssGuard.js'

/**
 * eX-Zed's titles, window heads and wordmarks (51.1b, X-007), `styles/theme/exzed-titles.css`: the six screen titles, a list's name,
 * a sheet's title and the Preview's as `t-title` (24px, the three-band gradient since 59.2, X-018), the card's head gutters and inset rule, the wordmark at 24 and 32px with LIST on the skin's block. Under
 * `html.theme-exzed` only, in the skin's roles only, with none of the things eX-Zed has no use for (design, X-004), and with no size but the type scale (16, 24, 32) and the grid (the gradient's bands are the font's pixel rows).
 */
const FILE = 'styles/theme/exzed-titles.css'
const exists = existsSync(join(import.meta.dirname, 'exzed-titles.css'))
const css = exists ? read(FILE) : ''
const rules = (): [string, string][] => [...css.matchAll(/([^{}]+){([^{}]*)}/g)].map((m) => [m[1]!.trim(), m[2]!])
const body = (selector: string) => rules().find(([list]) => list.split(',').map((s) => s.trim()).includes(selector))?.[1] ?? ''

describe('eX-Zed’s titles', () => {
  it('is a stylesheet main.tsx imports after the foundation', () => {
    expect(exists).toBe(true)
    const main = readFileSync(join(import.meta.dirname, '..', '..', 'main.tsx'), 'utf8')
    expect(main).toMatch(/import '\.\/styles\/theme\/exzed-titles\.css'/)
    expect(main.indexOf('exzed-titles.css')).toBeGreaterThan(main.indexOf('exzed-components.css'))
  })

  it('applies to eX-Zed only', () => {
    const selectors = rules().flatMap(([list]) => list.split(',').map((s) => s.trim()))
    expect(selectors.length).toBeGreaterThan(10)
    for (const selector of selectors) expect(selector, selector).toMatch(/^html\.theme-exzed\b/)
  })

  it('has the title gradient as tokens: the bands on the font’s pixel rows of a 24px line (2/3/3 of 8: 6px and 15px; a subtitle’s 8px and 14px), 3/2/3 on 1L Lotus (X-018)', () => {
    const root = body('html.theme-exzed')
    expect(root).toMatch(/--title-band-1:\s*6px;/)
    expect(root).toMatch(/--title-band-2:\s*15px;/)
    expect(root).toMatch(/--subtitle-band-1:\s*8px;/)
    expect(root).toMatch(/--subtitle-band-2:\s*14px;/)
    expect(root).toMatch(/--title-fill:\s*linear-gradient\(var\(--zx-t1\) 0 var\(--title-band-1\),\s*var\(--zx-t2\) var\(--title-band-1\) var\(--title-band-2\),\s*var\(--zx-t3\) var\(--title-band-2\) 24px\) 0 0 \/ 100% 24px repeat-y;/)
    expect(root).toMatch(/--subtitle-fill:\s*linear-gradient\(var\(--zx-t1\) 0 var\(--subtitle-band-1\),\s*var\(--zx-t2\) var\(--subtitle-band-1\) var\(--subtitle-band-2\),\s*var\(--zx-t3\) var\(--subtitle-band-2\) 24px\) 0 0 \/ 100% 24px repeat-y;/)
    // On a 16px box the same fill moves up 4px, so its bands fall on the glyph's rows as on a 24px line.
    expect(root).toMatch(/--subtitle-fill-box:[^;]*24px\) 0 -4px \/ 100% 24px repeat-y;/)

    const lotus = body("html.theme-exzed[data-theme='exzed-1l']")
    expect(lotus).toMatch(/--title-band-1:\s*9px;/)
    expect(lotus).toMatch(/--subtitle-band-1:\s*10px;/)
  })

  it('draws the six screen titles with the gradient clipped to the letters; their type is the `t-title` role (24px on 24px, since 59.2), no rule of their own', () => {
    for (const selector of ['.q-home-title', '.q-picker-title', '.q-create-title', '.q-vb-title', '.q-settings-title', '.q-about-title']) {
      const rule = body(`html.theme-exzed ${selector}`)
      expect(rule, selector).not.toMatch(/font-size|line-height|font-weight|letter-spacing/)
      expect(rule, selector).toMatch(/background:\s*var\(--title-fill\);/)
      expect(rule, selector).toMatch(/-webkit-background-clip:\s*text;/)
      expect(rule, selector).toMatch(/background-clip:\s*text;/)
      expect(rule, selector).toMatch(/color:\s*transparent;/)
    }
  })

  it('draws a sheet’s title and the Preview’s with the same gradient, in the role’s 24px (the sheet’s grew from 16px, D50 superseded by X-018)', () => {
    for (const selector of ['.q-sheet-title', '.q-preview-title']) {
      const rule = body(`html.theme-exzed ${selector}`)
      expect(rule, selector).not.toMatch(/font-size|line-height|font-weight|letter-spacing/)
      expect(rule, selector).toMatch(/background:\s*var\(--title-fill\);/)
      expect(rule, selector).toMatch(/background-clip:\s*text;/)
      expect(rule, selector).toMatch(/color:\s*transparent;/)
    }
  })

  it('leaves a list’s name to the header’s paper cells: the gradient is the first background layer, the paper the second (exzed-art.css), and this file has no rule for it', () => {
    expect(body('html.theme-exzed .q-list-title')).toBe('')
    const art = read('styles/theme/exzed-art.css')
    expect(art).toMatch(/\.q-list-head \.q-list-title \.q-run \{[^}]*background:\s*var\(--title-fill\),\s*var\(--zx-paper\);[^}]*background-clip:\s*text,\s*border-box;[^}]*color:\s*transparent;/)
  })

  it('gives the gradient to the list’s name only: the description’s runs in the same head are body text on the paper cell, with no fill and their own colour (Checkpoint K found them filled)', () => {
    const art = read('styles/theme/exzed-art.css')
    // The rule every run of the head shares is the paper cell alone; the fill is the name's rule above.
    const shared = /\.q-list-head \.q-run \{([^}]*)\}/.exec(art)?.[1] ?? ''
    expect(shared).toMatch(/background:\s*var\(--zx-paper\);/)
    expect(shared).not.toMatch(/title-fill|background-clip|color:/)
  })

  it('gives the heads the card’s gutters (24px above and at the sides, 16px below) and the 2px `frame` rule 24px in from each side', () => {
    expect(body('html.theme-exzed .q-picker-head')).toMatch(/padding:\s*24px 24px 16px;/)
    expect(body('html.theme-exzed .q-picker-head')).toMatch(/border-bottom:\s*0;/)
    expect(body('html.theme-exzed .q-settings-head::after')).toMatch(/left:\s*24px;[\s\S]*right:\s*24px;[\s\S]*height:\s*2px;[\s\S]*background:\s*var\(--zx-frame\);/)
    expect(body('html.theme-exzed .q-create-head')).toMatch(/padding:\s*24px 24px 0;/)
    // D57 (57.7): the New List body has the head's 24px gutters (Quantum's 22px 26px is not on the theme's 8px steps).
    expect(body('html.theme-exzed .q-create-body')).toMatch(/padding:\s*24px;/)
  })

  it('draws the wordmark at 24px (32px as `lg`) with LIST on the skin’s block in the skin’s ink', () => {
    expect(body('html.theme-exzed .q-wordmark')).toMatch(/font-size:\s*24px;[\s\S]*line-height:\s*24px;/)
    expect(body('html.theme-exzed .q-wordmark.lg')).toMatch(/font-size:\s*32px;[\s\S]*line-height:\s*32px;/)
    expect(body('html.theme-exzed .q-wordmark > b')).toMatch(/background:\s*var\(--zx-skin\);[\s\S]*color:\s*var\(--zx-skin-ink\);/)
  })

  it('uses no shadow, alpha, radius, opacity, filter or literal colour, and only the type scale and the grid’s sizes', () => {
    expect(css).not.toMatch(/box-shadow|text-shadow|border-radius|opacity|filter|rgba?\(|hsla?\(|color-mix|#[0-9a-f]{3,8}\b/i)
    const withoutBands = css.replace(/^\s*--[\w-]*(band|fill)[\w-]*:[^;]*;/gm, '')
    for (const [, size] of withoutBands.matchAll(/(\d+)px/g)) expect(['0', '2', '4', '8', '16', '24', '32']).toContain(size)
  })
})

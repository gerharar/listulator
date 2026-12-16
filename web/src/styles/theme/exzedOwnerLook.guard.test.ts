import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { read, drawnUnderExzed } from './cssGuard.js'

/**
 * What the owner found at his first look at eX-Zed (51.13, X-007), `styles/theme/exzed-owner-look.css`: under `html.theme-exzed` only, in the skin's roles only, no shadow, alpha, radius, opacity, filter or
 * literal colour of its own, and every hover on a control that can be disabled keeps `:where(:not(:disabled))`.
 */
const FILE = 'styles/theme/exzed-owner-look.css'
const exists = existsSync(join(import.meta.dirname, 'exzed-owner-look.css'))
const css = exists ? read(FILE) : ''
const rules = (): [string, string][] => [...css.matchAll(/([^{}@]+){([^{}]*)}/g)].map((m) => [m[1]!.trim(), m[2]!])
const body = (selector: string) => rules().filter(([list]) => list.split(',').some((part) => part.trim() === selector)).map(([, declarations]) => declarations).join('')

describe('eX-Zed’s fixes from the owner’s first look', () => {
  it('is a stylesheet main.tsx imports after the skins’ art', () => {
    expect(exists).toBe(true)
    const main = readFileSync(join(import.meta.dirname, '..', '..', 'main.tsx'), 'utf8')
    expect(main).toMatch(/import '\.\/styles\/theme\/exzed-owner-look\.css'/)
    expect(main.indexOf('exzed-owner-look.css')).toBeGreaterThan(main.indexOf('exzed-art.css'))
  })

  it('applies to eX-Zed only', () => {
    const selectors = rules().flatMap(([list]) => list.split(',').map((s) => s.trim()))
    expect(selectors.length).toBeGreaterThan(10)
    for (const selector of selectors) expect(selector, selector).toMatch(/^html\.theme-exzed\b/)
  })

  it('has no shadow, alpha, radius, opacity, filter or literal colour of its own', () => {
    expect(css).not.toMatch(/border-radius|opacity\s*:|[;{\s]filter\s*:|rgba?\(|hsla?\(|color-mix|#[0-9a-f]{3,8}\b/i)
    // The one shadow: the gap a pressed tool takes (a selection, X-022).
    for (const [, value] of css.matchAll(/box-shadow:\s*([^;]+);/g)) expect(value).toBe('var(--e-selected-gap)')
  })

  it('keeps `:where(:not(:disabled))` on every hover of a control that can be disabled', () => {
    for (const [list] of rules()) {
      for (const selector of list.split(',').map((s) => s.trim())) {
        if (selector.includes(':hover') && !selector.includes(':not(:hover)')) expect(selector, selector).toContain(':where(:not(:disabled))')
      }
    }
  })

  it('makes the skin button’s caret follow the button, so it is not grey on the lit yellow', () => {
    expect(body('html.theme-exzed .q-skin-caret')).toMatch(/color:\s*inherit;/)
  })

  it('draws Hide Done and Fold All as chips: hover is the dim block, and Hide Done picked is the highlight', () => {
    expect(body('html.theme-exzed .q-hide-done:where(:not(:disabled)):hover')).toMatch(/background:\s*var\(--zx-dim-bg\);\s*border-color:\s*var\(--zx-dim-bg\);\s*color:\s*var\(--zx-dim-ink\);/)
    expect(body('html.theme-exzed .q-fold:where(:not(:disabled)):hover')).toMatch(/background:\s*var\(--zx-dim-bg\);/)
    expect(body("html.theme-exzed .q-hide-done[aria-pressed='true']")).toMatch(/background:\s*var\(--zx-hl-bg\);\s*border-color:\s*var\(--zx-hl-bg\);\s*color:\s*var\(--zx-hl-ink\);/)
  })

  it('lights the Tired Boss options and the example cards with the highlight', () => {
    for (const selector of ['html.theme-exzed .q-tired-picker .option:where(:not(:disabled)):hover', 'html.theme-exzed .q-vault-card:where(:not(:disabled)):hover']) {
      const bare = selector.replace(/^html\.theme-exzed /, '')
      expect(drawnUnderExzed(bare, 'background'), selector).toBe('var(--zx-acc)')
      expect(drawnUnderExzed(bare, 'border-color'), selector).toBe('var(--zx-acc)')
      expect(drawnUnderExzed(bare, 'color'), selector).toBe('var(--zx-acc-ink)')
    }
  })

  it('needs no Lotus rule for a focused field’s border: since design’s tokens of 2026-12-10 (X-021) the accent is bright blue, not the frame’s own black, so the general rule shows', () => {
    expect(css).not.toMatch(/\.q-filter-input:focus[^{]*\{[^}]*pri-hv-line/)
    expect(css).not.toMatch(/exzed-1[abcde]/)
    const tokens = readFileSync(join(import.meta.dirname, 'exzed-tokens.css'), 'utf8')
    const lotus = /html\[data-theme="exzed-1l"\][^{]*\{([^}]*)\}/.exec(tokens)![1]!
    const role = (name: string) => new RegExp(`--zx-${name}:\\s*([^;]+);`).exec(lotus)![1]!.trim()
    expect(role('acc')).not.toBe(role('frame'))
  })

  it('draws a control at rest in `ctl`, not the secondary grey (design’s D47): Hide Done, Fold All, About’s chevron', () => {
    expect(body('html.theme-exzed .q-hide-done')).toMatch(/color:\s*var\(--zx-ctl\);/)
    expect(body('html.theme-exzed .q-fold')).toMatch(/color:\s*var\(--zx-ctl\);/)
    expect(body('html.theme-exzed .q-about-chevron')).toMatch(/color:\s*var\(--zx-ctl\);/)
  })

  it('gives a tile’s source line the category colour on Lotus alone, and not under the pointer', () => {
    expect(body("html.theme-exzed[data-theme='exzed-1l'] .q-tile:not(:hover) .q-tile-src")).toMatch(/color:\s*var\(--zx-ink\);/)
  })

  it('makes the toast as wide as its sentence, to the window less 16px a side, so a short sentence is one line', () => {
    expect(body('html.theme-exzed .q-toast.fixed')).toMatch(/width:\s*max-content;\s*max-width:\s*min\(620px, calc\(100vw - 32px\)\);/)
  })

  it('makes the list menu as wide as its longest row, at least the card’s 240px and at most 400px (D45)', () => {
    expect(body('html.theme-exzed .q-pop.w240:has(.q-kicker + .q-pop-menu)')).toMatch(/width:\s*max-content;\s*min-width:\s*240px;\s*max-width:\s*400px;/)
  })

  it('lets a list-menu row longer than the cap wrap inside its highlight, one line staying the 40px it was (D45)', () => {
    expect(body('html.theme-exzed .q-pop.w240:has(.q-kicker + .q-pop-menu) .q-pop-menu .q-btn')).toMatch(/height:\s*auto;\s*min-height:\s*40px;\s*padding-block:\s*6px;\s*white-space:\s*normal;/)
  })

  it('keeps a name on one line, cut with an ellipsis, while Surprise Me’s dials spin', () => {
    expect(body('html.theme-exzed .q-reel:has(.q-digit.ticking) .q-reel-name > span')).toMatch(/overflow:\s*hidden;\s*text-overflow:\s*ellipsis;\s*white-space:\s*nowrap;/)
  })
})

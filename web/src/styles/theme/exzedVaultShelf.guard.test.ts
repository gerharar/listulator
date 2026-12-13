import { describe, expect, it } from 'vitest'
import { declarations, read, drawnUnderExzed } from './cssGuard.js'

/**
 * eX-Zed's List Vault section (57.15b, design's X-014 and the VaultShelf card), read at the source: the sizes of each part of the section, that every rule is under `html.theme-exzed` (Quantum
 * is as it was), that no rule borrows a `var()` fallback (`exzed.css` rule 12), and that `exzed-type.css` no longer sets the heading and the description (its kicker and prose rules would fight
 * these). What a browser makes of them, in six skins and both engines, is `e2e/theme-exzed-vault-shelf.spec.ts`.
 */
const FILE = 'styles/theme/exzed-vault-shelf.css'
const css = declarations(read(FILE))
const rule = (selector: string) => Object.fromEntries(css.filter((d) => d.selector.split(',').map((part) => part.trim()).includes(`html.theme-exzed ${selector}`)).map((d) => [d.property, d.value]))

describe('the List Vault section, eX-Zed (X-014)', () => {
  it('opens with a 2px frame rule 32px under the tiles and 24px of space after it', () => {
    expect(rule('.q-vault')).toEqual({ 'margin-top': '32px', 'padding-top': '24px', 'border-top': '2px solid var(--zx-frame)' })
  })

  it('has a heading that is the subtitle role (59.5, X-018: 16px on a 24px line, one weight, the subtitle fill): no size, weight or colour of its own, no capitals, no spacing', () => {
    // The tracking and the 24px line are the role's (the subtitle's tracking is 0 here, its line 24px: design's X-027 keeps that line for good).
    expect(rule('.q-vault-label')).toEqual({ 'text-transform': 'none' })
  })

  it('has a description of 16px on 24px in ink2, 16px under the heading, with no width cap (D67: H-021 holds in every theme)', () => {
    expect(rule('.q-vault-line')).toEqual({ 'margin-top': '16px' })
    expect(drawnUnderExzed(".q-vault-line", 'color')).toBe('var(--zx-ink2)')
  })

  it('has a lane 16px under the description with 8px between its buttons', () => {
    expect(rule('.q-vault-actions')).toEqual({ gap: '8px', 'margin-top': '16px' })
  })

  it('has a caption 24px under the lane of 16px on 24px in ink2, not italic', () => {
    expect(rule('.q-vault-caption')).toEqual({ 'margin-top': '24px', 'font-style': 'normal', color: 'var(--zx-ink2)' })
  })

  it('has the cards 8px under the caption in columns of at least 360px with 16px gaps', () => {
    expect(rule('.q-vault-cards')).toEqual({ 'grid-template-columns': 'repeat(auto-fit, minmax(360px, 1fr))', gap: '16px', 'margin-top': '8px' })
  })

  it('draws a card as a 2px frame box with 8px between its lines, its title and line at 16px on 24px, weight 400', () => {
    expect(rule('.q-vault-card')).toEqual({ gap: '8px', border: '2px solid var(--zx-frame)' })
    // The title is `t-heading` since 59.2 (16px, 24px line, weight 400 from the role): no rule of its own. The line keeps its 16px on 24px at weight 400.
    expect(rule('.q-vault-title')).toEqual({})
  })

  it('keeps every rule under html.theme-exzed and borrows no var() fallback', () => {
    const selectors = [...read(FILE).matchAll(/([^{}]+){[^{}]*}/g)].flatMap((m) => m[1]!.split(',').map((s) => s.trim()))
    expect(selectors.length).toBeGreaterThan(6)
    for (const selector of selectors) expect(selector, selector).toMatch(/^html\.theme-exzed\b/)
    expect(read(FILE)).not.toMatch(/var\(--[\w-]+\s*,/)
  })

  it('leaves the heading and the description to this file, not to the type sweep’s kicker and prose rules', () => {
    expect(read('styles/theme/exzed-type.css')).not.toMatch(/\.q-vault-(label|line)\b/)
  })
})

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { declarations } from '../../../styles/theme/cssGuard.js'

// jsdom applies no stylesheet, so the rules are read from the file itself (as `Home.scrim.test.ts` does). H-033's measures (designed 2026-11-23): a 2px `rule` across the card's inner
// width 28px under the tiles and 20px of space after it; the heading 700 / 20px / 1.1 in `ink`; the description 8px under it and uncapped (H-021, answered 2026-11-29: the 720px was design's mistake); the lane 14px under the description and
// wrapping; the caption 22px under the lane and 8px above the cards, 13px / 1.45 in `ink3`.
const css = declarations(readFileSync(join(import.meta.dirname, 'VaultShelf.css'), 'utf8'))
const of = (selector: string) => Object.fromEntries(css.filter((d) => d.selector === selector).map((d) => [d.property, d.value]))

describe('the List Vault section (H-033), Quantum', () => {
  it('starts with a 2px rule 28px under the tiles and 20px of space after it', () => {
    const section = of('.q-vault')

    expect(section['margin-top']).toBe('28px')
    expect(section['padding-top']).toBe('20px')
    expect(section['border-top']).toBe('2px solid var(--c-rule-line)')
  })

  it('has a heading of the subtitle role (700 / 19px / 1.2, -0.012em: 59.5) in ink, and not the kicker’s capitals', () => {
    const heading = of('.q-vault-label')

    expect(heading['font']).toBe('var(--type-subtitle) var(--font-title)')
    expect(heading['letter-spacing']).toBe('var(--type-subtitle-tracking)')
    expect(heading['color']).toBe('var(--c-title-ink)')
    expect(heading['text-transform']).toBeUndefined()
    expect(heading['margin']).toBe('0')
  })

  it('puts the description 8px under the heading, with no width cap (it runs to the card’s padding, H-021)', () => {
    expect(of('.q-vault-line')['margin']).toBe('8px 0 0')
    expect(of('.q-vault-line')['max-width']).toBeUndefined()
  })

  it('gives the buttons a lane of their own, 14px under the description, 10px apart, wrapping, left-aligned', () => {
    const lane = of('.q-vault-actions')

    expect(lane['display']).toBe('flex')
    expect(lane['flex-wrap']).toBe('wrap')
    expect(lane['gap']).toBe('10px')
    expect(lane['margin-top']).toBe('14px')
    expect(lane['justify-content']).toBeUndefined()
    expect(css.some((d) => d.selector === '.q-vault-head')).toBe(false)
  })

  it('has a caption in the small role (12px / 1.4 since H-038, was 13px / 1.45) in ink3, 22px under the lane', () => {
    const caption = of('.q-vault-caption')

    expect(caption['font']).toBe('var(--type-small) var(--font-sans)')
    expect(caption['color']).toBe('var(--c-label-ink)')
    expect(caption['margin']).toBe('22px 0 0')
  })

  it('has the cards 8px under the caption', () => {
    expect(of('.q-vault-cards')['margin-top']).toBe('8px')
  })
})

import { describe, expect, it } from 'vitest'
import { contrastRatio, customProperties, read } from './cssGuard.js'

/**
 * Contrast of Moebius's thirteen skins (70.1, design's M-003 and the README's "Contrast"), over the generated `moebius-tokens.css`: text 4.5:1 on its
 * ground, a line or a mark 3:1. Five pairs on the two light skins miss and are accepted by the owner as drawn (2026-11-21); they are named here with
 * the ratio, and the list fails the other way too, so a colour that moves is read again.
 */
const TEXT = 4.5
const MARK = 3

/** [foreground, background, floor], by the names of the skin's colours. */
const PAIRS: readonly [string, string, number][] = [
  ...['ground', 'ground2', 'pulse'].flatMap((ground): [string, string, number][] => [
    ['text', ground, TEXT],
    ['text2', ground, TEXT],
  ]),
  ['text3', 'ground', TEXT],
  ['text3', 'ground2', TEXT],
  // Plate B: one rule for every skin (the owner, 2026-12-23).
  ['plateB', 'ground', MARK],
  ['plateB', 'ground2', MARK],
  ['plateB', 'hover', MARK],
  ['onB', 'plateB', TEXT],
  // The paper header, the primary button, the New chip, the Delete button.
  ['ink', 'paper', TEXT],
  ['ink', 'plateA', TEXT],
  ['ground', 'text2', TEXT],
  ['ink', 'danger', TEXT],
  // The focus ring, the drop line, the stripe, a bar's fill.
  ['plateA', 'ground', MARK],
  ['plateA', 'ground2', MARK],
]

/** Altair is skin 12, Barren 13. */
const ACCEPTED: Record<string, number> = {
  'moebius-12 plateA on ground': 2.19,
  'moebius-13 plateA on ground': 2.49,
  'moebius-12 plateA on ground2': 1.83,
  'moebius-13 plateA on ground2': 2.12,
  'moebius-12 ink on danger': 4.38,
}

const css = read('styles/theme/moebius-tokens.css')
const SKINS = Array.from({ length: 13 }, (_, i) => `moebius-${String(i + 1).padStart(2, '0')}`)
const danger = customProperties(css).get('--mb-danger')![0]!

function colour(skin: string, name: string): string {
  if (name === 'danger') return danger
  const block = new RegExp(`html \\[data-theme="${skin}"\\] \\{[^}]*\\}`).exec(css)![0]
  const value = customProperties(block).get(`--mb-${name}`)![0]!
  const alias = /^var\(--mb-([\w-]+)\)$/.exec(value)?.[1]

  return alias ? colour(skin, alias) : value
}

describe('Moebius’s contrast (M-003)', () => {
  const missed: Record<string, number> = {}
  for (const skin of SKINS) {
    for (const [foreground, background, floor] of PAIRS) {
      const ratio = contrastRatio(colour(skin, foreground), colour(skin, background))
      if (ratio < floor) missed[`${skin} ${foreground} on ${background}`] = Number(ratio.toFixed(2))
    }
  }

  it('misses only the five pairs the owner accepted on Altair and Barren, at the ratios design gives', () => {
    expect(missed).toEqual(ACCEPTED)
  })
})

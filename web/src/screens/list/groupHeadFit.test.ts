import { describe, expect, it } from 'vitest'
import { fitHeadYears } from './groupHeadFit.js'

/** eX-Zed's cell: the pixel face is 16px wide per character. The bars are framed: 164 and 84. A gap is 8. */
const cell = 16
/** "Dungeon Siege III" and "(2002–2011)". */
const name = 17 * cell
const years = 11 * cell
const fit = (room: number, bar: 'full' | 'short' | 'none', over: { name?: number; years?: number } = {}) => fitHeadYears({ room, name, years, bar, ...over })

/** The room name, its gap, the years, the bar and the bar's gap need. With no bar there is no gap either. */
const BESIDE = { full: name + 8 + years + 164 + 8, short: name + 8 + years + 84 + 8, none: name + 8 + years }

describe('fitHeadYears (X-048): a head keeps its years while they fit beside its name and the list’s bar', () => {
  it.each(['full', 'short', 'none'] as const)('keeps the years at exactly the room the %s bar leaves, and drops them a pixel short', (bar) => {
    expect(fit(BESIDE[bar], bar)).toBe(true)
    expect(fit(BESIDE[bar] - 1, bar)).toBe(false)
  })

  it('decides by the list’s bar, not by what would fit: the 80 bar leaves room 160 would not', () => {
    expect(fit(BESIDE.short, 'full')).toBe(false)
    expect(fit(BESIDE.short, 'short')).toBe(true)
  })

  it('has no gap to keep when the bars are gone', () => {
    expect(fit(BESIDE.none, 'none')).toBe(true)
    expect(BESIDE.none).toBeLessThan(BESIDE.short)
  })

  it('keeps nothing to drop on a head without years', () => {
    expect(fit(0, 'full', { years: 0 })).toBe(true)
  })

  it('takes a room short by the rounding of a fraction of a pixel as fitting', () => {
    expect(fit(BESIDE.full - 0.4, 'full')).toBe(true)
  })

  it('does not ask for the name cut: a short room only drops the years, the name’s own "…" is the head’s', () => {
    expect(fit(9 * cell, 'short')).toBe(false)
  })

  describe('under Quantum’s bar, a width in pixels (H-050)', () => {
    /** The proportional face's gap between a name and its years is 7px, not eX-Zed's 8. */
    const quantum = (room: number, bar: number, over: { name?: number; years?: number } = {}) => fitHeadYears({ room, name: 200, years: 60, gap: 7, bar, ...over })
    const needs = (bar: number) => 200 + 7 + 60 + bar + 8

    it('keeps the years at exactly the room the list’s bar leaves, and drops them a pixel short', () => {
      expect(quantum(needs(180), 180)).toBe(true)
      expect(quantum(needs(180) - 1, 180)).toBe(false)
      expect(quantum(needs(59), 59)).toBe(true)
      expect(quantum(needs(59) - 1, 59)).toBe(false)
    })

    it('keeps nothing to drop on a head without years', () => {
      expect(quantum(0, 180, { years: 0 })).toBe(true)
    })

    it('allows no half pixel: a room 0.15px short drops the years, so the name is not cut beside them (H-050)', () => {
      expect(quantum(needs(178) - 0.15, 178)).toBe(false)
      expect(quantum(needs(178) - 0.01, 178)).toBe(false)
      expect(quantum(needs(178), 178)).toBe(true)
    })
  })
})

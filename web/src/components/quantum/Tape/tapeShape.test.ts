import { describe, expect, it } from 'vitest'
import { tapeSeed, tapeStrips } from './tapeShape.js'

/** Task 71.2 (M-006, the Tape card): each strip's size, angle and nudge come from a seed the app gives an opened layer. */
describe('the tape’s shape', () => {
  const seeds = Array.from({ length: 200 }, (_, n) => n * 7919 + 1)

  it('stays within the card’s ranges, a strip a corner', () => {
    for (const seed of seeds) {
      const strips = tapeStrips(seed)
      expect(strips.map((strip) => strip.corner)).toEqual(['tl', 'tr', 'bl', 'br'])
      for (const { length, thickness, angle, x, y } of strips) {
        expect(length).toBeGreaterThanOrEqual(46 * 0.75 - 0.5)
        expect(length).toBeLessThanOrEqual(46 * 1.35 + 0.5)
        expect(thickness / length).toBeGreaterThanOrEqual(0.2)
        expect(thickness / length).toBeLessThanOrEqual(0.34)
        // Across the corner, 45° either way of level.
        expect(Math.abs(angle + 45)).toBeLessThanOrEqual(12)
        expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThanOrEqual(5)
      }
    }
  })

  it('is the same for the same seed and differs between seeds and corners', () => {
    expect(tapeStrips(42)).toEqual(tapeStrips(42))
    expect(tapeStrips(42)).not.toEqual(tapeStrips(43))
    expect(new Set(tapeStrips(42).map((strip) => strip.length + ':' + strip.angle)).size).toBeGreaterThan(1)
  })

  it('has one seed an opened layer, kept for as long as that layer is open', () => {
    const layer = { id: 'about' }
    const first = tapeSeed(layer)

    expect(tapeSeed(layer)).toBe(first)
    // Closed and opened again: a new layer, new tape.
    expect(tapeSeed({ id: 'about' })).not.toBe(first)
  })
})

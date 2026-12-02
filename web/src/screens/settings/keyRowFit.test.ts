import { describe, expect, it } from 'vitest'
import { keyRowLayout } from './keyRowFit.js'

/**
 * An API-key row under eX-Zed (the owner at Checkpoint H, 2026-12-02, his choice b): the key field is as long as the longest key (Comic Vine's 40 characters, 692px), one width in every row, and may
 * shrink to 320px when the column is short. The field comes first: when it and the status chip do not both fit, the chip wraps under [Test] (design's D63) and the field takes the room left, up to its
 * length. Widths are the parts' own, not what the browser laid out, which depends on what this decides; half a pixel is forgiven (a fractional scale).
 */
describe('keyRowLayout', () => {
  const field = { min: 320, max: 692 }
  // The name column, How? and [Test]; the chip; the row's 8px gap.
  const others = [200, 92, 130]

  it('keeps the chip on the row when the full field and the chip fit', () => {
    // 200 + 692 + 92 + 130 + 136 and four gaps of 8 = 1282.
    expect(keyRowLayout(others, 136, 8, 1282, field)).toEqual({ wrapped: false, field: 692 })
    expect(keyRowLayout(others, 136, 8, 1400, field)).toEqual({ wrapped: false, field: 692 })
  })

  it('wraps the chip under [Test] as soon as the full field and the chip do not both fit, and gives the field the room left, up to its length', () => {
    expect(keyRowLayout(others, 136, 8, 1281, field)).toEqual({ wrapped: true, field: 692 })
    // Without the chip: 200 + 92 + 130 and three gaps = 446, so 1100 leaves 654.
    expect(keyRowLayout(others, 136, 8, 1100, field)).toEqual({ wrapped: true, field: 654 })
  })

  it('never makes the field shorter than its minimum, even when the column is shorter still', () => {
    expect(keyRowLayout(others, 136, 8, 700, field)).toEqual({ wrapped: true, field: 320 })
  })

  it('forgives half a pixel, and gives whole pixels', () => {
    expect(keyRowLayout(others, 136, 8, 1281.5, field)).toEqual({ wrapped: false, field: 692 })
    expect(keyRowLayout(others, 136, 8, 1100.7, field)).toEqual({ wrapped: true, field: 654 })
  })
})

import { describe, expect, it } from 'vitest'
import { keyRowLayout } from './keyRowFit.js'

/**
 * An API-key row under eX-Zed (the owner at Checkpoint H, 2026-12-02): the key field is UP TO the longest key (Comic Vine's 40 characters, 692px), one width in every row, and shrinks so that [Test]
 * and the status chip stay on the row. Only when even its 320px minimum leaves no room does the chip wrap under [Test] (design's D63). Widths are the parts' own, not what the browser laid out, which
 * depends on what this decides; half a pixel is forgiven (a fractional scale), and the field is a whole number of pixels.
 */
describe('keyRowLayout', () => {
  const field = { min: 320, max: 692 }
  // The name column, How? and [Test]; the chip; the row's 8px gap.
  const others = [200, 92, 130]

  it('gives the field its full length when it and the chip fit', () => {
    // 200 + 692 + 92 + 130 + 136 and four gaps of 8 = 1282.
    expect(keyRowLayout(others, 136, 8, 1282, field)).toEqual({ wrapped: false, field: 692 })
    expect(keyRowLayout(others, 136, 8, 1400, field)).toEqual({ wrapped: false, field: 692 })
  })

  it('shrinks the field, not the row, so [Test] and the chip stay on the line', () => {
    expect(keyRowLayout(others, 136, 8, 1281, field)).toEqual({ wrapped: false, field: 691 })
    // With the chip: 200 + 92 + 130 + 136 and four gaps = 590, so 1100 leaves 510.
    expect(keyRowLayout(others, 136, 8, 1100, field)).toEqual({ wrapped: false, field: 510 })
    expect(keyRowLayout(others, 136, 8, 910, field)).toEqual({ wrapped: false, field: 320 })
  })

  it('wraps the chip under [Test] only when even the shortest field leaves it no room, and then keeps the field at its shortest', () => {
    expect(keyRowLayout(others, 136, 8, 909, field)).toEqual({ wrapped: true, field: 320 })
    expect(keyRowLayout(others, 136, 8, 700, field)).toEqual({ wrapped: true, field: 320 })
  })

  it('forgives half a pixel, and gives whole pixels', () => {
    expect(keyRowLayout(others, 136, 8, 909.5, field)).toEqual({ wrapped: false, field: 320 })
    expect(keyRowLayout(others, 136, 8, 1100.7, field)).toEqual({ wrapped: false, field: 510 })
  })
})

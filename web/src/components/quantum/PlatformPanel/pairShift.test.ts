import { describe, expect, it } from 'vitest'
import { pairShift } from './pairShift.js'

/** H-048, X-039 4: when the Edit window and its Platform panel do not fit side by side, both slide sideways until they do. */
describe('pairShift', () => {
  const exzed = { card: 560, panel: 560, gap: -2 }
  const quantum = { card: 360, panel: 320, gap: 8 }

  it('leaves the window where it is while the panel fits on its right', () => {
    expect(pairShift({ ...quantum, left: 355, view: 1440 })).toBe(0)
  })

  it('leaves it where the panel fits on its left instead', () => {
    expect(pairShift({ ...quantum, left: 900, view: 1440 })).toBe(0)
  })

  it('slides left until the panel ends 8px inside the window', () => {
    expect(pairShift({ ...exzed, left: 340, view: 1280 })).toBe(1280 - 8 - 1118 - 340)
  })

  it('centres the pair where 8px cannot be had on both sides (eX-Zed’s 1128)', () => {
    expect(268 + pairShift({ ...exzed, left: 268, view: 1128 })).toBe(5)
  })

  it('keeps the Edit window whole in a window narrower than the pair', () => {
    expect(258 + pairShift({ ...exzed, left: 258, view: 800 })).toBe(0)
  })

  it('moves by whole pixels', () => {
    expect(Number.isInteger(pairShift({ ...quantum, left: 195.4, view: 801 }))).toBe(true)
  })
})

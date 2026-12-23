// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cardMargin, carriedRailWidth, carryFloorWidth, layerBorderWidth, listCardWidth, outsideRailWidth, railPlacement, shownRailWidth } from './railPlacement.js'
import { QUANTUM_RAIL_LIMITS, RAIL_WIDTH_UNSET, railLimitsFor } from './railLimits.js'

/** H-019: the jump rail sits inside the card or outside it, decided by the window and the card alone. */

// H-019's numbers are worked at the 1080px card the rule was drawn with. Quantum's own card is 1280px since 58.0 (railPlacement.geometry.test.ts holds that), so these
// tests give the page the 1080px token and the rule is the same one at another width.
const CARD_TOKEN = '--layer-max-list'
const pinCard1080 = () => document.documentElement.style.setProperty(CARD_TOKEN, '1080px')
const unpinCard = () => document.documentElement.style.removeProperty(CARD_TOKEN)

beforeEach(pinCard1080)
afterEach(unpinCard)

describe('cardMargin', () => {
  it('is the room beside the card: the window minus its 40px of inset, minus the card, halved', () => {
    expect(cardMargin(1552)).toBe(216)
    expect(cardMargin(1920)).toBe(400)
  })

  it('is nothing while the card fills the window', () => {
    expect(cardMargin(1120)).toBe(0)
    expect(cardMargin(800)).toBe(0)
  })
})

describe('railPlacement', () => {
  it('goes outside from a left margin of 216px (window 1552), with the default 200px rail and 16px of air', () => {
    expect(railPlacement(1551, 'inside')).toBe('inside')
    expect(railPlacement(1552, 'inside')).toBe('outside')
  })

  it('is inside on the laptops that have no room: 1440 and 1512', () => {
    expect(railPlacement(1440, 'inside')).toBe('inside')
    expect(railPlacement(1512, 'inside')).toBe('inside')
  })

  it('is outside on a 1728 or 1920 full screen', () => {
    expect(railPlacement(1728, 'inside')).toBe('outside')
    expect(railPlacement(1920, 'inside')).toBe('outside')
  })

  it('goes back inside only below 200px of margin (window 1520), so a window dragged near the line does not flicker', () => {
    expect(railPlacement(1521, 'outside')).toBe('outside')
    expect(railPlacement(1520, 'outside')).toBe('outside')
    expect(railPlacement(1519, 'outside')).toBe('inside')
  })

  it('stays inside between 200px and 216px of margin when it started inside', () => {
    expect(railPlacement(1530, 'inside')).toBe('inside')
    expect(railPlacement(1530, 'outside')).toBe('outside')
  })
})

describe('outsideRailWidth', () => {
  it('is the stored width while the margin leaves 16px beyond it', () => {
    expect(outsideRailWidth(200, 216)).toBe(200)
    expect(outsideRailWidth(324, 400)).toBe(324)
  })

  it('is capped at the margin minus 16px, so the rail never touches the window edge', () => {
    expect(outsideRailWidth(480, 300)).toBe(284)
  })
})

describe('listCardWidth', () => {
  it('is the full 1080px when centring leaves a whole pixel on each side', () => {
    expect(listCardWidth(1920)).toBe(1080)
    expect(listCardWidth(1552)).toBe(1080)
  })

  it('gives up 1px at an odd window width, so centring leaves an even remainder (no half pixel, no seam)', () => {
    expect(listCardWidth(1921)).toBe(1079)
    expect(listCardWidth(1553)).toBe(1079)
  })

  it('leaves a card narrower than 1080px alone', () => {
    expect(listCardWidth(1001)).toBe(null)
    expect(listCardWidth(1120)).toBe(1080)
  })
})

describe('layerBorderWidth', () => {
  it('is the 2px border at a screen scale that makes it whole device pixels', () => {
    expect(layerBorderWidth(1)).toBeCloseTo(2, 2)
    expect(layerBorderWidth(2)).toBeCloseTo(2, 2)
    expect(layerBorderWidth(1.5)).toBeCloseTo(2, 2)
  })

  it('is the width the browser draws at 125% (1.6px = 2 device pixels), so an offset by it lands on the border’s edge', () => {
    expect(layerBorderWidth(1.25)).toBeCloseTo(1.6, 2)
    expect(layerBorderWidth(1.5625)).toBeCloseTo(1.92, 2)
  })

  it('is a whole number of device pixels, never fewer than one, and never rounds below it (the browser floors a border)', () => {
    for (const ratio of [1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]) {
      const device = layerBorderWidth(ratio) * ratio

      expect(device).toBeGreaterThanOrEqual(Math.max(1, Math.floor(2 * ratio)))
      expect(device).toBeLessThan(Math.max(1, Math.floor(2 * ratio)) + 0.05)
    }
  })

  it('takes the border’s own width: eX-Zed’s window has a 4px border (D54), whole device pixels the same way', () => {
    expect(layerBorderWidth(1, 4)).toBeCloseTo(4, 2)
    expect(layerBorderWidth(1.25, 4)).toBeCloseTo(4, 2)
    expect(layerBorderWidth(1.1, 4) * 1.1).toBeGreaterThanOrEqual(4)
    expect(layerBorderWidth(1.1, 4) * 1.1).toBeLessThan(4.05)
    expect(layerBorderWidth(0, 4)).toBe(4)
  })

  it('falls back to 2px for a ratio that is not a number above zero', () => {
    expect(layerBorderWidth(0)).toBe(2)
    expect(layerBorderWidth(Number.NaN)).toBe(2)
  })
})

describe('carriedRailWidth (a rail that moved inside as the window narrowed)', () => {
  it('starts where the outside rail left off: at the switch the width is the same as the cap just before it', () => {
    // At 1520 the margin is 200 (the last outside width), so the cap is 184 either way.
    expect(carriedRailWidth(480, 1520)).toBe(outsideRailWidth(480, cardMargin(1520)))
    expect(carriedRailWidth(480, 1520)).toBe(184)
  })

  it('keeps narrowing as the window narrows, down to the 160px minimum, and stays there', () => {
    expect(carriedRailWidth(480, 1500)).toBe(174)
    expect(carriedRailWidth(480, 1480)).toBe(164)
    expect(carriedRailWidth(480, 1472)).toBe(160)
    expect(carriedRailWidth(480, 1200)).toBe(160)
    expect(carriedRailWidth(480, 600)).toBe(160)
  })

  it('never grows the reader’s own width: a narrower stored width stays', () => {
    expect(carriedRailWidth(170, 1520)).toBe(170)
    expect(carriedRailWidth(160, 1520)).toBe(160)
  })
})

describe('the carry floor', () => {
  it('is the window width at which the carried rail reaches its 160px minimum, and below it nothing changes', () => {
    const floor = carryFloorWidth()

    expect(floor).toBe(2 * (160 + 16) + 1080 + 40)
    expect(carriedRailWidth(480, floor)).toBe(160)
    expect(carriedRailWidth(480, floor + 2)).toBeGreaterThan(160)
    expect(carriedRailWidth(480, floor - 200)).toBe(160)
  })
})

/**
 * D76 (the eX-Zed canvas, 2026-12-02): under eX-Zed the rail cannot be narrower than its title. Its minimum is the title's width plus the head's 66px (16px left padding, 8px gap, the 32px
 * « button, 8px right padding, the 2px rule), never under 160; its default is at least 256 (X-041: a name of 8 characters keeps its count beside it) and never under the minimum. The rule for going outside counts from the default (design: out at
 * default + 16, back in below the default). Where going back in at the default would leave an outside rail narrower than its title (the outside cap is the margin less 16px),
 * it goes back in below min + 16 instead (DECISIONS 2026-12-02). Quantum's limits are 160 and 200, as before.
 */
describe('railLimitsFor (D76)', () => {
  it('is 160 and 200 for a title that fits Quantum’s rail, and title + 66 when it does not, the default never under it', () => {
    expect(railLimitsFor(90)).toEqual({ min: 160, default: 256 })
    expect(railLimitsFor(112)).toEqual({ min: 178, default: 256 })
    expect(railLimitsFor(144)).toEqual({ min: 210, default: 256 })
    expect(railLimitsFor(176)).toEqual({ min: 242, default: 256 })
    expect(railLimitsFor(208)).toEqual({ min: 274, default: 274 })
  })

  it('rounds a fractional title up, so it always fits', () => {
    expect(railLimitsFor(143.2)).toEqual({ min: 210, default: 256 })
  })

  it('is Quantum’s 160 and 200', () => {
    expect(QUANTUM_RAIL_LIMITS).toEqual({ min: 160, default: 200 })
  })
})

describe('a rail nobody has resized (X-041)', () => {
  it('is drawn at its theme’s starting width: 200 in Quantum, 256 in eX-Zed', () => {
    const inside = { placement: 'inside' as const, windowWidth: 1440 }
    expect(shownRailWidth(RAIL_WIDTH_UNSET, inside)).toBe(200)
    expect(shownRailWidth(RAIL_WIDTH_UNSET, inside, undefined, railLimitsFor(112))).toBe(256)
    // A width the reader set, 200 included, is theirs.
    expect(shownRailWidth(200, inside, undefined, railLimitsFor(112))).toBe(200)
  })
})

describe('the rail’s rules with eX-Zed’s limits (D76)', () => {
  const geometry = { cardMax: 1080, inset: 20 }
  // The window at which the margin beside the card is `margin`.
  const at = (margin: number) => 2 * margin + geometry.cardMax + 2 * geometry.inset
  const english = railLimitsFor(112)
  const russian = railLimitsFor(144)
  const german = railLimitsFor(176)

  it('English and Russian: out at 272px of margin, back in below 256, as design has it (X-041)', () => {
    for (const limits of [english, russian]) {
      expect(railPlacement(at(271), 'inside', geometry, limits)).toBe('inside')
      expect(railPlacement(at(272), 'inside', geometry, limits)).toBe('outside')
      expect(railPlacement(at(256), 'outside', geometry, limits)).toBe('outside')
      expect(railPlacement(at(255), 'outside', geometry, limits)).toBe('inside')
    }
  })

  it('German: back in below its minimum + 16, 2px over design’s 256, so an outside rail always holds its title', () => {
    expect(railPlacement(at(272), 'inside', geometry, german)).toBe('outside')
    expect(railPlacement(at(258), 'outside', geometry, german)).toBe('outside')
    expect(railPlacement(at(257), 'outside', geometry, german)).toBe('inside')
  })

  it('carries a rail inside down to the language’s minimum, not 160, and the floor window follows', () => {
    expect(carriedRailWidth(300, 1000, geometry, german)).toBe(242)
    expect(carryFloorWidth(geometry, german)).toBe(2 * (242 + 16) + 1080 + 40)
  })

  it('never shows a rail narrower than the minimum, whatever width is stored (a width stored before the minimum grew)', () => {
    expect(shownRailWidth(160, { placement: 'inside', windowWidth: 1440 }, geometry, german)).toBe(242)
    expect(shownRailWidth(300, { placement: 'inside', windowWidth: 1440 }, geometry, german)).toBe(300)
    expect(shownRailWidth(160, { placement: 'outside', windowWidth: at(300) }, geometry, german)).toBe(242)
    expect(shownRailWidth(400, { placement: 'outside', windowWidth: at(300) }, geometry, german)).toBe(284)
  })
})

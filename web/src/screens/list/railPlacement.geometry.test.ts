// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { appWidth, cardMargin, carriedRailWidth, CARRY_FLOOR_WIDTH, carryFloorWidth, listCardWidth, QUANTUM_GEOMETRY, railGeometry, railPlacement, shownRailWidth } from './railPlacement.js'

/**
 * The rail's rule reads the card's cap and the stage's side gap from the page (Phase 48.4): the same tokens the CSS draws the card with
 * (`--layer-max-list`, `--stage-gap`), so a theme's card and the rule that places the rail cannot disagree. eX-Zed (design, answer 3): a 1620px list
 * card and a 96px gap, which is 1620 + 2 x 96 + 2 x 216 = 2244px before the rail goes outside; Quantum: 1280 and 20 (the list is as wide as every layer since 58.0), which is 1752.
 */
const html = document.documentElement
const EXZED = { cardMax: 1620, inset: 96, min: 1080, margin: 0 }

afterEach(() => {
  html.style.removeProperty('--layer-max-list')
  html.style.removeProperty('--stage-gap')
  html.style.removeProperty('--layer-min')
  html.style.removeProperty('--layer-margin')
  html.style.removeProperty('--app-max')
})

describe('railGeometry', () => {
  it('is Quantum’s 1280, 20, and the clamp of 1080 and 360 where the page sets nothing (the list and the Preview are as wide as every other layer, 58.0; the width follows the screen, 61.4)', () => {
    expect(railGeometry()).toEqual({ cardMax: 1280, inset: 20, min: 1080, margin: 360 })
    expect(QUANTUM_GEOMETRY).toEqual({ cardMax: 1280, inset: 20, min: 1080, margin: 360 })
  })

  it('is the page’s tokens when it sets them', () => {
    html.style.setProperty('--layer-max-list', '1620px')
    html.style.setProperty('--stage-gap', '96px')
    html.style.setProperty('--layer-margin', '0px')

    expect(railGeometry()).toEqual(EXZED)
  })
})

describe('the rule with eX-Zed’s card and gap', () => {
  it('leaves 216px on each side at 2244 and puts the rail outside from there', () => {
    expect(cardMargin(2244, EXZED)).toBe(216)
    expect(railPlacement(2243, 'inside', EXZED)).toBe('inside')
    expect(railPlacement(2244, 'inside', EXZED)).toBe('outside')
  })

  it('keeps its 16px of hysteresis: outside holds down to a 200px margin, back inside below 2212', () => {
    expect(railPlacement(2212, 'outside', EXZED)).toBe('outside')
    expect(railPlacement(2211, 'outside', EXZED)).toBe('inside')
  })

  it('leaves a 374px margin at 2560, so the rail may be 358px wide there', () => {
    expect(cardMargin(2560, EXZED)).toBe(374)
    expect(shownRailWidth(480, { placement: 'outside', windowWidth: 2560 }, EXZED)).toBe(358)
  })

  it('has no margin while the window is narrower than the card and its gaps', () => {
    expect(cardMargin(1812, EXZED)).toBe(0)
    expect(cardMargin(1440, EXZED)).toBe(0)
  })

  it('gives the card its cap, a pixel less when the remainder is odd, and none while the window is narrower than that', () => {
    expect(listCardWidth(1812, EXZED)).toBe(1620)
    expect(listCardWidth(2244, EXZED)).toBe(1620)
    expect(listCardWidth(2245, EXZED)).toBe(1619)
    expect(listCardWidth(1811, EXZED)).toBe(null)
    expect(listCardWidth(1440, EXZED)).toBe(null)
  })

  it('carries a rail inside down to a 160px floor that is the card, the gaps and two minimum rails away', () => {
    expect(carryFloorWidth(EXZED)).toBe(2 * (160 + 16) + 1620 + 2 * 96)
    expect(carriedRailWidth(480, carryFloorWidth(EXZED), EXZED)).toBe(160)
    expect(carriedRailWidth(480, carryFloorWidth(EXZED) + 2, EXZED)).toBeGreaterThan(160)
  })

  it('caps an outside rail by the margin it has', () => {
    expect(shownRailWidth(480, { placement: 'outside', windowWidth: 2244 }, EXZED)).toBe(200)
  })
})

describe('with no geometry given, the rule reads the page', () => {
  it('is Quantum’s without a theme: outside from 1752 (1280 + 2 x 20 + 2 x 216), and the carry floor is the exported constant', () => {
    expect(railPlacement(1751, 'inside')).toBe('inside')
    expect(railPlacement(1752, 'inside')).toBe('outside')
    expect(carryFloorWidth()).toBe(CARRY_FLOOR_WIDTH)
  })

  it('is the page’s tokens’ when a theme sets them: 2000px is outside for Quantum’s card and inside for eX-Zed’s', () => {
    expect(railPlacement(2000, 'inside')).toBe('outside')

    html.style.setProperty('--layer-max-list', '1620px')
    html.style.setProperty('--stage-gap', '96px')

    expect(railPlacement(2000, 'inside')).toBe('inside')
    expect(railPlacement(2244, 'inside')).toBe('outside')
    expect(listCardWidth(2244)).toBe(1620)
  })
})

describe('the card follows the screen: clamp(--layer-min, screen - --layer-margin, the cap) (61.4, H-043)', () => {
  it('is 1080 at a 1440 screen and 1280 at 1920, as the CSS draws it', () => {
    expect(listCardWidth(1440)).toBe(1080)
    expect(listCardWidth(1920)).toBe(1280)
  })

  it('grows with the screen between the two: the screen minus 360', () => {
    expect(listCardWidth(1500)).toBe(1140)
    expect(listCardWidth(1640)).toBe(1280)
    expect(listCardWidth(1639)).toBe(1279)
  })

  it('stops at its minimum while the window has room, and fills the window below it', () => {
    expect(listCardWidth(1120)).toBe(1080)
    expect(listCardWidth(1119)).toBe(null)
    expect(listCardWidth(1300)).toBe(1080)
  })

  it('gives up 1px at an odd window width, so each side is a whole pixel', () => {
    // At the minimum and at the cap: between them the card is the window less 360, and the room is the window less 40, so the remainder is always even.
    expect(listCardWidth(1301)).toBe(1079)
    expect(listCardWidth(1921)).toBe(1279)
    expect(listCardWidth(1441)).toBe(1081)
  })

  it('leaves the rail’s rule where it was: the room beside the card is 160 up to 1640, then (window - 40 - 1280) / 2, so it goes outside from 1752 as before', () => {
    expect(cardMargin(1440)).toBe(160)
    expect(cardMargin(1640)).toBe(160)
    expect(cardMargin(1920)).toBe(300)
    expect(railPlacement(1751, 'inside')).toBe('inside')
    expect(railPlacement(1752, 'inside')).toBe('outside')
    // Coming back in: still outside at a margin of 200, in below it (the 16px of hysteresis), exactly as before.
    expect(railPlacement(1720, 'outside')).toBe('outside')
    expect(railPlacement(1719, 'outside')).toBe('inside')
  })

  it('is eX-Zed’s as it was: no margin to take off the screen, so only its 1620 cap and 96px gap decide', () => {
    expect(listCardWidth(1500, EXZED)).toBe(null)
    expect(listCardWidth(1811, EXZED)).toBe(null)
    expect(listCardWidth(1812, EXZED)).toBe(1620)
    expect(cardMargin(2244, EXZED)).toBe(216)
  })
})

describe('appWidth: the width the app is laid out in', () => {
  it('is the window’s where the page sets no cap on the app, as in Quantum (--app-max: none, or nothing)', () => {
    expect(appWidth(3440)).toBe(3440)

    html.style.setProperty('--app-max', 'none')
    expect(appWidth(3440)).toBe(3440)
  })

  it('stops at the cap the page sets, as eX-Zed does at 2560: the shell is centred beyond it, so the rail’s rule must not see more', () => {
    html.style.setProperty('--app-max', '2560px')

    expect(appWidth(1440)).toBe(1440)
    expect(appWidth(2560)).toBe(2560)
    expect(appWidth(3440)).toBe(2560)
    expect(appWidth(3840)).toBe(2560)
  })

  it('gives a rail the same margin at 3440 and 3840 as at 2560: 374px, so a rail up to 358px wide', () => {
    html.style.setProperty('--app-max', '2560px')

    for (const window of [2560, 3440, 3840]) {
      expect(cardMargin(appWidth(window), EXZED), `at ${window}`).toBe(374)
      expect(railPlacement(appWidth(window), 'inside', EXZED), `at ${window}`).toBe('outside')
    }
  })
})

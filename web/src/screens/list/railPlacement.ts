/**
 * Where the jump rail sits (H-019). Inside the card is today's layout; outside it
 * is the card's left margin, used only when the window already has the room, so
 * the card never changes width. The rule reads the window and the card only,
 * never the rail's width: the rail is resizable, and a rule tied to its width
 * would throw a widened rail back inside.
 *
 * The card and the stage's gap are the page's own numbers (Phase 48.4): the list card's cap (`--layer-max-list`) and the stage's side gap
 * (`--stage-gap`), which the CSS draws the card with, so a theme with a wider card or gap changes the rule with it and the two cannot disagree.
 * Every function takes the geometry as its last argument, read from the page when it is not given; the tests give it.
 */

import { tokenPx } from '../../lib/themeSizes.js'
import { QUANTUM_RAIL_LIMITS, RAIL_WIDTH_UNSET, type RailLimits } from './railLimits.js'

export type RailPlacement = 'inside' | 'outside'

/**
 * The card's width cap, and the stage's inset on each side of the window. `min` and `margin` are design's clamp (H-043, 61.4): the card is the window less `margin`, between `min` and `cardMax`, so a
 * Quantum card is 1080 up to a 1440 window and 1280 from 1920. Without them (a theme that takes nothing off the window: `margin` 0, eX-Zed) the card fills the room up to its cap.
 */
export interface RailGeometry {
  cardMax: number
  inset: number
  min?: number
  margin?: number
}

/** Quantum's: the fallbacks of the tokens `--layer-max-list`, `--stage-gap`, `--layer-min` and `--layer-margin` (`styles/theme/contract.css` and `quantum/tokens.css`, which a test holds equal to these). */
export const QUANTUM_GEOMETRY: RailGeometry = { cardMax: 1280, inset: 20, min: 1080, margin: 360 }

/** The card and the gap as the page has them now. */
export function railGeometry(): RailGeometry {
  return {
    cardMax: tokenPx('--layer-max-list', QUANTUM_GEOMETRY.cardMax),
    inset: tokenPx('--stage-gap', QUANTUM_GEOMETRY.inset),
    min: tokenPx('--layer-min', QUANTUM_GEOMETRY.min!),
    margin: tokenPx('--layer-margin', QUANTUM_GEOMETRY.margin!),
  }
}

/**
 * The width the app is laid out in (Phase 48.5): the window's, up to the cap the page sets on the app (`--app-max`: none in Quantum, 2560px in eX-Zed, the picture's box in Moebius).
 * Beyond the cap the shell is centred and the stage shows around it, so the rail's rule must see this width and never the browser window's: a 3440px
 * window has the margin of a 2560px one. Not an eX-Zed special case: the same rule on the width the app really has.
 */
export function appWidth(windowWidth: number): number {
  return Math.min(windowWidth, tokenPx('--app-max', Infinity))
}

/** What the rail leaves free before the window's edge. */
export const RAIL_AIR = 16

/**
 * The margins at which the rail goes outside and comes back: out from the default rail plus 16px of air (Quantum and English eX-Zed: 216), back in below the default (200), 16px of
 * hysteresis so a window dragged near the line does not flicker. D76: the default follows eX-Zed's title, and where the minimum is the default (Russian 210, German 242) an outside rail
 * at a margin under min + 16 would be capped below its title, so it comes back in below min + 16 (DECISIONS 2026-12-02): no hysteresis there, and none needed, as the card's width does
 * not depend on the rail.
 */
function thresholds(limits: RailLimits): { outAt: number; inBelow: number } {
  return { outAt: limits.default + RAIL_AIR, inBelow: Math.max(limits.default, limits.min + RAIL_AIR) }
}

function room(windowWidth: number, geometry: RailGeometry): number {
  return windowWidth - 2 * geometry.inset
}

/** The width the card is drawn at, were the window to leave it room: the window less the margin, between the minimum and the cap (design's clamp). Without a minimum and a margin it is the cap. */
function cardTarget(windowWidth: number, geometry: RailGeometry): number {
  return Math.min(geometry.cardMax, Math.max(geometry.min ?? 0, windowWidth - (geometry.margin ?? 0)))
}

/** The room beside the card on each side: the window minus its inset, minus the card, halved. */
export function cardMargin(windowWidth: number, geometry: RailGeometry = railGeometry()): number {
  return Math.max(0, (room(windowWidth, geometry) - Math.min(cardTarget(windowWidth, geometry), room(windowWidth, geometry))) / 2)
}

export function railPlacement(windowWidth: number, current: RailPlacement, geometry: RailGeometry = railGeometry(), limits: RailLimits = QUANTUM_RAIL_LIMITS): RailPlacement {
  const margin = cardMargin(windowWidth, geometry)
  const { outAt, inBelow } = thresholds(limits)

  return margin >= outAt || (current === 'outside' && margin >= inBelow) ? 'outside' : 'inside'
}

/** The stored width, capped so the rail keeps 16px of air before the window edge. The cap is never stored. */
export function outsideRailWidth(stored: number, margin: number): number {
  return Math.min(stored, margin - RAIL_AIR)
}

/**
 * The rail's width inside, after the window narrowed through the switch (owner, 2026-10-24: it jumped wide again and stopped following the window).
 * The outside cap (margin minus 16px) carries on as if the margin did: it is 184px at the switch and falls by half a pixel per pixel of window
 * down to the 160px minimum. Pure in the window and the stored width, so it is the same just before and just after the switch. It is the shown
 * width only: the reader's own width stays stored, comes back in a wider window, and is what the reader sets by resizing (which ends the carry).
 */
export function carriedRailWidth(stored: number, windowWidth: number, geometry: RailGeometry = railGeometry(), limits: RailLimits = QUANTUM_RAIL_LIMITS): number {
  const virtualMargin = (room(windowWidth, geometry) - geometry.cardMax) / 2

  return Math.min(stored, Math.max(limits.min, virtualMargin - RAIL_AIR))
}

/** At this window width, and below it, the carried rail is at its 160px minimum: a narrower window changes nothing that is drawn. */
export function carryFloorWidth(geometry: RailGeometry = railGeometry(), limits: RailLimits = QUANTUM_RAIL_LIMITS): number {
  return 2 * (limits.min + RAIL_AIR) + geometry.cardMax + 2 * geometry.inset
}

/** The same for Quantum's card and gap. */
export const CARRY_FLOOR_WIDTH = carryFloorWidth(QUANTUM_GEOMETRY)

/** The width the rail is drawn at: the stored one, capped outside by the margin, or following the window while it is carried inside. */
export function shownRailWidth(
  stored: number,
  where: { placement: RailPlacement; windowWidth: number; carried?: boolean },
  geometry: RailGeometry = railGeometry(),
  limits: RailLimits = QUANTUM_RAIL_LIMITS,
): number {
  // A width nobody set is the theme's starting one; a stored one is never drawn narrower than the minimum (D76: it may date from before eX-Zed's title raised it), and stays stored as it was.
  const kept = stored > RAIL_WIDTH_UNSET ? Math.max(limits.min, stored) : limits.default
  if (where.placement === 'outside') return outsideRailWidth(kept, cardMargin(where.windowWidth, geometry))

  return where.carried ? carriedRailWidth(kept, where.windowWidth, geometry, limits) : kept
}

/**
 * The width of the card's border (2px; eX-Zed's window has 4px, design's D54) that the browser really draws, in CSS px. A border is drawn as a whole number of device pixels, rounded down
 * (2px is 2 device pixels at 100% and 200%, but 1.6px at 125%), while a length is not: a rail offset by a plain 2px then stands half a device pixel
 * past the card's edge and its line lies a pixel lower (the owner's Windows screen at 125%, 2026-10-24). The card and the rail both take this
 * width, so the two edges are the same number. The extra thousandth of a device pixel keeps the browser's rounding down from taking a pixel off.
 */
export function layerBorderWidth(devicePixelRatio: number, width = 2): number {
  if (!(devicePixelRatio > 0)) return width

  return (Math.max(1, Math.floor(width * devicePixelRatio)) + 0.001) / devicePixelRatio
}

/**
 * The card's width at a window that leaves it room to centre: 1px less when the
 * remainder is odd, so each margin is a whole pixel and the rail's border lies
 * exactly over the card's (owner's 800% check showed a 1px step). `null` while
 * the card fills the window and its own CSS sizes it. The width is the clamp the
 * CSS draws (`LayerCard.css`): the window less the margin, between the minimum and the cap.
 */
export function listCardWidth(windowWidth: number, geometry: RailGeometry = railGeometry()): number | null {
  const target = cardTarget(windowWidth, geometry)
  if (room(windowWidth, geometry) < target) return null

  return (room(windowWidth, geometry) - target) % 2 === 0 ? target : target - 1
}

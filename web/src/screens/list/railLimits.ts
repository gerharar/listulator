/** How narrow and how wide the jump rail may be, and the width it starts at (design: 200px; F12 lets the reader drag it). Layout, not storage. */
export const RAIL_WIDTH_DEFAULT = 200
export const RAIL_WIDTH_MIN = 160
export const RAIL_WIDTH_MAX = 480

/** The rail's narrowest and starting widths. Quantum's are fixed; eX-Zed's follow its title (D76). */
export interface RailLimits {
  min: number
  default: number
}

export const QUANTUM_RAIL_LIMITS: RailLimits = { min: RAIL_WIDTH_MIN, default: RAIL_WIDTH_DEFAULT }

/** What the rail's head needs besides its title (D76): 16px of left padding, 8px of gap, the 32px « button, 8px of right padding and the 2px rule. */
export const RAIL_HEAD_ROOM = 66

/**
 * eX-Zed's limits from its title as drawn (D76, the eX-Zed canvas, 2026-12-02): the rail is never narrower than the title and its head, so the title is never cut and never wraps, in any
 * language, measured and never a table; the minimum is not under Quantum's 160, the default is 200 or the minimum if that is more. Today English 178 / 200, Russian 210 / 210, German 242 / 242.
 */
export function railLimitsFor(titleWidth: number): RailLimits {
  const min = Math.max(RAIL_WIDTH_MIN, Math.ceil(titleWidth) + RAIL_HEAD_ROOM)

  return { min, default: Math.max(RAIL_WIDTH_DEFAULT, min) }
}

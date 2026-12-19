/** How narrow and how wide the jump rail may be, and the width it starts at (design: 200px; F12 lets the reader drag it). Layout, not storage. */
export const RAIL_WIDTH_DEFAULT = 200
/** eX-Zed's starting width (X-041): at 200 a name had 78px beside "2/3"; at 256 a name of 8 characters fits beside a 3-character count. */
export const RAIL_WIDTH_DEFAULT_SPECTRUM = 256
/** The reader has not set a width: the rail is drawn at its theme's starting one, which storage does not know. */
export const RAIL_WIDTH_UNSET = 0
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
 * language, measured and never a table; the minimum is not under Quantum's 160, the default is 256 (X-041) or the minimum if that is more. Today English 178 / 256, Russian 210 / 256, German 242 / 256.
 */
export function railLimitsFor(titleWidth: number): RailLimits {
  const min = Math.max(RAIL_WIDTH_MIN, Math.ceil(titleWidth) + RAIL_HEAD_ROOM)

  return { min, default: Math.max(RAIL_WIDTH_DEFAULT_SPECTRUM, min) }
}

export interface Pair {
  /** Where the Edit window's left edge would be with nothing moved. */
  left: number
  card: number
  panel: number
  /** Between the two; negative where they share an edge. */
  gap: number
  /** The window's width. */
  view: number
  /** What popovers keep from the window's edge. */
  margin?: number
}

/**
 * How far the Edit window moves so that its Platform panel stands beside it on the screen (H-048, X-039 4): nothing while the panel fits on either side,
 * otherwise both slide until the panel ends `margin` inside the window's right edge.
 */
export function pairShift({ left, card, panel, gap, view, margin = 8 }: Pair): number {
  const beside = panel + gap
  if (left + card + beside <= view - margin || left - beside >= margin) return 0

  const pair = card + beside
  // Where the margin cannot be had on both sides the pair is centred; a window narrower than the pair keeps the Edit window whole.
  const least = Math.min(margin, Math.max((view - pair) / 2, 0))

  return Math.round(Math.max(Math.min(view - margin - pair, left), least) - left)
}

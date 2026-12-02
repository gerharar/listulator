import type { Pixels } from '../../e2e/pngPixels.js'

/**
 * How far a channel may drift and the pixel still count as the same (Checkpoint H, the owner's choice A, 2026-12-02). WebKit draws the progress bar's dither 1 or 2 levels off from one render
 * to the next (`#d7`, 215, as 214), never anything else: three compares in a row, 31 pictures, all inside the bars, at most 2. `capture.tool.ts` allows it only when the page's dump is the
 * same, and the dump holds every computed colour exactly, so a change to a colour, even of one level, still fails there. Revisit if WebKit is ever seen further off, or exact.
 */
export const PIXEL_TOLERANCE = 2

export interface PixelComparison {
  /** Pixels that differ at all. */
  count: number
  /** Pixels with a channel more than the tolerance off: these fail. */
  beyond: number
  /** The largest difference in any channel of any pixel. */
  max: number
  /** Where the differing pixels are, or null when none differ. */
  box: { left: number; top: number; right: number; bottom: number } | null
}

/** Every pixel of two pictures of one size, channel by channel (alpha included). */
export function comparePixels(before: Pixels, after: Pixels, tolerance = PIXEL_TOLERANCE): PixelComparison {
  if (before.width !== after.width || before.height !== after.height) throw new Error(`size ${before.width}x${before.height} -> ${after.width}x${after.height}`)
  const a = before.data
  const b = after.data
  let count = 0
  let beyond = 0
  let max = 0
  let left = before.width
  let top = before.height
  let right = -1
  let bottom = -1
  for (let at = 0; at < a.length; at += 4) {
    const d = Math.max(Math.abs(a[at]! - b[at]!), Math.abs(a[at + 1]! - b[at + 1]!), Math.abs(a[at + 2]! - b[at + 2]!), Math.abs(a[at + 3]! - b[at + 3]!))
    if (d === 0) continue
    count++
    if (d > tolerance) beyond++
    if (d > max) max = d
    const x = (at / 4) % before.width
    const y = Math.floor(at / 4 / before.width)
    if (x < left) left = x
    if (x > right) right = x
    if (y < top) top = y
    if (y > bottom) bottom = y
  }

  return { count, beyond, max, box: count === 0 ? null : { left, top, right, bottom } }
}

/** One line for a report: what differs, how much is beyond the tolerance, and where. */
export function describePixels({ count, beyond, max, box }: PixelComparison, tolerance = PIXEL_TOLERANCE): string {
  const where = box === null ? '' : `, within x ${box.left}-${box.right}, y ${box.top}-${box.bottom}`

  return `${count} pixels differ, ${beyond} beyond ${tolerance} levels, at most ${max}${where}`
}

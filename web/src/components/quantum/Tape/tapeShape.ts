/**
 * The shape of the masking tape on a window's corners (Moebius, M-006; the design system's Tape card): each strip's length, thickness, angle and nudge come
 * from a seed the app gives an opened layer and keeps while that layer is open.
 */
export type TapeCorner = 'tl' | 'tr' | 'bl' | 'br'

export interface TapeStrip {
  corner: TapeCorner
  length: number
  thickness: number
  /** Degrees, for the top left corner; the other three are its mirror images. */
  angle: number
  /** The nudge off the corner, in pixels. */
  x: number
  y: number
}

const CORNERS: readonly TapeCorner[] = ['tl', 'tr', 'bl', 'br']
/** `tape-length`; each strip is 75 to 135% of it, 0.22 to 0.32 as thick as long, 45° either way of level by up to 12°, nudged up to 5px. */
const LENGTH = 46

const seeds = new WeakMap<object, number>()

/** The layer's seed: the same object, the same tape. A layer closed and opened again is a new object, so it gets new tape. */
export function tapeSeed(layer: object): number {
  let seed = seeds.get(layer)
  if (seed === undefined) {
    seed = Math.floor(Math.random() * 0xffffffff)
    seeds.set(layer, seed)
  }
  return seed
}

/** A small seeded generator (mulberry32): the same seed, the same numbers. */
function random(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

export function tapeStrips(seed: number): TapeStrip[] {
  const next = random(seed)
  const between = (low: number, high: number) => low + next() * (high - low)

  return CORNERS.map((corner) => {
    const length = Math.round(LENGTH * between(0.75, 1.35))
    return {
      corner,
      length,
      thickness: Math.round(length * between(0.22, 0.32)),
      angle: Math.round(between(-57, -33)),
      x: Math.round(between(-5, 5)),
      y: Math.round(between(-5, 5)),
    }
  })
}

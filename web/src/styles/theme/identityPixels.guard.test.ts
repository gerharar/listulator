import { describe, expect, it } from 'vitest'
import { comparePixels, describePixels, PIXEL_TOLERANCE } from '../../../e2e-tools/identity/pixels.js'

/**
 * The identity tool's screenshot comparison (Checkpoint H, the owner's choice A, 2026-12-02): WebKit draws the progress bar's dither 1 or 2 levels off from one render to the next (215 as 214),
 * so a pixel counts as the same when every channel is within `PIXEL_TOLERANCE`; anything further is a difference, however few the pixels. The tool applies it only when the page's dump, which
 * holds every computed colour exactly, is the same; that half is in `capture.tool.ts`.
 */
const picture = (width: number, height: number, fill: [number, number, number, number]) => {
  const data = new Uint8Array(width * height * 4)
  for (let at = 0; at < data.length; at += 4) data.set(fill, at)
  return { width, height, data }
}
const paint = (pixels: { width: number; data: Uint8Array }, x: number, y: number, rgba: [number, number, number, number]) => pixels.data.set(rgba, (y * pixels.width + x) * 4)

describe('comparePixels', () => {
  it('allows 2 levels a channel, the most WebKit was seen to drift', () => {
    expect(PIXEL_TOLERANCE).toBe(2)
  })

  it('finds nothing in two equal pictures', () => {
    expect(comparePixels(picture(4, 4, [0, 0, 215, 255]), picture(4, 4, [0, 0, 215, 255]))).toEqual({ count: 0, beyond: 0, max: 0, box: null })
  })

  it('counts pixels within the tolerance as differing but not beyond it, with the largest difference and where they are', () => {
    const after = picture(8, 8, [0, 0, 215, 255])
    paint(after, 2, 3, [0, 0, 214, 255])
    paint(after, 5, 6, [1, 0, 213, 255])

    expect(comparePixels(picture(8, 8, [0, 0, 215, 255]), after)).toEqual({ count: 2, beyond: 0, max: 2, box: { left: 2, top: 3, right: 5, bottom: 6 } })
  })

  it('counts a pixel 3 levels off in one channel as beyond the tolerance', () => {
    const after = picture(4, 4, [215, 215, 215, 255])
    paint(after, 1, 1, [215, 212, 215, 255])

    expect(comparePixels(picture(4, 4, [215, 215, 215, 255]), after)).toMatchObject({ count: 1, beyond: 1, max: 3 })
  })

  it('reads the alpha channel too', () => {
    const after = picture(2, 2, [0, 0, 0, 255])
    paint(after, 0, 0, [0, 0, 0, 0])

    expect(comparePixels(picture(2, 2, [0, 0, 0, 255]), after)).toMatchObject({ count: 1, beyond: 1, max: 255 })
  })

  it('takes a tolerance of 0 as exact', () => {
    const after = picture(2, 2, [10, 10, 10, 255])
    paint(after, 1, 0, [11, 10, 10, 255])

    expect(comparePixels(picture(2, 2, [10, 10, 10, 255]), after, 0)).toMatchObject({ count: 1, beyond: 1, max: 1 })
  })

  it('throws on pictures of different sizes, which no tolerance covers', () => {
    expect(() => comparePixels(picture(2, 2, [0, 0, 0, 255]), picture(2, 3, [0, 0, 0, 255]))).toThrow('size 2x2 -> 2x3')
  })
})

describe('describePixels', () => {
  it('says how many pixels differ, how many beyond the tolerance, the largest difference and where', () => {
    expect(describePixels({ count: 16960, beyond: 0, max: 2, box: { left: 1972, top: 756, right: 2291, bottom: 1075 } })).toBe(
      '16960 pixels differ, 0 beyond 2 levels, at most 2, within x 1972-2291, y 756-1075',
    )
  })
})

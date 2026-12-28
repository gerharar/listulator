// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyArtScale, artScale, watchArtScale } from './artScale.js'

/** X-057 (eX-Zed, 2026-12-28): an art pixel is a whole number of real pixels at every zoom. */
describe('artScale', () => {
  it.each([
    // art pixel in CSS px, devicePixelRatio, the real pixels it becomes
    [2, 1, 2],
    [2, 1.25, 3], // 2.5: halves go up
    [2, 1.5, 3],
    [2, 1.75, 4], // 3.5
    [2, 2, 4],
    [3, 1, 3],
    [3, 1.25, 4],
    [3, 1.5, 5], // 4.5
    [3, 1.75, 5],
    [3, 2, 6],
    [4, 1.25, 5],
    [4, 1.5, 6],
    [4, 1.75, 7],
    [2, 1.1, 2],
    [2, 0.25, 1], // never under one
    // the stones: 1 real pixel up to 200%, 2 above
    [1, 1, 1],
    [1, 1.75, 1],
    [1, 2, 1],
    [1, 2.25, 2],
    [1, 3, 2],
  ] as const)('a %ipx art pixel at %f is %i real pixels', (cell, ratio, real) => {
    expect(artScale(cell, ratio) * cell * ratio).toBeCloseTo(real, 9)
  })

  it('is exactly 1 at 100%', () => {
    expect([1, 2, 3, 4].map((cell) => artScale(cell as 1 | 2 | 3 | 4, 1))).toEqual([1, 1, 1, 1])
  })
})

describe('the factors on <html>', () => {
  const root = document.documentElement
  const factors = () => [1, 2, 3, 4].map((cell) => root.style.getPropertyValue(`--zx-f${cell}`))
  afterEach(() => {
    vi.unstubAllGlobals()
    root.classList.remove('theme-exzed')
    applyArtScale()
  })

  it('are there under eX-Zed only', () => {
    vi.stubGlobal('devicePixelRatio', 2)
    root.classList.add('theme-exzed')
    applyArtScale()
    expect(factors()).toEqual(['0.5', '1', '1', '1'])
    expect(root.style.getPropertyValue('--zx-px'), 'one screen pixel, to round offsets to').toBe('0.5px')

    root.classList.remove('theme-exzed')
    applyArtScale()
    expect(factors()).toEqual(['', '', '', ''])
  })

  it('are worked out again when the screen’s scale changes', () => {
    let change = (): void => undefined
    vi.stubGlobal('matchMedia', () => ({ addEventListener: (_: string, listener: () => void) => (change = listener), removeEventListener: () => undefined }))
    vi.stubGlobal('devicePixelRatio', 1)
    root.classList.add('theme-exzed')
    applyArtScale()
    const stop = watchArtScale()

    vi.stubGlobal('devicePixelRatio', 1.25)
    change()
    expect(Number(factors()[1])).toBeCloseTo(1.2, 9)
    stop()
  })
})

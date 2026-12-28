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

  // Lode's heart at the hold is 840 x 672 times its factor, and needs 120px and 48px around it.
  it.each([
    [1, 1080, 768, true],
    [1, 1079, 768, false],
    [1, 1080, 767, false],
    [1.25, 1248, 903, true], // the factor is 4 / 3.75: 896 x 716.8, and the 240 and 96 around it
    [1.25, 1135, 900, false],
    [1.75, 1040, 740, true], // 5 / 5.25: 800 x 640
  ])('at %f a %i x %i window says whether the larger heart fits', (ratio, width, height, fits) => {
    vi.stubGlobal('devicePixelRatio', ratio)
    vi.stubGlobal('innerWidth', width)
    vi.stubGlobal('innerHeight', height)
    root.classList.add('theme-exzed')
    applyArtScale()
    expect(root.hasAttribute('data-zx-big-heart')).toBe(fits)

    root.classList.remove('theme-exzed')
    applyArtScale()
    expect(root.hasAttribute('data-zx-big-heart')).toBe(false)
  })

  it('looks at the window again when it changes size', () => {
    vi.stubGlobal('devicePixelRatio', 1)
    vi.stubGlobal('innerWidth', 800)
    vi.stubGlobal('innerHeight', 900)
    root.classList.add('theme-exzed')
    applyArtScale()
    const stop = watchArtScale()

    vi.stubGlobal('innerWidth', 1400)
    window.dispatchEvent(new Event('resize'))
    expect(root.hasAttribute('data-zx-big-heart')).toBe(true)
    stop()

    vi.stubGlobal('innerWidth', 800)
    window.dispatchEvent(new Event('resize'))
    expect(root.hasAttribute('data-zx-big-heart'), 'stopped').toBe(true)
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

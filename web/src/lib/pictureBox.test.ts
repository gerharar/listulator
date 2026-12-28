// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyPictureBox, pictureBoxWidth, watchPictureBox } from './pictureBox.js'

/** M-005 (changed 2026-12-28): Moebius's 2560 x 1600 picture is at most its real size, and is enlarged only to fill a screen taller than it. */
describe('pictureBoxWidth', () => {
  it.each([
    // real screen, scale, the box in CSS px
    [3440, 1440, 1, 2560],
    [3440, 1440, 1.25, 2048],
    [3440, 1440, 1.5, 2560 / 1.5],
    [3440, 1440, 2, 1280],
    [3840, 2160, 1, 3456],
    [3840, 2160, 1.25, 2764.8],
    [3840, 2160, 1.5, 2304],
    [3840, 2160, 2, 1728],
    [1440, 900, 1, 1440],
    [800, 600, 1, 800],
  ])('%i x %i at %f is %f wide', (width, height, scale, box) => {
    expect(pictureBoxWidth(width / scale, height / scale, scale)).toBeCloseTo(box, 3)
  })
})

describe('the cap on the app', () => {
  const root = document.documentElement
  const resize = (width: number, height: number, scale = 1) => {
    vi.stubGlobal('innerWidth', width)
    vi.stubGlobal('innerHeight', height)
    vi.stubGlobal('devicePixelRatio', scale)
  }
  afterEach(() => {
    vi.unstubAllGlobals()
    root.classList.remove('theme-moebius', 'mb-framed')
    root.style.removeProperty('--app-max')
  })

  it('is the box under Moebius and is left to the theme’s own rule under any other', () => {
    resize(2752, 1152, 1.25)
    root.classList.add('theme-moebius')
    applyPictureBox()
    expect(root.style.getPropertyValue('--app-max')).toBe('2048px')

    root.classList.remove('theme-moebius')
    applyPictureBox()
    expect(root.style.getPropertyValue('--app-max')).toBe('')
  })

  it('marks the root as framed only while paper shows beside the box, and only under Moebius', () => {
    root.classList.add('theme-moebius')
    resize(3000, 900)
    applyPictureBox()
    expect(root.classList.contains('mb-framed')).toBe(true)

    resize(2560, 900)
    applyPictureBox()
    expect(root.classList.contains('mb-framed')).toBe(false)

    resize(3000, 900)
    applyPictureBox()
    root.classList.remove('theme-moebius')
    applyPictureBox()
    expect(root.classList.contains('mb-framed')).toBe(false)
  })

  it('follows a resize before anything that listens later, until it is told to stop', () => {
    resize(3000, 900, 2)
    root.classList.add('theme-moebius')
    const stop = watchPictureBox()
    const seen: string[] = []
    const later = () => seen.push(root.style.getPropertyValue('--app-max'))
    window.addEventListener('resize', later)

    resize(3000, 1300, 2)
    window.dispatchEvent(new Event('resize'))
    expect(seen).toEqual(['2080px'])

    stop()
    window.removeEventListener('resize', later)
    resize(3000, 900, 2)
    window.dispatchEvent(new Event('resize'))
    expect(root.style.getPropertyValue('--app-max')).toBe('2080px')
  })
})

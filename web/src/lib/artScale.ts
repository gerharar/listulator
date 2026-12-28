import { watchDevicePixelRatio } from './useDevicePixelRatio.js'

/** The art pixel of eX-Zed's pictures, in CSS px: 1 is the stones of Focal and Glemt, the others are each file's (X-057's table). */
export type ArtCell = 1 | 2 | 3 | 4

const CELLS: readonly ArtCell[] = [1, 2, 3, 4]

/**
 * What a picture's CSS lengths are multiplied by, so that its art pixel is a whole number of real pixels (X-057): the nearest to `cell` x ratio, halves up, at
 * least 1. The stones are 1 real pixel up to 200% and 2 above (the owner: at 2 they are boulders without texture).
 */
export function artScale(cell: ArtCell, pixelRatio: number): number {
  const exact = cell * pixelRatio
  // The thousandth of a millionth keeps a half that the product misses by a float's error (3 x 1.5) on the upper side.
  const real = cell === 1 ? (pixelRatio <= 2 ? 1 : 2) : Math.max(1, Math.floor(exact + 0.5 + 1e-9))

  return real / exact
}

/** Puts the factors on `<html>` as `--zx-f1` to `--zx-f4` under eX-Zed, and takes them off under any other theme (exzed-art.css). */
export function applyArtScale(): void {
  const root = document.documentElement
  const exzed = root.classList.contains('theme-exzed')
  // One screen pixel in CSS px: an offset that would end between two is rounded to it.
  if (exzed) root.style.setProperty('--zx-px', `${1 / (window.devicePixelRatio || 1)}px`)
  else root.style.removeProperty('--zx-px')
  // Lode's heart at the hold (X-056) is the larger one only where it fits at its drawn size, which no media query can ask.
  const f = artScale(3, window.devicePixelRatio || 1)
  root.toggleAttribute('data-zx-big-heart', exzed && window.innerWidth >= 840 * f + 240 && window.innerHeight >= 672 * f + 96)
  for (const cell of CELLS) {
    if (exzed) root.style.setProperty(`--zx-f${cell}`, `${artScale(cell, window.devicePixelRatio || 1)}`)
    else root.style.removeProperty(`--zx-f${cell}`)
  }
}

/** Keeps the factors right when the screen's scale changes (a zoom, a window moved to another screen) or the window's size does; returns what stops it. */
export function watchArtScale(): () => void {
  const stopScale = watchDevicePixelRatio(applyArtScale)
  window.addEventListener('resize', applyArtScale)

  return () => {
    stopScale()
    window.removeEventListener('resize', applyArtScale)
  }
}

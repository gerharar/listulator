import { watchDevicePixelRatio } from './useDevicePixelRatio.js'

/** Moebius's skin pictures, 2560 x 1600 real pixels (moebius-art.css). */
const PICTURE_PX = 2560
const PICTURE_SHAPE = 1.6

/**
 * The width of Moebius's picture box in CSS px (M-005, changed 2026-12-28): at most the picture's real size, whatever the zoom; wider only as far as the
 * window's height needs, so a screen taller than the picture is filled; never wider than the window.
 */
export function pictureBoxWidth(windowWidth: number, windowHeight: number, pixelRatio: number): number {
  return Math.min(windowWidth, Math.max(PICTURE_PX / pixelRatio, windowHeight * PICTURE_SHAPE))
}

/**
 * Puts the box's width on the app's cap (`--app-max`) under Moebius, and takes it off under any other theme, whose own rule then holds. In px, not as a CSS
 * `min()`: the jump rail reads the cap as a length (railPlacement.ts `appWidth`), and CSS cannot divide by the screen's scale. `mb-framed` says that paper
 * shows beside the box, where the picture gets its frame (moebius-art.css).
 */
export function applyPictureBox(): void {
  const root = document.documentElement
  const moebius = root.classList.contains('theme-moebius')
  const width = moebius ? pictureBoxWidth(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1) : null

  if (width === null) root.style.removeProperty('--app-max')
  else root.style.setProperty('--app-max', `${width}px`)
  root.classList.toggle('mb-framed', width !== null && width < window.innerWidth)
}

/**
 * Keeps the cap right as the window changes. Called before the app is mounted, so its `resize` listener runs before the ones that read the cap. A change
 * of scale with no change of size (the window moved to another screen) is announced as a resize, for the same readers.
 */
export function watchPictureBox(): () => void {
  window.addEventListener('resize', applyPictureBox)
  const stop = watchDevicePixelRatio(() => window.dispatchEvent(new Event('resize')))

  return () => {
    window.removeEventListener('resize', applyPictureBox)
    stop()
  }
}

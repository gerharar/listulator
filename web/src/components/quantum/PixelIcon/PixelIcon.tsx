import type { ReactNode } from 'react'
import { useTheme } from '../DocumentTheme/ThemeContext.js'

/**
 * eX-Zed's pixel icons (the design system's `project/assets/Icons`): 8x8 cells drawn at 2px (16px), one ink (`currentColor`), sharp edges. The paths are design's own, one per icon the app draws with
 * Quantum's line icons in a place the owner found at his first look (51.13): the header's Settings, About and Quit, the refresh that checks for updates, and the list header's more (design draws it as three squares in a row, where Quantum's was vertical) and close; then (57.9) the list toolbar's Hide Done, Collapse and Expand and To Top and To Bottom; then (57.10) the (?) that explains the app.
 */
export const PIXEL_ICONS = {
  settings: 'M3 0h2v1H3zM1 1h6v1H1zM0 3h1v2H0zM7 3h1v2H7zM1 2h2v4H1zM5 2h2v4H5zM3 2h2v1H3zM3 5h2v1H3zM1 6h6v1H1zM3 7h2v1H3z',
  // Rule 6 (57.10): the (?), design's `help.svg`, a solid cell with the ? cut out so it reads apart from ⓘ's ring. The header's About, a setting's explanation and an API key's mark are this one. The design system serves no file for it
  // (the Icons group holds uploads); the path is read from the eX-Zed canvas's Settings and About boards, which draw it inline and agree.
  help: 'M2 0h4v1H2zM1 1h2v1H1zM5 1h2v1H5zM0 2h2v1H0zM3 2h2v1H3zM6 2h2v1H6zM0 3h4v1H0zM5 3h3v1H5zM0 4h3v1H0zM4 4h4v1H4zM0 5h8v1H0zM1 6h2v1H1zM5 6h2v1H5zM2 7h4v1H2z',
  quit: 'M3 0h2v4H3zM1 1h1v1H1zM6 1h1v1H6zM0 2h1v4H0zM7 2h1v4H7zM1 6h1v1H1zM6 6h1v1H6zM2 7h4v1H2z',
  refresh: 'M2 0h4v1H2zM1 1h1v1H1zM0 2h1v4H0zM7 0h1v3H7zM5 2h2v1H5zM1 6h1v1H1zM7 4h1v2H7zM6 6h1v1H6zM2 7h4v1H2z',
  more: 'M0 3h2v2H0zM3 3h2v2H3zM6 3h2v2H6z',
  close: 'M0 0h2v1H0zM6 0h2v1H6zM1 1h2v1H1zM5 1h2v1H5zM2 2h4v1H2zM3 3h2v2H3zM2 5h4v1H2zM1 6h2v1H1zM5 6h2v1H5zM0 7h2v1H0zM6 7h2v1H6z',
  // The list toolbar's (design's D46, 57.9): collapse-all, to-the-top, to-the-bottom, hide-done, from the Icons group.
  'collapse-all': 'M1 0h1v1H1zM2 1h1v1H2zM3 2h2v1H3zM5 1h1v1H5zM6 0h1v1H6zM3 5h2v1H3zM2 6h1v1H2zM5 6h1v1H5zM1 7h1v1H1zM6 7h1v1H6z',
  // Design accepted this one (D59): the Icons group has no expand-all of its own, so it is collapse-all's two chevrons turned outward in place (PixelIcon.test.tsx pins the derivation).
  'expand-all': 'M3 0h2v1H3zM2 1h1v1H2zM5 1h1v1H5zM1 2h1v1H1zM6 2h1v1H6zM1 5h1v1H1zM6 5h1v1H6zM2 6h1v1H2zM5 6h1v1H5zM3 7h2v1H3z',
  'to-the-top':
    'M3 0h1v1H3zM4 0h1v1H4zM2 1h1v1H2zM3 1h1v1H3zM4 1h1v1H4zM5 1h1v1H5zM1 2h1v1H1zM2 2h1v1H2zM3 2h1v1H3zM4 2h1v1H4zM5 2h1v1H5zM6 2h1v1H6zM0 3h1v1H0zM1 3h1v1H1zM3 3h1v1H3zM4 3h1v1H4zM6 3h1v1H6zM7 3h1v1H7zM3 4h1v1H3zM4 4h1v1H4zM3 5h1v1H3zM4 5h1v1H4zM3 6h1v1H3zM4 6h1v1H4zM3 7h1v1H3zM4 7h1v1H4z',
  'to-the-bottom':
    'M3 7h1v1H3zM4 7h1v1H4zM2 6h1v1H2zM3 6h1v1H3zM4 6h1v1H4zM5 6h1v1H5zM1 5h1v1H1zM2 5h1v1H2zM3 5h1v1H3zM4 5h1v1H4zM5 5h1v1H5zM6 5h1v1H6zM0 4h1v1H0zM1 4h1v1H1zM3 4h1v1H3zM4 4h1v1H4zM6 4h1v1H6zM7 4h1v1H7zM3 3h1v1H3zM4 3h1v1H4zM3 2h1v1H3zM4 2h1v1H4zM3 1h1v1H3zM4 1h1v1H4zM3 0h1v1H3zM4 0h1v1H4z',
  'hide-done': 'M3 1h2v1H3zM1 2h2v1H1zM5 2h2v1H5zM0 3h1v1H0zM3 3h2v1H3zM7 3h1v1H7zM0 4h1v1H0zM3 4h2v1H3zM7 4h1v1H7zM1 5h2v1H1zM5 5h2v1H5zM3 6h2v1H3zM0 0h1v1H0zM1 1h1v1H1zM6 6h1v1H6zM7 7h1v1H7z',
  // The eye without the slash, for a key field's show toggle (D66, 2026-11-29: `show-done` is the Icons group's). Not read from the design system's asset store: it is `hide-done`'s own eye cells (the slash runs
  // behind the eye, so these are all the cells but the four of the slash); PixelIcon.test.tsx pins the derivation. Ours until design confirms it is the file's.
  'show-done': 'M3 1h2v1H3zM1 2h2v1H1zM5 2h2v1H5zM0 3h1v1H0zM3 3h2v1H3zM7 3h1v1H7zM0 4h1v1H0zM3 4h2v1H3zM7 4h1v1H7zM1 5h2v1H1zM5 5h2v1H5zM3 6h2v1H3z',
} as const

export type PixelIconName = keyof typeof PIXEL_ICONS

export interface PixelIconProps {
  name: PixelIconName
  className?: string
}

/** Hidden from assistive technology: the control keeps its own name. A class (`q-spin`) goes on the drawing, so it turns as Quantum's does. */
export function PixelIcon({ name, className }: PixelIconProps) {
  return (
    <svg
      className={className}
      data-pixel-icon={name}
      width={16}
      height={16}
      viewBox="0 0 8 8"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      <path fill="currentColor" d={PIXEL_ICONS[name]} />
    </svg>
  )
}

/** Design's pixel icon under eX-Zed, Quantum's own (`fallback`) under Quantum: the DOM differs only where the drawing does. */
export function ThemedIcon({ name, fallback, className }: PixelIconProps & { fallback: ReactNode }) {
  return useTheme() === 'exzed' ? <PixelIcon name={name} {...(className ? { className } : {})} /> : fallback
}

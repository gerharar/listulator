import type { CSSProperties } from 'react'
/** The in-app lists' tallest (`.q-combo-list`: max-height 220px, plus its 2px gap and border). */
const LIST_HEIGHT = 230

/**
 * Whether a field's in-app list (the Group field's suggestions, the Type/Medium
 * choices) should open above it: when it would run past the window's bottom
 * and there is more room above. The add row sits at the foot of a long list,
 * where a list opening down lands off-screen.
 */
export function opensUp(field: { top: number; bottom: number }, windowHeight: number): boolean {
  const below = windowHeight - field.bottom
  return below < LIST_HEIGHT && field.top > below
}

/** The list's position to open just above the field (not above its label): its bottom 2px over the field's top. */
export function aboveField(field: HTMLElement): { top: 'auto'; bottom: string } {
  return { top: 'auto', bottom: `calc(100% - ${field.offsetTop}px + 2px)` }
}

/**
 * The room a list dropping from an add-row field may take (eX-Zed, the owner's Checkpoint H look, 2026-12-02): from the field's left edge to the add row's end, as `--room`, so the list can be
 * as wide as its longest option without running past the row. Nothing outside the add row (the item edit popover keeps its field-wide lists).
 */
export function roomToRowEnd(field: HTMLElement): CSSProperties | null {
  const row = field.closest('.q-add-item-row')
  if (!row) return null

  return { '--room': `${Math.floor(row.getBoundingClientRect().right - field.getBoundingClientRect().left)}px` } as CSSProperties
}

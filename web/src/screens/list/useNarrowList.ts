import { useLayoutEffect, useState, type RefObject } from 'react'

/** A list narrower than this is narrow (H-050): the jump rail starts folded and Quantum's add row takes two lines. */
export const NARROW_LIST_WIDTH = 960

/**
 * Whether the list is narrow, measured on the element that holds the rail and the rows: never on the rows' column, which widens when the rail folds, so the answer would undo itself.
 * Read before paint, so a narrow window never shows the rail open for a frame. A layer with no width (not laid out) keeps the last answer.
 */
export function useNarrowList(element: RefObject<HTMLElement | null>): boolean {
  const [narrow, setNarrow] = useState(false)

  useLayoutEffect(() => {
    const node = element.current
    if (!node) return undefined
    const read = () => {
      const width = node.clientWidth
      if (width > 0) setNarrow(width < NARROW_LIST_WIDTH)
    }
    read()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)
    observer?.observe(node)

    return () => observer?.disconnect()
  }, [element])

  return narrow
}

/**
 * Whether the jump rail is folded, and the reader's way to change it. In a wide list that is the choice saved for the list. A narrow list starts folded whatever was saved; opening or
 * folding it there lasts until the list is reopened or has been wide again, and saves nothing (H-050; the owner's default of 2026-12-19).
 */
export function useNarrowRail(narrow: boolean, savedHidden: boolean, save: (hidden: boolean) => void): [boolean, (hidden: boolean) => void] {
  const [opened, setOpened] = useState(false)
  if (!narrow && opened) setOpened(false)

  return [narrow ? !opened : savedHidden, (hidden) => (narrow ? setOpened(!hidden) : save(hidden))]
}

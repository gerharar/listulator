import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'

/**
 * Whether an item row's or a Preview row's year shows beside its title (X-049, H-050): only where both fit whole. A shown year goes when the title beside it is cut, as the browser draws it; a dropped one comes back
 * when both would fit with a pixel to spare, so that the title's whole-pixel width cannot send it back and forth.
 */
export function keepsYear({ shown, cut, title, gap, year, room }: { shown: boolean; cut: boolean; title: number; gap: number; year: number; room: number }): boolean {
  return shown ? !cut : title + gap + year + 1 <= room
}

/** The used width, unrounded and whatever transform the row is drawn under. */
const widthOf = (element: Element) => parseFloat(getComputedStyle(element).width)

/**
 * The year of one row, measured from it: true while it shows. The row holds a `.tt` box with the `.title` and the `.q-year`, and on a list row a `.spacer`, whose free space the box may still take. A dropped year
 * stays in the box, out of its flow (`.q-year.dropped`), so its own width is always there to read.
 */
export function useYearFit(row: RefObject<HTMLElement | null>): boolean {
  const [shown, setShown] = useState(true)
  const current = useRef(true)

  const measure = useCallback(() => {
    const box = row.current?.querySelector<HTMLElement>('.tt')
    const title = box?.querySelector<HTMLElement>(':scope > .title')
    const year = box?.querySelector<HTMLElement>(':scope > .q-year')
    // A row not laid out keeps what it had. One whose year was taken away (edited out) has none to drop: back to shown, so its hover is the title's again.
    if (!box || !title || box.clientWidth === 0) return
    if (!year) {
      if (!current.current) {
        current.current = true
        setShown(true)
      }

      return
    }

    const spacer = row.current!.querySelector<HTMLElement>(':scope > .spacer')
    const free = spacer ? widthOf(spacer) - parseFloat(getComputedStyle(spacer).minWidth) : 0
    const next = keepsYear({
      shown: current.current,
      cut: title.scrollWidth > title.clientWidth,
      title: title.scrollWidth,
      gap: parseFloat(getComputedStyle(box).columnGap),
      year: widthOf(year),
      room: widthOf(box) + free,
    })
    if (next === current.current) return
    current.current = next
    setShown(next)
  }, [row])

  // After every render: the title and the year are in them, and so is all that shares the row with them.
  useLayoutEffect(measure)

  // And whatever changes without one: the list's width, a face arriving.
  useLayoutEffect(() => {
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    for (const node of row.current?.querySelectorAll('.tt, .tt > .title, :scope > .spacer') ?? []) observer?.observe(node)
    const fonts = document.fonts as FontFaceSet | undefined
    fonts?.addEventListener('loadingdone', measure)

    return () => {
      observer?.disconnect()
      fonts?.removeEventListener('loadingdone', measure)
    }
  }, [measure, row])

  return shown
}

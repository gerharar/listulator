import { useLayoutEffect, useState, type RefObject } from 'react'
import { chooseAddRowFit, TITLE_LEAST, type AddRowFit } from './addRowFit.js'

/** Draws a step on the row's DOM at once, so the next question is asked of it. */
function draw(row: HTMLElement, fit: AddRowFit): void {
  row.dataset.fit = fit
}

/** One line keeps Title at least 240px: its field's box, Add counted at its widest label while measuring. */
function titleKeepsRoom(row: HTMLElement): boolean {
  const title = row.firstElementChild

  return title !== null && title.getBoundingClientRect().width >= TITLE_LEAST - 0.5
}

/**
 * D74.3: measures the add row and says which step it needs (addRowFit.ts). A hidden copy of the row is asked, in a layout effect, so what is painted is already the answer, with Add at its
 * widest label (`data-measuring`, eX-Zed's CSS), so typing a new group name, which turns "Add" into "Add Group", never moves the row to another step. Asked again when the row is resized, when the language
 * changes, when Group's or Type / Medium's longest option changes (their `--group-ch`, `--choice-ch`) and when the fonts arrive; `enabled` is false outside eX-Zed, where the row is left as drawn.
 */
export function useAddRowFit(row: RefObject<HTMLElement | null>, enabled: boolean): AddRowFit | undefined {
  const [fit, setFit] = useState<AddRowFit>('one')

  useLayoutEffect(() => {
    const element = row.current
    if (!enabled || !element) return undefined
    let last = ''
    let retired = false

    const measure = () => {
      if (retired) return
      // A covered layer's row is not laid out (no width): there is nothing to ask, and asking would force a layout in the middle of the change (WebKit then lost the list's scroll).
      if (element.clientWidth === 0) return
      // What changes the answer: the row's width, the language, the parts (a tag field or none) and the two fields' longest options. Not Add's label (see above).
      const combos = Array.from(element.querySelectorAll<HTMLElement>(':scope > .q-combo'))
        .map((combo) => combo.style.cssText)
        .join(';')
      const key = `${Math.round(element.clientWidth)}|${document.documentElement.lang}|${element.childElementCount}|${combos}|${element.style.cssText}`
      if (key === last) return
      last = key
      // Asked of a hidden copy of the row, never of the row itself: drawing the row in the other step, or Add at its widest, for a moment changed the width of a focused Title, and
      // WebKit then scrolled the list to bring it into view (a skin switch lost the list's place).
      const copy = element.cloneNode(true) as HTMLElement
      copy.setAttribute('aria-hidden', 'true')
      copy.removeAttribute('id')
      copy.style.cssText += `;position:absolute;visibility:hidden;pointer-events:none;left:0;top:0;width:${element.getBoundingClientRect().width}px`
      copy.dataset.measuring = ''
      element.parentElement!.append(copy)
      const choice = chooseAddRowFit((step) => {
        draw(copy, step)
        return titleKeepsRoom(copy)
      })
      copy.remove()
      draw(element, choice)
      setFit((now) => (now === choice ? now : choice))
    }

    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(element)
    void document.fonts?.ready.then(() => {
      last = ''
      measure()
    })

    return () => {
      retired = true
      observer?.disconnect()
    }
  })

  return enabled ? fit : undefined
}

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { copy } from '../../locale/index.js'
import { Button } from '../../components/quantum/Button/Button.js'
import { useTheme } from '../../components/quantum/DocumentTheme/ThemeContext.js'
import { Triangle } from '../../components/quantum/Triangle/Triangle.js'

export interface ListDescriptionProps {
  /** The list's own description, whole: the clamp is drawing only, so the text node always holds all of it. */
  text: string
}

/**
 * A list's description in its header (H-037, X-017): two lines at most, then folded behind a "More" that opens the rest. Measured, never counted: the
 * clamped box's `scrollHeight` against its `clientHeight`, again when the width changes (a `ResizeObserver`) and when the text does. Two lines or fewer:
 * no control. The state is not stored: mount it with the list's id as its `key`, and every time a list opens it is folded.
 *
 * Open, the control keeps showing when the box would now fit two lines (a window widened meanwhile): it is measured only while folded, when the
 * clamp makes the two numbers mean something, and it goes with the next fold.
 */
export function ListDescription({ text }: ListDescriptionProps) {
  const labels = copy.quantum.list
  const theme = useTheme()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const words = useRef<HTMLParagraphElement>(null)

  const measure = useCallback(() => {
    const element = words.current
    if (!element || open) return
    setOverflows(element.scrollHeight > element.clientHeight + 1)
  }, [open])

  useLayoutEffect(measure, [measure, text])

  useEffect(() => {
    const element = box.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)

    return () => observer.disconnect()
  }, [measure])

  // eX-Zed fades the end of the second line under the control, and its dither is as wide as the control is: the mask reads it from here.
  useLayoutEffect(() => {
    if (theme === 'exzed' && box.current) box.current.style.setProperty('--desc-control', `${box.current.querySelector<HTMLElement>('.q-desc-toggle')?.offsetWidth ?? 0}px`)
  }, [theme, overflows, open, text])

  return (
    <div className="q-list-desc" ref={box} data-open={open} data-fold={overflows && !open}>
      <p className="q-list-description" id={id} ref={words}>
        {theme === 'exzed' ? <span className="q-run">{text}</span> : text}
      </p>
      {overflows && (
        <Button variant="ghost" className="q-desc-toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <Triangle kind="row" direction={open ? 'up' : 'down'} />
          {open ? labels.descLess : labels.descMore}
        </Button>
      )}
    </div>
  )
}

import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useTheme } from '../../components/quantum/DocumentTheme/ThemeContext.js'
import { SPECTRUM_FULL, SPECTRUM_SHORT, type SpectrumBar } from '../../components/quantum/MeterBar/GroupMeter.js'

export interface GroupHeadFit {
  bar: SpectrumBar
  /** False: the years are left out, whole, and the name's hover says them. */
  years: boolean
}

/** eX-Zed's gap on a group head: between the name and its years, and between the bar and the percentage. */
const GAP = 8

/** The characters a group name keeps (X-041). */
const NAME_FLOOR = 9

/**
 * What gives way on an eX-Zed group head short of room (X-042), in this order, each step all or nothing: the bar steps from 160 to 80px; the years go, whole; the name is cut, down to 9 characters; the bar goes
 * (the percentage stays). Taken from the head's own room and text alone, never from what is drawn now, so a head that gets wider takes the steps back in reverse.
 *
 * `room` is what the name, the years, the bar and the bar's gap share; `name` the whole name's width, `years` the years' (0: a head without), `cell` one character of the pixel face.
 */
export function fitGroupHead({ room, name, years, cell }: { room: number; name: number; years: number; cell: number }): GroupHeadFit {
  const fits = (text: number, bar: number) => text + bar + GAP <= room + 0.5
  const spanned = years > 0 ? name + GAP + years : name
  if (fits(spanned, SPECTRUM_FULL)) return { bar: 'full', years: true }
  if (fits(spanned, SPECTRUM_SHORT)) return { bar: 'short', years: true }

  return { bar: fits(Math.min(name, NAME_FLOOR * cell), SPECTRUM_SHORT) ? 'short' : 'none', years: years === 0 }
}

/**
 * Whether a head keeps its years (X-048): they are part of its title, so each head decides for itself, against the bar the list chose (`fitExzedBar`), never against what the others need. Where name and years do not
 * fit together beside that bar they drop whole (the name's hover then says them) and only then does the name get its "…". `room` is what the name, its years and the bar share, `years` their width (0: a head
 * without, which has nothing to drop), and a head with no bar has no gap to keep before it either. Taken from the head's own room and text alone, never from what is drawn now, so it cannot chase itself.
 */
export function fitHeadYears({ room, name, years, bar }: { room: number; name: number; years: number; bar: SpectrumBar }): boolean {
  if (years === 0) return true
  const beside = bar === 'full' ? SPECTRUM_FULL + GAP : bar === 'short' ? SPECTRUM_SHORT + GAP : 0

  return name + GAP + years + beside <= room + 0.5
}

const WHOLE: GroupHeadFit = { bar: 'full', years: true }

/**
 * The fit of one group head, measured from it: undefined outside eX-Zed, where the bar finds its own width (H-050, `GroupMeter`). What it measures does not change with what it decides, so the two cannot chase each
 * other: the room is the head's width less everything that never gives way, and the years' width is their character count, one cell each in the pixel face, whether they are drawn or not.
 */
export function useGroupHeadFit(row: RefObject<HTMLElement | null>): GroupHeadFit | undefined {
  const exzed = useTheme() === 'exzed'
  const [fit, setFit] = useState(WHOLE)
  const current = useRef(WHOLE)

  const measure = useCallback(() => {
    const head = row.current
    const name = head?.querySelector<HTMLElement>(':scope > .name')
    const text = name?.querySelector<HTMLElement>(':scope > b')
    const fill = head?.querySelector<HTMLElement>(':scope > .q-group-fill')
    const progress = head?.querySelector<HTMLElement>(':scope > .q-progress')
    // A head not laid out, or one whose name is being typed, keeps what it had.
    if (!head || !name || !text || !fill || !progress || head.clientWidth === 0) return

    const style = getComputedStyle(head)
    const contentRight = head.getBoundingClientRect().right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight)
    const last = head.querySelector<HTMLElement>(':scope > .q-group-remove') ?? progress
    const lastRight = last.getBoundingClientRect().right + parseFloat(getComputedStyle(last).marginRight)
    const slot = progress.querySelector<HTMLElement>(':scope > .q-meter-slot')
    const bar = slot ? slot.getBoundingClientRect().width + GAP : 0
    const box = name.getBoundingClientRect()
    const fixed = lastRight - box.left - box.width - fill.getBoundingClientRect().width - bar

    const cell = parseFloat(getComputedStyle(text).fontSize)
    const next = fitGroupHead({ room: contentRight - box.left - fixed, name: text.scrollWidth, years: (head.dataset.years?.length ?? 0) * cell, cell })
    if (next.bar === current.current.bar && next.years === current.current.years) return
    current.current = next
    setFit(next)
  }, [row])

  // After every render: the name, the counts and the time are all in them.
  useLayoutEffect(() => {
    if (exzed) measure()
  })

  // And whatever changes without one: the list's width, the other heads' counts (their slots are one width for all), the pixel face arriving.
  useLayoutEffect(() => {
    const head = row.current
    if (!exzed || !head) return undefined
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    for (const node of [head, head.querySelector(':scope > .name'), head.querySelector(':scope > .q-progress')]) {
      if (node) observer?.observe(node)
    }
    const fonts = document.fonts as FontFaceSet | undefined
    fonts?.addEventListener('loadingdone', measure)

    return () => {
      observer?.disconnect()
      fonts?.removeEventListener('loadingdone', measure)
    }
  }, [exzed, measure, row])

  return exzed ? fit : undefined
}

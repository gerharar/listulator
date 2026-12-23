import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { SPECTRUM_FULL, SPECTRUM_SHORT, type GroupBar, type SpectrumBar } from '../../components/quantum/MeterBar/GroupMeter.js'

/** eX-Zed's gap on a group head: between the name and its years, and between the bar and the percentage. */
export const HEAD_GAP = 8

/** The characters a group name keeps (X-041). */
export const NAME_FLOOR = 9

/**
 * Whether a head keeps its years (X-048, H-050): they are part of its title, so each head decides for itself, against the bar the list chose (`fitExzedBar`, `fitQuantumBar`), never against what the others need. Where name and
 * years do not fit together beside that bar they drop whole (the name's hover then says them) and only then does the name get its "…". `room` is what the name, its years and the bar share, `years` their width (0: a head
 * without, which has nothing to drop), `gap` the space between name and years (eX-Zed's 8, Quantum's 7), and a head with no bar has no gap to keep before it either. `bar` is eX-Zed's one of three, or Quantum's width in
 * pixels. Taken from the head's own room and text alone, never from what is drawn now, so it cannot chase itself.
 */
export function fitHeadYears({ room, name, years, bar, gap = HEAD_GAP }: { room: number; name: number; years: number; bar: SpectrumBar | number; gap?: number }): boolean {
  if (years === 0) return true

  // Quantum's proportional face lands on fractions, and a name is cut by a fraction as much as by a whole pixel (H-050, 2026-12-23: "Seaso…" beside its years, 0.15px short), so its years get no allowance. eX-Zed's pixel face is
  // whole pixels, and keeps the half pixel a measured room may be off by.
  const spare = typeof bar === 'number' ? 0 : 0.5

  return name + gap + years + besideBar(bar) <= room + spare
}

/** The space a bar takes with the gap before it: eX-Zed's 160 or 80 framed, or Quantum's width; none for a head with no bar. */
export function besideBar(bar: SpectrumBar | number): number {
  if (typeof bar === 'number') return bar + HEAD_GAP

  return bar === 'full' ? SPECTRUM_FULL + HEAD_GAP : bar === 'short' ? SPECTRUM_SHORT + HEAD_GAP : 0
}

/**
 * The width of a name's whole text, to the fraction. `scrollWidth` rounds to whole pixels, and a name is cut by a fraction of one; where a range cannot be measured (a test's DOM) it is all there is.
 */
function textWidth(text: HTMLElement): number {
  const range = document.createRange()
  range.selectNodeContents(text)
  const width = typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect().width : 0

  return width > 0 ? width : text.scrollWidth
}

/** What a drawn head's own parts say: the room its name, its years and the bar share, the width of its whole name, and one cell of the pixel face. */
export interface HeadMeasure {
  room: number
  name: number
  cell: number
}

/**
 * One drawn head, measured. What it measures does not change with what is decided about it, so the decisions cannot chase each other: `room` is the head's width less everything that never gives way (the bar's slot
 * and its gap are added back), and the years' width is their character count, one cell each in the pixel face, whether they are drawn or not. A head not laid out, or one whose name is being typed, gives null.
 */
export function measureHead(head: HTMLElement): HeadMeasure | null {
  const name = head.querySelector<HTMLElement>(':scope > .name')
  const text = name?.querySelector<HTMLElement>(':scope > b')
  const fill = head.querySelector<HTMLElement>(':scope > .q-group-fill')
  const progress = head.querySelector<HTMLElement>(':scope > .q-progress')
  if (!name || !text || !fill || !progress || head.clientWidth === 0) return null

  const style = getComputedStyle(head)
  const contentRight = head.getBoundingClientRect().right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight)
  const last = head.querySelector<HTMLElement>(':scope > .q-group-remove') ?? progress
  const lastRight = last.getBoundingClientRect().right + parseFloat(getComputedStyle(last).marginRight)
  const slot = progress.querySelector<HTMLElement>(':scope > .q-meter-slot')
  const bar = slot ? slot.getBoundingClientRect().width + HEAD_GAP : 0
  const box = name.getBoundingClientRect()
  const fixed = lastRight - box.left - box.width - fill.getBoundingClientRect().width - bar

  return { room: contentRight - box.left - fixed, name: textWidth(text), cell: parseFloat(getComputedStyle(text).fontSize) }
}

/** How wide a head's years are, and the gap before them: the years drawn (or kept out of the flow) when there are any in it, else their characters' count at one cell each, eX-Zed's pixel face. */
function measureYears(head: HTMLElement, cell: number): { width: number; gap: number } {
  const name = head.querySelector<HTMLElement>(':scope > .name')
  const year = name?.querySelector<HTMLElement>(':scope > .q-year')
  const gap = name ? parseFloat(getComputedStyle(name).columnGap) : HEAD_GAP

  return { width: year ? parseFloat(getComputedStyle(year).width) : (head.dataset.years?.length ?? 0) * cell, gap: Number.isNaN(gap) ? HEAD_GAP : gap }
}

/**
 * Whether one group head keeps its years, against the bar the list chose (X-048, H-050): undefined where the list gave none (a head drawn alone), where the years are laid out inside the title and need no deciding.
 * The head never decides the bar.
 */
export function useGroupHeadYears(row: RefObject<HTMLElement | null>, bar?: GroupBar): boolean | undefined {
  const active = bar !== undefined
  const [years, setYears] = useState(true)
  const current = useRef(true)

  const measure = useCallback(() => {
    const head = row.current
    const measured = head ? measureHead(head) : null
    if (!head || !measured || bar === undefined) return

    const { width, gap } = measureYears(head, measured.cell)
    const next = fitHeadYears({ room: measured.room, name: measured.name, years: width, gap, bar })
    if (next === current.current) return
    current.current = next
    setYears(next)
  }, [row, bar])

  // After every render: the name, the counts, the time and the list's bar are all in them.
  useLayoutEffect(() => {
    if (active) measure()
  })

  // And whatever changes without one: the list's width, the other heads' counts (their slots are one width for all), the face arriving.
  useLayoutEffect(() => {
    const head = row.current
    if (!active || !head) return undefined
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
  }, [active, measure, row])

  return active ? years : undefined
}

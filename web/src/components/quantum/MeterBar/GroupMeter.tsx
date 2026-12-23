import { useLayoutEffect, useRef, useState } from 'react'
import { useDevicePixelRatio } from '../../../lib/useDevicePixelRatio.js'
import { useTheme } from '../DocumentTheme/ThemeContext.js'
import { METER_CELLS, MeterBar, meterCellSizes } from './MeterBar.js'

export interface CellSizes {
  cell: number
  gap: number
}

const barWidth = ({ cell, gap }: CellSizes) => METER_CELLS * (cell + gap) - gap

/** The pitch, in CSS pixels, under which the gap between two cells is 1px instead of 2px; and the smallest pitch (2px cells: 59px in all, H-050's 60). */
const NARROW_GAP_PITCH = 5
const LEAST_PITCH = 3

/** The cell and gap at one pitch of device pixels. */
function atPitch(pitchDevice: number, scale: number): CellSizes {
  const gapDevice = Math.max(1, Math.round((pitchDevice / scale < NARROW_GAP_PITCH ? 1 : 2) * scale))

  return { cell: Math.max(1, pitchDevice - gapDevice) / scale, gap: gapDevice / scale }
}

/**
 * Quantum's group bar in a slot `width` CSS pixels wide (H-050): the designed cells when they fit, else the widest that do, each cell and gap a whole number of device pixels
 * (`meterCellSizes`' reason), and never under the smallest bar.
 */
export function meterFit(width: number, scale: number): CellSizes {
  const full = meterCellSizes(7, scale)
  if (width + 0.5 >= barWidth(full)) return full

  const least = Math.round(LEAST_PITCH * scale)
  for (let pitch = Math.round((full.cell + full.gap) * scale) - 1; pitch > least; pitch -= 1) {
    const sizes = atPitch(pitch, scale)
    if (barWidth(sizes) <= width + 0.5) return sizes
  }

  return atPitch(least, scale)
}

/** eX-Zed's group bar, frame included: the 160px one and the 80px one (X-041). */
export const SPECTRUM_FULL = 164
export const SPECTRUM_SHORT = 84

/** Which of them a head draws, or none: eX-Zed's list decides one for every head (X-044, X-048, `screens/list/useGroupBar.ts`). */
export type SpectrumBar = 'full' | 'short' | 'none'

/** The bar the list chose for every group head: eX-Zed's one of three, or Quantum's width in pixels, a whole number of cells (H-050 as restated). */
export type GroupBar = SpectrumBar | number

/** Quantum's whole bar and its smallest, in CSS pixels at this scale. */
export function groupBarLimits(scale: number): { full: number; least: number } {
  return { full: barWidth(meterCellSizes(7, scale)), least: barWidth(atPitch(Math.round(LEAST_PITCH * scale), scale)) }
}

/** The widest bar of whole cells that fits `width` pixels, as a width: what the list hands every head so that each draws the same bar (`meterFit`). */
export const groupBarFit = (width: number, scale: number): number => barWidth(meterFit(width, scale))

/**
 * The widths the group head's sentence gives its bar's column (ProgressSentence.css). Both themes: one width, the one the list chose for every head (eX-Zed's `bar`, Quantum's pixels). Quantum with none
 * given (a head drawn alone) finds its own, whole while the head has room and shrinking to the smallest before the name is cut.
 */
export function useGroupBarWidths(bar: GroupBar = 'full'): { full: number; least: number } {
  const exzed = useTheme() === 'exzed'
  const scale = useDevicePixelRatio()
  if (typeof bar === 'number') return { full: bar, least: bar }
  if (exzed) {
    const width = bar === 'short' ? SPECTRUM_SHORT : SPECTRUM_FULL

    return { full: width, least: width }
  }

  return groupBarLimits(scale)
}

/**
 * A group head's bar (H-050). Quantum shortens it in whole cells to the width its column has, which comes from the head's other parts and never from the bar drawn in it, so the two cannot chase each other.
 * eX-Zed has two sizes, 160 and 80, never one between, and its head says which (`short`, X-042).
 */
export function GroupMeter({ done, total, short = false }: { done: number; total: number; short?: boolean }) {
  const exzed = useTheme() === 'exzed'
  const scale = useDevicePixelRatio()
  const slot = useRef<HTMLSpanElement>(null)
  const [width, setWidth] = useState(0)

  useLayoutEffect(() => {
    const node = slot.current
    if (!node || exzed) return undefined
    const read = () => {
      // No width is a head that is not laid out: it keeps the bar it had.
      if (node.clientWidth > 0) setWidth(node.clientWidth)
    }
    read()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)
    observer?.observe(node)

    return () => observer?.disconnect()
  }, [exzed])

  return (
    <span className="q-meter-slot" ref={slot}>
      <MeterBar done={done} total={total} short={exzed && short} sizes={!exzed && width > 0 ? meterFit(width, scale) : undefined} />
    </span>
  )
}

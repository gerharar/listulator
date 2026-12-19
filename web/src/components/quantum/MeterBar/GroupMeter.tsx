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
const SPECTRUM_FULL = 164
const SPECTRUM_SHORT = 84

/** The widths the group head's sentence gives its bar's column (ProgressSentence.css): the bar is whole while the head has room for it, and shrinks to the smallest before the name is cut. */
export function useGroupBarWidths(): { full: number; least: number } {
  const exzed = useTheme() === 'exzed'
  const scale = useDevicePixelRatio()
  if (exzed) return { full: SPECTRUM_FULL, least: SPECTRUM_SHORT }

  return { full: barWidth(meterCellSizes(7, scale)), least: barWidth(atPitch(Math.round(LEAST_PITCH * scale), scale)) }
}

/**
 * A group head's bar (H-050, X-041), drawn to the width its column has. Quantum shortens it in whole cells; eX-Zed has two sizes, 160 and 80, never one between. The column's width comes from the
 * head's other parts and never from the bar drawn in it, so the two cannot chase each other.
 */
export function GroupMeter({ done, total }: { done: number; total: number }) {
  const exzed = useTheme() === 'exzed'
  const scale = useDevicePixelRatio()
  const slot = useRef<HTMLSpanElement>(null)
  const [width, setWidth] = useState(0)

  useLayoutEffect(() => {
    const node = slot.current
    if (!node) return undefined
    const read = () => {
      // No width is a head that is not laid out: it keeps the bar it had.
      if (node.clientWidth > 0) setWidth(node.clientWidth)
    }
    read()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)
    observer?.observe(node)

    return () => observer?.disconnect()
  }, [])

  return (
    <span className="q-meter-slot" ref={slot}>
      <MeterBar done={done} total={total} short={exzed && width > 0 && width < SPECTRUM_FULL} sizes={!exzed && width > 0 ? meterFit(width, scale) : undefined} />
    </span>
  )
}

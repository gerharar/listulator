import './MeterBar.css'
import type { CSSProperties } from 'react'
import { copy } from '../../../locale/index.js'
import { finishedBands } from '../art/finishedBanner.js'

export interface MeterState {
  /** `--p`: the share done as a percentage of the bar, unrounded (H-053). */
  p: number
  /** Nothing done, or an empty list: no fill. */
  none: boolean
  full: boolean
}

/**
 * Every bar is one solid bar filled to the exact share done (H-053, owner 2026-12-24; it was 20 cells of 5%, H-024). Whole-number sums: 29 of 100 is 29, never 28.999…. The 3px
 * a started bar always shows and the 3px an unfinished one always leaves empty are the CSS's (`MeterBar.css`), as they depend on the bar's own width.
 */
export function meterState(done: number, total: number): MeterState {
  const full = total > 0 && done >= total
  const none = !total || done <= 0

  return { p: none ? 0 : full ? 100 : (done * 100) / total, none, full }
}

/** eX-Zed's bar is 80, 160 or 320px inside its frame (X-041, X-008); its pixel is 2px (X-053). */
export const SPECTRUM_INSIDE = { short: 80, row: 160, header: 320 } as const

/**
 * eX-Zed's fill in px (X-053): the exact share done, rounded to the nearest pixel of its 2px grid, `2 × round(done / total × width / 2)`; at least 4px once anything is done and at
 * least 4px left empty until everything is (Quantum's 3px rule on the 2px grid). Nothing done, or an empty list: no fill.
 */
export function spectrumFill(done: number, total: number, width: number): number {
  if (!total || done <= 0) return 0
  if (done >= total) return width

  return Math.min(width - 4, Math.max(4, 2 * Math.round((done * width) / (2 * total))))
}

/**
 * The percentage beside the bar (H-024): rounded down, `100%` only when every item is done, `<1%` when something is
 * done but under 1% (a started list never reads 0%), `0%` when nothing is done and on an empty list (owner, 2026-10-31).
 */
export function meterPercent(done: number, total: number): string {
  if (!total || done <= 0) return '0%'
  if (done >= total) return '100%'
  const percent = Math.floor((done * 100) / total)

  return percent === 0 ? '<1%' : `${percent}%`
}

export interface MeterBarProps {
  done: number
  total: number
  /** The list header's size (318 x 18), vs. the row's (178 x 14). */
  big?: boolean
  /** eX-Zed's 80px group-head bar (X-041). */
  short?: boolean
}

/**
 * The bar: a track (`barEmpty`) and, once anything is done, one fill element on it. Quantum sizes the fill from `--p` (the exact share, with its 3px rules, in CSS), eX-Zed from
 * `--fill` (px, on its 2px grid, `spectrumFill`); both are set, each theme reads its own. A finished bar has no fill element: the gold ramp (Quantum) or the four bands (eX-Zed) is the track's.
 */
export function MeterBar({ done, total, big = false, short = false }: MeterBarProps) {
  const { p, none, full } = meterState(done, total)
  const fill = spectrumFill(done, total, short ? SPECTRUM_INSIDE.short : big ? SPECTRUM_INSIDE.header : SPECTRUM_INSIDE.row)
  const className = ['q-meter', big && 'lg', short && 'short', none && 'none', full && 'full'].filter(Boolean).join(' ')

  return (
    <span className={className} style={{ '--p': p, '--fill': `${fill}px` } as CSSProperties} role="img" aria-label={copy.quantum.meter.label(done, total)}>
      {!none && !full && <span className="q-meter-fill" />}
      {short && full && (
        // The finished bar has design's art at 160 and 320 only; the 80px one is drawn by the same rule (the ProgressBar card).
        <svg width={80} height={16} viewBox="0 0 80 16" shapeRendering="crispEdges" aria-hidden="true">
          {finishedBands(80, 16).flatMap((row) => row.bands.map((band, at) => <rect key={`${row.y}-${at}`} x={band.x} y={row.y} width={band.width} height={2} fill={band.fill} />))}
        </svg>
      )}
    </span>
  )
}

export interface PercentLabelProps {
  done: number
  total: number
  /** 15 in the list header, 13 on a My Lists row, 12 on a group head (H-024). */
  px: number
}

/** The percentage right after the bar: mono 600, tabular, `4ch` right-aligned so “100%” fits; gold when done, like the bar. */
export function PercentLabel({ done, total, px }: PercentLabelProps) {
  const full = total > 0 && done >= total

  return (
    <span className={full ? 'q-pct full' : 'q-pct'} style={{ fontSize: px }}>
      {meterPercent(done, total)}
    </span>
  )
}

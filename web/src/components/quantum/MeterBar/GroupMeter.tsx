import { useTheme } from '../DocumentTheme/ThemeContext.js'
import { MeterBar } from './MeterBar.js'

/** Quantum's group bar: the whole bar and the narrowest a list's bars shorten to, in CSS pixels at every screen scale (tokens `meter-w` and `meter-w-min`, H-053); any whole pixel between. */
export const METER_WIDTH = 178
export const METER_WIDTH_MIN = 59

/** eX-Zed's group bar, frame included: the 160px one and the 80px one (X-041). */
export const SPECTRUM_FULL = 164
export const SPECTRUM_SHORT = 84

/** Which of them a head draws, or none: eX-Zed's list decides one for every head (X-044, X-048, `screens/list/useGroupBar.ts`). */
export type SpectrumBar = 'full' | 'short' | 'none'

/** The bar the list chose for every group head: eX-Zed's one of three, or Quantum's width in whole pixels (H-050 as restated, H-053). */
export type GroupBar = SpectrumBar | number

/** Quantum's whole bar and its smallest, in CSS pixels. */
export function groupBarLimits(): { full: number; least: number } {
  return { full: METER_WIDTH, least: METER_WIDTH_MIN }
}

/** The widest whole-pixel bar that fits `width` pixels, from the smallest to the whole one: what the list hands every head so that each draws the same bar. */
export const groupBarFit = (width: number): number => Math.min(METER_WIDTH, Math.max(METER_WIDTH_MIN, Math.floor(width + 0.5)))

/**
 * The widths the group head's sentence gives its bar's column (ProgressSentence.css). Both themes: one width, the one the list chose for every head (eX-Zed's `bar`, Quantum's pixels). Quantum with none
 * given (a head drawn alone) finds its own, whole while the head has room and shrinking to the smallest before the name is cut.
 */
export function useGroupBarWidths(bar: GroupBar = 'full'): { full: number; least: number } {
  const exzed = useTheme() === 'exzed'
  if (typeof bar === 'number') return { full: bar, least: bar }
  if (exzed) {
    const width = bar === 'short' ? SPECTRUM_SHORT : SPECTRUM_FULL

    return { full: width, least: width }
  }

  return groupBarLimits()
}

/**
 * A group head's bar (H-050, H-053). Quantum's fills its slot, whose width the head's other parts and the list's choice give it (ProgressSentence.css), anything from the smallest bar to the whole one; the
 * bar's own width never decides it, so the two cannot chase each other. eX-Zed has two sizes, 160 and 80, never one between, and its head says which (`short`, X-042).
 */
export function GroupMeter({ done, total, short = false }: { done: number; total: number; short?: boolean }) {
  const exzed = useTheme() === 'exzed'

  return (
    <span className="q-meter-slot">
      <MeterBar done={done} total={total} short={exzed && short} />
    </span>
  )
}

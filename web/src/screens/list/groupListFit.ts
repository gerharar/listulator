import { SPECTRUM_FULL, SPECTRUM_SHORT, type SpectrumBar } from '../../components/quantum/MeterBar/GroupMeter.js'
import type { Language } from '../../lib/preferences/language.js'
import { NARROW_LIST_WIDTH } from './useNarrowList.js'

/**
 * What a narrow list does to its group heads, decided once for the whole list from every group's head (X-044, H-050 amended): rows never fall out of alignment, so only a name's own "…" is per head. Pure: it takes
 * each head's room and text widths, never what is drawn now, so a list that gets wider takes the steps back in reverse. Not wired in yet (Phase 64.4 eX-Zed, 64.5 Quantum).
 */
export interface HeadRoom {
  /** What the name, the years and the bar share: the head's room less its fixed parts and the gaps between those three. */
  room: number
  /** The whole name's width. */
  name: number
  /** The width of the name's first nine characters. */
  floor: number
  /** The years' width with the gap before them; 0 for a head without. */
  years: number
}

/**
 * eX-Zed's group bars shorten only in a list narrower than this, one figure a language (X-047: the longest time text is longer in German and Russian). English is design's; the other two are the dev's calculation,
 * to be replaced by what 64.4 measures. A language without a figure does not type-check.
 */
export const EXZED_BAR_CUTOFF = { en: 1416, de: 1544, ru: 1544 } satisfies Record<Language, number>

const fits = (head: HeadRoom, width: number) => width <= head.room + 0.5

/** How far one head alone would have to go (X-047 item 3). The list takes the furthest. */
const WHOLE = 0
const SHORT_BAR = 1
const NO_YEARS = 2
const CUT_NAME = 3
const NO_BAR = 4

function exzedStep(head: HeadRoom): number {
  if (fits(head, head.name + head.years + SPECTRUM_FULL)) return WHOLE
  if (fits(head, head.name + head.years + SPECTRUM_SHORT)) return SHORT_BAR
  if (fits(head, head.name + SPECTRUM_SHORT)) return NO_YEARS
  if (fits(head, Math.min(head.name, head.floor) + SPECTRUM_SHORT)) return CUT_NAME

  return NO_BAR
}

/**
 * eX-Zed (X-044): every bar 160 to 80, then every head's years off, then names cut down to nine characters, then every bar gone. A head past a step takes the whole list past it: one long name without years
 * still drops the years of the others.
 */
export function fitExzedList(heads: readonly HeadRoom[], { listWidth, language }: { listWidth: number; language: Language }): { bar: SpectrumBar; years: boolean } {
  if (listWidth >= EXZED_BAR_CUTOFF[language]) return { bar: 'full', years: true }
  const step = heads.reduce((furthest, head) => Math.max(furthest, exzedStep(head)), WHOLE)

  return { bar: step === WHOLE ? 'full' : step === NO_BAR ? 'none' : 'short', years: step < NO_YEARS }
}

/**
 * Quantum (H-050 amended): every bar shortens to the width the head with the least room needs, down to `least`; then every head's years go, when one cannot show nine characters of its name with its own. `bar` is
 * the width the bar's column gets, which `meterFit` rounds to whole cells.
 */
export function fitQuantumList(heads: readonly HeadRoom[], { listWidth, full, least }: { listWidth: number; full: number; least: number }): { bar: number; years: boolean } {
  if (listWidth >= NARROW_LIST_WIDTH) return { bar: full, years: true }
  const spare = heads.reduce((smallest, head) => Math.min(smallest, head.room - head.name - head.years), full)
  const years = heads.every((head) => head.years === 0 || fits(head, Math.min(head.name, head.floor) + head.years + least))

  return { bar: Math.max(least, spare), years }
}

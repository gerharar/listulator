import { SPECTRUM_FULL, SPECTRUM_SHORT, type SpectrumBar } from '../../components/quantum/MeterBar/GroupMeter.js'
import type { Language } from '../../lib/preferences/language.js'
import { NARROW_LIST_WIDTH } from './useNarrowList.js'

/**
 * What a narrow list does to its group heads, decided once for the whole list from every group's head (X-044, H-050 amended): rows never fall out of alignment, so only a name's own "…" is per head. Pure: it takes
 * each head's room and text widths, never what is drawn now, so a list that gets wider takes the steps back in reverse. Quantum's is not wired in yet (Phase 64.5).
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
 * eX-Zed's group bars shorten only in a list narrower than this, one figure a language (X-047, X-048): the narrowest list where, the rail open and every bar 160, a head has room for about 20 characters of name beside
 * the language's longest time text. Design's figures; 64.4 measures them and the measured numbers win. A language without a figure does not type-check.
 */
export const EXZED_BAR_CUTOFF = { en: 1408, de: 1536, ru: 1536 } satisfies Record<Language, number>

const fits = (head: HeadRoom, width: number) => width <= head.room + 0.5

/**
 * eX-Zed (X-044 as restated by X-048): the list decides only the bar, from every head. Every bar 160 while each head shows its name and years whole beside it; else every bar 80 while each head keeps nine characters of
 * name beside it; else every bar gone (the % stays). A head's years never decide it: they drop on that head alone (`fitHeadYears`), as its name's "…" is its own. At and above the cutoff nothing is taken.
 */
export function fitExzedBar(heads: readonly HeadRoom[], { listWidth, language }: { listWidth: number; language: Language }): SpectrumBar {
  if (listWidth >= EXZED_BAR_CUTOFF[language]) return 'full'
  if (heads.every((head) => fits(head, head.name + head.years + SPECTRUM_FULL))) return 'full'

  return heads.every((head) => fits(head, Math.min(head.name, head.floor) + SPECTRUM_SHORT)) ? 'short' : 'none'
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

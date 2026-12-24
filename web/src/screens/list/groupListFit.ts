import { SPECTRUM_FULL, SPECTRUM_SHORT, type SpectrumBar } from '../../components/quantum/MeterBar/GroupMeter.js'
import type { Language } from '../../lib/preferences/language.js'

/**
 * What a narrow list does to its group heads, decided once for the whole list from every group's head (X-044, H-050 amended): rows never fall out of alignment, so only a name's own "…" is per head. Pure: it takes
 * each head's room and text widths, never what is drawn now, so a list that gets wider takes the steps back in reverse. 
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
 * the language's longest time text. Design's figures (X-050 item 2: X-048's 1408 and 1536 less the 32px a row no longer indents); measured in 64.4 (1404 and 1532) and again in BL-245 (a head's room grew by exactly 32px: 1372 and 1500, on the 8px grid of windows 1376 and 1504), and the measured numbers win. A language without a figure does not type-check.
 */
export const EXZED_BAR_CUTOFF = { en: 1376, de: 1504, ru: 1504 } satisfies Record<Language, number>

/**
 * Quantum's group bars shorten only in a list narrower than this, in every language (H-050 as changed 2026-12-23, the owner). The rail and the Add row keep `NARROW_LIST_WIDTH` (960): this is the bar's own figure,
 * where a head has room for its name and years beside the whole bar (1010 German and Russian with the longest time, 990 with an ordinary one, measured 2026-12-23; room for about 20 characters of name from 1020).
 */
export const QUANTUM_BAR_CUTOFF = 1080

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
 * Quantum (H-050 as restated): below a 1080px list (`QUANTUM_BAR_CUTOFF`) every bar shortens to one width, the one the head with the least room needs for its whole name and years beside it, never under `least`; at 1080 and wider every bar is
 * `full`. The list decides only this width; a head's years and name are its own (`fitHeadYears`). The width is a figure in pixels, which the caller rounds to whole cells (`groupBarFit`).
 */
export function fitQuantumBar(heads: readonly HeadRoom[], { listWidth, full, least }: { listWidth: number; full: number; least: number }): number {
  if (listWidth >= QUANTUM_BAR_CUTOFF) return full
  const spare = heads.reduce((smallest, head) => Math.min(smallest, head.room - head.name - head.years), full)

  return Math.max(least, spare)
}

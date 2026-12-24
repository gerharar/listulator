import { SPECTRUM_FULL, SPECTRUM_SHORT, type SpectrumBar } from '../../components/quantum/MeterBar/GroupMeter.js'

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

const fits = (head: HeadRoom, width: number) => width <= head.room + 0.5

/**
 * eX-Zed (X-044 as restated by X-048, X-052: no cutoff, the owner, 2026-12-24; BL-254): the list decides only the bar, from every head, at any list width in any language. Every bar 160 while each head shows its name and
 * years whole beside it; else every bar 80 while each head keeps nine characters of name beside it (a shorter name whole); else every bar gone (the % stays). A head's years never decide it: they drop on that head
 * alone (`fitHeadYears`), as its name's "…" is its own. The one step that can lose text while a list widens is the bars' return, none to 80: a name gives back up to 5 characters there (X-052 item 3), which no width
 * between 80 and none could draw away. The rail folds at 960 (`NARROW_LIST_WIDTH`), which is not the bar's.
 */
export function fitExzedBar(heads: readonly HeadRoom[]): SpectrumBar {
  if (heads.every((head) => fits(head, head.name + head.years + SPECTRUM_FULL))) return 'full'

  return heads.every((head) => fits(head, Math.min(head.name, head.floor) + SPECTRUM_SHORT)) ? 'short' : 'none'
}

/**
 * Quantum (H-050 as changed 2026-12-24, the owner; BL-253): at any list width every bar has one width, the one the head with the least room needs for its whole name and years beside it, never over `full` and never
 * under `least`; so it is `full` while every head fits and shortens only when one does not. There is no cutoff: any cutoff makes a list that gets wider lose text where the bars jump back to full. The list decides
 * only this width; a head's years and name are its own (`fitHeadYears`). The width is a figure in pixels, which the caller rounds to a whole pixel (`groupBarFit`). The rail and the Add row's second line keep
 * `NARROW_LIST_WIDTH` (960); that is not the bar's.
 */
export function fitQuantumBar(heads: readonly HeadRoom[], { full, least }: { full: number; least: number }): number {
  const spare = heads.reduce((smallest, head) => Math.min(smallest, head.room - head.name - head.years), full)

  return Math.max(least, spare)
}

/**
 * Moebius's thirteen skins (design M-002), stored and set on `<html>` **by number, never by name**: `moebius-01` is design's `s01`. The first eleven are
 * dark, 12 (Altair) and 13 (Barren) light. Their names arrive with Settings (72.1).
 */
export const MOEBIUS_SKINS = [
  'moebius-01',
  'moebius-02',
  'moebius-03',
  'moebius-04',
  'moebius-05',
  'moebius-06',
  'moebius-07',
  'moebius-08',
  'moebius-09',
  'moebius-10',
  'moebius-11',
  'moebius-12',
  'moebius-13',
] as const

export type MoebiusSkin = (typeof MOEBIUS_SKINS)[number]

/** What an unknown stored key is drawn as. */
export const DEFAULT_MOEBIUS_SKIN: MoebiusSkin = 'moebius-01'

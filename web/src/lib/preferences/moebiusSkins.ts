/**
 * Moebius's thirteen skins (design M-002), stored and set on `<html>` **by number, never by name**: `moebius-01` is design's `s01`. The first eleven are
 * dark, 12 (Altair) and 13 (Barren) light.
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

/** The skins' names (M-002). Names are not translated. */
export const MOEBIUS_SKIN_NAMES: Readonly<Record<MoebiusSkin, string>> = {
  'moebius-01': 'Deus',
  'moebius-02': 'Stasis',
  'moebius-03': 'Hurlant',
  'moebius-04': 'Blade',
  'moebius-05': 'Cell',
  'moebius-06': 'Derelict',
  'moebius-07': 'Trench',
  'moebius-08': 'Venus',
  'moebius-09': 'Slumber',
  'moebius-10': 'Ochros',
  'moebius-11': 'Nox',
  'moebius-12': 'Altair',
  'moebius-13': 'Barren',
}

export const MOEBIUS_LIGHT_SKINS: readonly MoebiusSkin[] = ['moebius-12', 'moebius-13']

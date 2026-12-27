import type { PreferencesStore } from './store.js'

/** The shapes of Moebius's header ramp (M-002); `straight` is also what an unknown value is drawn as. */
export const MOEBIUS_FILLS = ['straight', 'slant', 'sun'] as const

export type MoebiusFill = (typeof MOEBIUS_FILLS)[number]

/** Moebius's three options (Settings → Theme, shown under Moebius only): tape on the window's corners, dashed disabled controls, and the header's ramp. */
export interface MoebiusOptions {
  tape: boolean
  dashed: boolean
  fill: MoebiusFill
}

export const DEFAULT_MOEBIUS_OPTIONS: MoebiusOptions = { tape: true, dashed: false, fill: 'straight' }

const keyOf = (name: keyof MoebiusOptions): string => `moebius.${name}`

const YES = new Set(['true', 'on', 'yes', '1'])
const NO = new Set(['false', 'off', 'no', '0'])

/** A clear yes or no, as text or as the boolean or number a hand edit of the desktop's file leaves; anything else is the default. */
function flag(stored: unknown, fallback: boolean): boolean {
  if (stored === true || stored === 1) return true
  if (stored === false || stored === 0) return false
  if (typeof stored !== 'string') return fallback

  const word = stored.trim().toLowerCase()
  return YES.has(word) ? true : NO.has(word) ? false : fallback
}

/** The stored options. Nothing is written by reading, and a store that cannot be read gives the defaults. */
export async function resolveMoebiusOptions(store: PreferencesStore): Promise<MoebiusOptions> {
  try {
    const [tape, dashed, fill]: unknown[] = await Promise.all([store.get(keyOf('tape')), store.get(keyOf('dashed')), store.get(keyOf('fill'))])

    return {
      tape: flag(tape, DEFAULT_MOEBIUS_OPTIONS.tape),
      dashed: flag(dashed, DEFAULT_MOEBIUS_OPTIONS.dashed),
      fill: MOEBIUS_FILLS.find((known) => known === fill) ?? DEFAULT_MOEBIUS_OPTIONS.fill,
    }
  } catch {
    return DEFAULT_MOEBIUS_OPTIONS
  }
}

export async function setMoebiusOption<Name extends keyof MoebiusOptions>(store: PreferencesStore, name: Name, value: MoebiusOptions[Name]): Promise<void> {
  try {
    await store.set(keyOf(name), String(value))
  } catch {
    // Not remembering the choice is not worth breaking Settings for.
  }
}

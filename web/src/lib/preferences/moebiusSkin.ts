import type { PreferencesStore } from './store.js'
import { DEFAULT_MOEBIUS_SKIN, MOEBIUS_SKINS, type MoebiusSkin } from './moebiusSkins.js'

/** Moebius's skin under its own key, as eX-Zed's is: each theme remembers its own, and a build that does not know Moebius never meets its values. */
const MOEBIUS_SKIN_KEY = 'moebiusSkin'

export function isMoebiusSkin(value: unknown): value is MoebiusSkin {
  return MOEBIUS_SKINS.some((skin) => skin === value)
}

/**
 * The stored Moebius skin. With nothing stored, one of all thirteen at random, stored at once (`DESIGN.md` section 5 rule 3). An unknown key, or a store
 * that cannot be read or written, is `moebius-01`, and an unknown value is left as it is, in case it came from a newer build.
 */
export async function resolveMoebiusSkin(store: PreferencesStore, random: () => number = Math.random): Promise<MoebiusSkin> {
  try {
    const stored = await store.get(MOEBIUS_SKIN_KEY)
    if (isMoebiusSkin(stored)) return stored
    if (stored !== undefined) return DEFAULT_MOEBIUS_SKIN

    const picked = MOEBIUS_SKINS[Math.floor(random() * MOEBIUS_SKINS.length)]!
    await store.set(MOEBIUS_SKIN_KEY, picked)
    return picked
  } catch {
    return DEFAULT_MOEBIUS_SKIN
  }
}

export async function setMoebiusSkin(store: PreferencesStore, skin: MoebiusSkin): Promise<void> {
  await store.set(MOEBIUS_SKIN_KEY, skin)
}

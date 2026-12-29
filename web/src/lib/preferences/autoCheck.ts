import type { PreferencesStore } from './store.js'

/**
 * 58.8, the owner's request of 2026-12-10: whether the app looks at the lists that have a source, by itself, when it starts, and adds what is new (H-062; at
 * most once a day: `updateCheck.ts`). The key `updates:auto` in the desktop's `preferences.json`, or the same key in the browser's `localStorage`;
 * the Settings checkbox "Add new items to my lists at start" reads and writes it. **On by default**: only a clear no turns it off.
 */
export const AUTO_CHECK_KEY = 'updates:auto'

const NO = new Set(['false', 'off', 'no', '0'])

/**
 * Off only for a clear no. The desktop's file can hold a boolean or a number (a hand edit writes `false`), the browser's storage only text, so both are read; anything else, and a
 * store that cannot be read, is on: a broken store must never be what stops the check, and never an error on the first screen.
 */
export async function resolveAutoCheck(store: PreferencesStore): Promise<boolean> {
  try {
    const stored: unknown = await store.get(AUTO_CHECK_KEY)
    if (stored === false || stored === 0) return false

    return !(typeof stored === 'string' && NO.has(stored.trim().toLowerCase()))
  } catch {
    return true
  }
}

/** The checkbox's write: the text `true` or `false`. A store that cannot write is a quiet no-op: the choice then lasts until the app is closed. */
export async function setAutoCheck(store: PreferencesStore, on: boolean): Promise<void> {
  try {
    await store.set(AUTO_CHECK_KEY, String(on))
  } catch {
    // Not remembering the choice is not worth breaking Settings for.
  }
}

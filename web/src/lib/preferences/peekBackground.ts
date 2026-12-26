import type { PreferencesStore } from './store.js'

/**
 * Canvas H-054, item 6: whether the right button held on the background hides the app. The key `peekBackground` in the desktop's `preferences.json`,
 * or the same key in the browser's `localStorage`: the Settings → Screen checkbox "Peek at the background" reads and writes it. **On by default**:
 * only a clear no turns it off.
 */
export const PEEK_BACKGROUND_KEY = 'peekBackground'

const NO = new Set(['false', 'off', 'no', '0'])

/**
 * Off only for a clear no. The desktop's file can hold a boolean or a number (a hand edit writes `false`), the browser's storage only text, so both
 * are read; anything else, and a store that cannot be read, is on and never an error on the first screen.
 */
export async function resolvePeekBackground(store: PreferencesStore): Promise<boolean> {
  try {
    const stored: unknown = await store.get(PEEK_BACKGROUND_KEY)
    if (stored === false || stored === 0) return false

    return !(typeof stored === 'string' && NO.has(stored.trim().toLowerCase()))
  } catch {
    return true
  }
}

/** The checkbox's write: the text `true` or `false`. A store that cannot write is a quiet no-op: the choice then lasts until the app is closed. */
export async function setPeekBackground(store: PreferencesStore, on: boolean): Promise<void> {
  try {
    await store.set(PEEK_BACKGROUND_KEY, String(on))
  } catch {
    // Not remembering the choice is not worth breaking Settings for.
  }
}

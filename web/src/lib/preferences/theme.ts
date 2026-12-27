import type { PreferencesStore } from './store.js'

/**
 * The app's themes: Quantum, eX-Zed (the ZX Spectrum look, Phase 48) and Moebius (3.0, M-001). A theme is the drawing; a skin (`skin.ts`) is a colour
 * set inside it.
 */
export const THEMES = ['quantum', 'exzed', 'moebius'] as const

export type Theme = (typeof THEMES)[number]

/** The themes Settings offers. Moebius joins them when it is drawn (task 72.1); until then a stored `moebius` comes only from editing preferences. */
export const OFFERED_THEMES = ['quantum', 'exzed'] as const satisfies readonly Theme[]

export type OfferedTheme = (typeof OFFERED_THEMES)[number]

/** Not `listulator:theme`: that was the old six-theme system's key and is never read. */
const THEME_KEY = 'theme'

export function isTheme(value: unknown): value is Theme {
  return THEMES.some((theme) => theme === value)
}

/** Anything but a known theme (nothing stored, an old or mistyped value, a store that cannot be read) is Quantum: the app must always start. */
export async function resolveTheme(store: PreferencesStore): Promise<Theme> {
  try {
    const stored = await store.get(THEME_KEY)
    return isTheme(stored) ? stored : 'quantum'
  } catch {
    return 'quantum'
  }
}

export async function setTheme(store: PreferencesStore, theme: Theme): Promise<void> {
  await store.set(THEME_KEY, theme)
}

/**
 * The theme the app is drawn in: the stored one, except eX-Zed on a touch-only device, which is Quantum there (design, answer 8: eX-Zed needs a mouse; Moebius does
 * not, M-002). What is stored is only read here and never rewritten, because the preference may be shared with a desktop that does have the pointer.
 */
export function effectiveTheme(stored: Theme, finePointer: boolean): Theme {
  return !finePointer && stored === 'exzed' ? 'quantum' : stored
}

import type { ReactNode } from 'react'
import { useTheme } from '../DocumentTheme/ThemeContext.js'

/**
 * Moebius's three round glyphs (M-008, the Glyph card): (i) about content, (?) about the app, (!) a refusal or a fault. Drawn by `moebius-controls.css`;
 * the other themes keep the icon given as `fallback`. Decoration: the control or the sentence beside it says what it is.
 */
export function RoundGlyph({ mark, fallback }: { mark: 'i' | '?' | '!'; fallback: ReactNode }) {
  if (useTheme() !== 'moebius') return fallback
  return (
    <span className={mark === '!' ? 'q-gl bang' : 'q-gl'} aria-hidden="true">
      {mark}
    </span>
  )
}

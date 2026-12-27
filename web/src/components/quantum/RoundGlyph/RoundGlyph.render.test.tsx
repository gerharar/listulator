import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ThemeContext } from '../DocumentTheme/ThemeContext.js'
import { RoundGlyph } from './RoundGlyph.js'

/** Task 71.3 (the Glyph card): Moebius's three round marks stand where the other themes draw an icon. */
describe('RoundGlyph', () => {
  const draw = (theme: 'quantum' | 'exzed' | 'moebius') =>
    renderToStaticMarkup(
      <ThemeContext.Provider value={theme}>
        <RoundGlyph mark="!" fallback={<svg data-fallback />} />
      </ThemeContext.Provider>,
    )

  it('is the mark under Moebius, hidden from a screen reader, which the control’s own name serves', () => {
    expect(draw('moebius')).toBe('<span class="q-gl bang" aria-hidden="true">!</span>')
  })

  it('is the given icon under the other themes', () => {
    for (const theme of ['quantum', 'exzed'] as const) expect(draw(theme)).toBe('<svg data-fallback="true"></svg>')
  })
})

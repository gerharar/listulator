import { describe, expect, it } from 'vitest'
import { declared, read } from './cssGuard.js'

/**
 * The foot of List Vault's category column (H-036, X-016) holds the Changelog link, whose size is the foot's (the family of links takes `inherit`,
 * exzed-checkbox-links.css), so eX-Zed's foot must set the 16px on 24px lines of its type or the link inherits an odd size from the layer around it:
 * the sweep found 15px on 2026-12-10 (Checkpoint J), which is off the pixel grid.
 */
describe('eX-Zed’s List Vault foot', () => {
  const css = read('styles/theme/exzed-vault.css')

  it('sets the theme’s type: 16px on 24px lines', () => {
    expect(declared(css, 'html.theme-exzed .q-vb-foot', 'font-size')).toBe('16px')
    expect(declared(css, 'html.theme-exzed .q-vb-foot', 'line-height')).toBe('24px')
  })
})

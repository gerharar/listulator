import { describe, expect, it } from 'vitest'
import { declarations, definitions, plain, read, stylesheets } from './cssGuard.js'

/**
 * Phase 66.2 (M-001): the title and subtitle roles take their family from `--font-title`, so a theme whose titles have their own face (Moebius: Jura)
 * sets one value. Quantum's and eX-Zed's titles are their sans family.
 */
const rules = stylesheets().flatMap((file) =>
  declarations(read(file))
    .filter((d) => d.property === 'font' && /var\(--type-(sub)?title\)/.test(d.value))
    .map((d) => ({ at: `${file} | ${d.selector}`, value: d.value })),
)

describe('the title font is a token (66.2)', () => {
  it('is the sans family in both themes', () => {
    expect(definitions('--font-title', ['styles/theme/contract.css', 'styles/theme/exzed.css']).map(plain)).toEqual(['var(--font-sans)', 'var(--font-sans)'])
  })

  it('has every title and subtitle rule read it', () => {
    expect(rules.length).toBeGreaterThanOrEqual(14)
    expect(rules.filter((rule) => !/var\(--type-(sub)?title\) var\(--font-title\)/.test(rule.value))).toEqual([])
  })
})

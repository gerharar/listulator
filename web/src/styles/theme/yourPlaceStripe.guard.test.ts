import { describe, expect, it } from 'vitest'
import { declarations, definitions, plain, read, stylesheets } from './cssGuard.js'

/**
 * Phase 61, task 61.3 (H-042, owner 2026-12-05): the left stripe means *your place* and nothing else. The List Vault's current category and a pulsing row draw the same 3px bar, `c-current`'s `bar` slot
 * (Quantum: the accent); a completed group head draws none (its `ink2` bar, `.q-group.complete::before`, is gone: it is told by its ink and its ticked box); a hover is never a stripe, so the jump rail's
 * stub and fold (the last hover that took `c-current`) read the `hover` wash.
 */
describe('the stripe means your place (61.3, H-042)', () => {
  // 66.3 (M-001): the bar's width is a token, so a theme with a wider stripe (Moebius: 6px) sets one value.
  it('has the stripe’s width in one token, 3px in both themes', () => {
    expect(definitions('--stripe-w', ['styles/theme/contract.css', 'styles/theme/exzed.css']).map(plain)).toEqual(['3px', '3px'])
  })

  it('draws no bar on a completed group head', () => {
    const spine = read('screens/list/Spine.css')
    expect(spine).not.toMatch(/\.q-group\.complete\s*::?before/)
    // The class itself stays: a completed group's ink is `ink2`.
    expect(spine).toMatch(/\.q-group\.complete\s*\{[^}]*color:\s*var\(--c-text-2-ink\)/)
  })

  it('has the List Vault’s current category draw `c-current`’s bar', () => {
    expect(definitions('--e-vb-sel', ['styles/theme/contract.css']).map(plain)).toEqual(['inset var(--stripe-w) 0 0 var(--c-current-bar)'])
    expect(read('components/quantum/VaultBrowser/VaultBrowser.css')).toMatch(/\.q-vb-cat\.on\s*\{[^}]*box-shadow:\s*var\(--e-vb-sel\)/)
    // eX-Zed draws the row as inverse video: no stripe.
    expect(definitions('--e-vb-sel', ['styles/theme/exzed.css']).map(plain)).toEqual(['none'])
  })

  it('has a pulsing row draw the same bar, the same width, in the same colour', () => {
    const lit = declarations(read('screens/list/Spine.css')).filter((d) => d.keyframes && d.property === 'box-shadow')
    // Lit, then clear: the bar goes with the wash.
    expect(lit.map((d) => plain(d.value))).toEqual(['inset var(--stripe-w) 0 0 var(--c-current-bar)', 'inset var(--stripe-w) 0 0 transparent'])
  })

  it('has no hover that draws a stripe', () => {
    const found = stylesheets().flatMap((path) =>
      declarations(read(path))
        .filter((d) => /:hover/.test(d.selector) && d.property === 'box-shadow' && /^inset\s+[1-9]\d*px\s+0\s+0\b/.test(plain(d.value)))
        .map((d) => `${path} | ${d.selector}`),
    )
    expect(found).toEqual([])
  })

  it('has the jump rail’s stub and fold take the `hover` wash on hover, not `fill` (design: the stub is c-hover, the stripe is never hover)', () => {
    const rail = declarations(read('screens/list/JumpRail.css'))
    for (const selector of ['.q-rail-stub:hover', '.q-rail-fold:hover']) {
      expect(rail.filter((d) => d.selector === selector && d.property === 'background').map((d) => d.value)).toEqual(['var(--c-hover-ground)'])
    }
  })
})

import { describe, expect, it } from 'vitest'
import { customProperties, declarations, plain, read } from './cssGuard.js'

/**
 * Task 54.2 (Phase 54, the owner's option 1): a theme's type is a token value, not a rule of its own. Each Quantum type set of an element is a token in
 * `contract.css` holding Quantum's literal, character for character; the component reads it; `exzed.css` gives eX-Zed's value; and eX-Zed's stylesheet for
 * that element no longer sets the type. One component family per task; this file grows by one `describe` a family.
 *
 * The naming (written once, in `contract.css`): `--type-<element>` holds what Quantum's `font:` shorthand held before the family (weight, size, line
 * height: `600 13px/1`), and the component keeps `var(--font-sans)` itself, so the shorthand still resets `font-variant-numeric` and a skin's font still
 * reaches it; `--type-<element>-size`, `-weight`, `-line` and `-tracking` hold a longhand Quantum writes alone. A type token's value never holds a `var()`.
 */
const contract = customProperties(read('styles/theme/contract.css'))
const exzed = customProperties(read('styles/theme/exzed.css'))

/** The declarations of the rules whose whole selector list is exactly `selector`. */
const ruleOf = (path: string, selector: string) => declarations(read(path)).filter((d) => plain(d.selector) === plain(selector))
const valueOf = (path: string, selector: string, property: string) => ruleOf(path, selector).find((d) => d.property === property)?.value

/** The type properties eX-Zed's own rules set on these elements (any selector in a rule's list whose theme-free form is one of `bases`). */
const TYPE = /^(font|font-size|font-weight|line-height|font-style)$/
function exzedTypeOn(path: string, bases: readonly string[]): string[] {
  return declarations(read(path))
    .filter((d) => TYPE.test(d.property))
    .flatMap((d) =>
      d.selector
        .split(',')
        .map((s) => s.trim().replace(/^html\.theme-exzed\s+/, ''))
        .filter((base) => bases.includes(base))
        .map((base) => `${base} { ${d.property}: ${d.value} }`),
    )
}

describe('the type tokens (54.2)', () => {
  it('never hold a var(): the component adds the family itself', () => {
    const nested = [...contract, ...exzed].filter(([token, values]) => token.startsWith('--type-') && values.some((v) => v.includes('var(')))

    expect(nested.map(([token]) => token)).toEqual([])
  })
})

describe('the buttons’ type (54.2, `Button.css` and `exzed-buttons.css`)', () => {
  const BUTTON = 'components/quantum/Button/Button.css'

  it('is read from a token in each Quantum rule that sets it', () => {
    expect(valueOf(BUTTON, '.q-btn', 'font')).toBe('var(--type-btn) var(--font-sans)')
    expect(valueOf(BUTTON, '.q-btn.primary', 'font-size')).toBe('var(--type-btn-primary-size)')
    expect(valueOf(BUTTON, '.q-btn.primary.sm', 'font-size')).toBe('var(--type-btn-primary-sm-size)')
  })

  it('keeps Quantum’s literals in the contract and gives eX-Zed’s in exzed.css', () => {
    expect(contract.get('--type-btn')).toEqual(['600 13px/1'])
    expect(contract.get('--type-btn-primary-size')).toEqual(['14px'])
    expect(contract.get('--type-btn-primary-sm-size')).toEqual(['13px'])
    expect(exzed.get('--type-btn')).toEqual(['400 16px/16px'])
    expect(exzed.get('--type-btn-primary-size')).toEqual(['16px'])
    expect(exzed.get('--type-btn-primary-sm-size')).toEqual(['16px'])
  })

  it('gives the ⋯ menu’s rows a token of their own: Quantum’s `.q-pop-menu button` (AppHeader.css) outranks `.q-btn`, so the rows are their own element', () => {
    // Before 54.2 eX-Zed's `html.theme-exzed .q-btn` outranked AppHeader's rule; with the type on `.q-btn` as a token it no longer does (the identity
    // run showed it: the rows went 400 16px/16px to 600 13px/1 in eX-Zed). Quantum's value is what the rows computed from AppHeader's rule.
    expect(valueOf('screens/list/ListMorePopover.css', '.q-pop-menu .q-btn', 'font')).toBe('var(--type-pop-menu-btn) var(--font-sans)')
    expect(contract.get('--type-pop-menu-btn')).toEqual(['600 13px/1'])
    expect(exzed.get('--type-pop-menu-btn')).toEqual(['400 16px/16px'])
  })

  it('is no longer set by eX-Zed’s button rules', () => {
    expect(exzedTypeOn('styles/theme/exzed-buttons.css', ['.q-btn', '.q-btn.primary', '.q-btn.primary.sm'])).toEqual([])
  })
})

describe('the Home rows’ type (54.2, `HomeRow.css` and `exzed-home.css`)', () => {
  const HOME = 'components/quantum/HomeRow/HomeRow.css'

  it('is read from a token in each Quantum rule that sets it, the family kept in the rule', () => {
    expect(valueOf(HOME, '.q-home-row .title', 'font')).toBe('var(--type-home-title) var(--font-sans)')
    expect(valueOf(HOME, '.q-home-count', 'font')).toBe('var(--type-home-count) var(--font-mono)')
  })

  it('keeps Quantum’s literals in the contract and gives eX-Zed’s in exzed.css', () => {
    expect(contract.get('--type-home-title')).toEqual(['500 15px/1.25'])
    expect(contract.get('--type-home-count')).toEqual(['500 13px/1'])
    expect(exzed.get('--type-home-title')).toEqual(['400 16px/16px'])
    expect(exzed.get('--type-home-count')).toEqual(['400 16px/16px'])
  })

  it('is no longer set by eX-Zed’s Home rules', () => {
    expect(exzedTypeOn('styles/theme/exzed-home.css', ['.q-home-row .title', '.q-home-count'])).toEqual([])
  })
})

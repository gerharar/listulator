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

describe('About’s update block type (54.2, `AboutScreen.css` and `exzed-about-status.css`)', () => {
  const ABOUT = 'screens/about/AboutScreen.css'
  const STATUS = 'styles/theme/exzed-about-status.css'

  it('is read from a token in each Quantum rule that sets it, the family kept in the rule', () => {
    expect(valueOf(ABOUT, '.q-about-update-text', 'font-size')).toBe('var(--type-about-update-text-size)')
    expect(valueOf(ABOUT, '.q-about-update-text', 'line-height')).toBe('var(--type-about-update-text-line)')
    // Quantum's version line is mono; eX-Zed drew it in the status's font, which is the same font: its --font-sans and --font-mono are one family.
    expect(valueOf(ABOUT, '.q-about-version-line', 'font')).toBe('var(--type-about-version) var(--font-mono)')
    expect(valueOf(ABOUT, '.q-about-update-notice', 'font')).toBe('var(--type-about-notice) var(--font-sans)')
  })

  it('keeps Quantum’s literals in the contract and gives eX-Zed’s in exzed.css', () => {
    expect(contract.get('--type-about-update-text-size')).toEqual(['13.5px'])
    expect(contract.get('--type-about-update-text-line')).toEqual(['1.4'])
    expect(contract.get('--type-about-version')).toEqual(['500 12.5px/1.4'])
    expect(contract.get('--type-about-notice')).toEqual(['400 12.5px/1.4'])
    expect(exzed.get('--type-about-update-text-size')).toEqual(['16px'])
    expect(exzed.get('--type-about-update-text-line')).toEqual(['24px'])
    expect(exzed.get('--type-about-version')).toEqual(['400 16px/24px'])
    expect(exzed.get('--type-about-notice')).toEqual(['400 16px/24px'])
  })

  it('is no longer set by eX-Zed’s About rules (the notice’s line height too, which the inventory sorted as B)', () => {
    expect(exzedTypeOn(STATUS, ['.q-about-update-text', '.q-about-version-line', '.q-about-update-notice'])).toEqual([])
  })

  it('keeps eX-Zed’s version line without tabular figures: its `font:` shorthand used to reset Quantum’s `tabular-nums`, and the rule now says so itself', () => {
    expect(valueOf(STATUS, 'html.theme-exzed .q-about-version-line', 'font-variant-numeric')).toBe('normal')
  })
})

describe('About’s data-source rows’ type (54.2, `AboutScreen.css` and `exzed-about-rows.css`)', () => {
  const ABOUT = 'screens/about/AboutScreen.css'
  const ROWS = 'styles/theme/exzed-about-rows.css'

  it('is read from a token for each longhand Quantum writes (the name, TMDB’s toggle with it, and the description)', () => {
    expect(valueOf(ABOUT, '.q-about-source-name', 'font-size')).toBe('var(--type-about-source-name-size)')
    expect(valueOf(ABOUT, '.q-about-source-name', 'font-weight')).toBe('var(--type-about-source-name-weight)')
    expect(valueOf(ABOUT, '.q-about-source-name', 'line-height')).toBe('var(--type-about-source-name-line)')
    expect(valueOf(ABOUT, '.q-about-source-powers', 'font-size')).toBe('var(--type-about-source-powers-size)')
    expect(valueOf(ABOUT, '.q-about-source-powers', 'line-height')).toBe('var(--type-about-source-powers-line)')
  })

  it('keeps Quantum’s literals in the contract and gives eX-Zed’s in exzed.css', () => {
    expect(contract.get('--type-about-source-name-size')).toEqual(['15px'])
    expect(contract.get('--type-about-source-name-weight')).toEqual(['600'])
    expect(contract.get('--type-about-source-name-line')).toEqual(['1.25'])
    expect(contract.get('--type-about-source-powers-size')).toEqual(['14px'])
    expect(contract.get('--type-about-source-powers-line')).toEqual(['1.4'])
    expect(exzed.get('--type-about-source-name-size')).toEqual(['16px'])
    expect(exzed.get('--type-about-source-name-weight')).toEqual(['400'])
    expect(exzed.get('--type-about-source-name-line')).toEqual(['16px'])
    expect(exzed.get('--type-about-source-powers-size')).toEqual(['16px'])
    expect(exzed.get('--type-about-source-powers-line')).toEqual(['24px'])
  })

  it('has no weight token for the description: Quantum sets none there, and eX-Zed’s 400 is what the row gives it', () => {
    expect(valueOf(ABOUT, '.q-about-source-powers', 'font-weight')).toBeUndefined()
    expect(contract.has('--type-about-source-powers-weight')).toBe(false)
  })

  it('is no longer set by eX-Zed’s About rows', () => {
    expect(exzedTypeOn(ROWS, ['.q-about-source-name', '.q-about-source-powers'])).toEqual([])
  })
})

describe('the done box’s and Settings’ checks’ type (54.2, `DoneCheckbox.css`, `SettingsScreen.css` and `exzed-checkbox-links.css`; the links wait for design)', () => {
  const DONE = 'components/quantum/DoneCheckbox/DoneCheckbox.css'
  const SETTINGS = 'screens/settings/SettingsScreen.css'
  const CHECKS = 'styles/theme/exzed-checkbox-links.css'

  it('is read from a token in each Quantum rule that sets it, the family kept in the rule', () => {
    expect(valueOf(DONE, '.q-done > span', 'font')).toBe('var(--type-done) var(--font-mono)')
    expect(valueOf(SETTINGS, '.q-settings-check', 'font-size')).toBe('var(--type-settings-check-size)')
  })

  it('keeps Quantum’s literals in the contract and gives eX-Zed’s in exzed.css (the done box’s glyph at 0: eX-Zed draws its tick as a mask)', () => {
    expect(contract.get('--type-done')).toEqual(['600 13px/1'])
    expect(contract.get('--type-settings-check-size')).toEqual(['14px'])
    expect(exzed.get('--type-done')).toEqual(['600 0px/1'])
    expect(exzed.get('--type-settings-check-size')).toEqual(['16px'])
  })

  it('is no longer set by eX-Zed’s done box', () => {
    expect(exzedTypeOn(CHECKS, ['.q-done > span'])).toEqual([])
  })

  it('leaves eX-Zed’s Settings check only its line height, which Quantum does not set (it inherits 1.5): a rule, as the buttons’ tracking', () => {
    expect(exzedTypeOn(CHECKS, ['.q-settings-check'])).toEqual(['.q-settings-check { line-height: 16px }'])
    expect(valueOf(SETTINGS, '.q-settings-check', 'line-height')).toBeUndefined()
  })
})

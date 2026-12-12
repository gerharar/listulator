import { describe, expect, it } from 'vitest'
import { customProperties, declarations, plain, read } from './cssGuard.js'

/**
 * Task 59.1 (Phase 59, design's H-038 and X-018): the ten type roles are tokens. Each theme fills the same ten, so a component says which role its text is and the theme gives
 * the values, not a rule of its own (this replaces 54.2's one token per element).
 *
 * The naming (written once, in `contract.css`): `--type-<role>` holds what a `font:` shorthand holds, the weight and the size over the line height (`600 13px/1`), and the
 * component keeps `var(--font-sans)` or `var(--font-mono)` after it, so the shorthand still resets `font-variant-numeric` and a skin's font still reaches it;
 * `--type-<role>-line` is the line alone (a box that never wraps can take another role's line, as design's rule says: such a line is layout); `--type-<role>-tracking`
 * is the letter spacing, only for the roles that have one. A type token's value never holds a `var()`.
 */
const contract = customProperties(read('styles/theme/contract.css'))
const exzed = customProperties(read('styles/theme/exzed.css'))

const ROLES = ['title', 'subtitle', 'heading', 'name', 'body', 'small', 'button', 'figure', 'meta', 'caps'] as const

/** Design's tokens.json `type.groups`, Quantum (H-038; `t-small` is 12px since H-043) as the weight and size over the line. */
const QUANTUM: Record<(typeof ROLES)[number], string> = {
  title: '700 24px/1.1',
  subtitle: '700 19px/1.2',
  heading: '600 15px/1.3',
  name: '400 15px/1.25',
  body: '400 14px/1.45',
  small: '400 12px/1.4',
  button: '600 13px/1',
  figure: '500 14px/1.25',
  meta: '500 12px/1',
  caps: '500 11px/1',
}
const QUANTUM_TRACKING = { title: '-0.022em', subtitle: '-0.012em', caps: '0.1em' } as const

/** eX-Zed's `tokens.json` (X-018): one family, no weights, 16px for all text but the title; the line is the box's (16px) or the wrapped text's (24px). */
const EXZED: Record<(typeof ROLES)[number], string> = {
  title: '400 24px/24px',
  subtitle: '400 16px/24px',
  heading: '400 16px/24px',
  name: '400 16px/16px',
  body: '400 16px/24px',
  small: '400 16px/24px',
  button: '400 16px/16px',
  figure: '400 16px/16px',
  meta: '400 16px/16px',
  caps: '400 16px/16px',
}

const lineOf = (shorthand: string) => shorthand.split('/')[1]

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

describe('the ten type roles as tokens (59.1)', () => {
  it('are in the contract with Quantum’s value of each, the weight and the size over the line height', () => {
    for (const role of ROLES) expect(contract.get(`--type-${role}`), role).toEqual([QUANTUM[role]])
  })

  it('equal what design’s tokens.json gives (the generated `.t-*` classes of quantum/tokens.css): weight, size, line, tracking', () => {
    const tokens = declarations(read('styles/quantum/tokens.css'))
    for (const role of ROLES) {
      const own = (property: string) => tokens.find((d) => d.selector === `.t-${role}` && d.property === property)?.value
      const [weight, rest] = QUANTUM[role].split(' ')

      expect(own('font-weight'), role).toBe(weight)
      expect(own('font-size'), role).toBe(rest!.split('/')[0])
      expect(own('line-height'), role).toBe(lineOf(QUANTUM[role]))
      expect(own('letter-spacing'), role).toBe(QUANTUM_TRACKING[role as keyof typeof QUANTUM_TRACKING])
    }
  })

  it('have the line alone as a token each, the same as the shorthand’s, in both themes', () => {
    for (const role of ROLES) {
      expect(contract.get(`--type-${role}-line`), role).toEqual([lineOf(QUANTUM[role])])
      expect(exzed.get(`--type-${role}-line`), role).toEqual([lineOf(EXZED[role])])
    }
  })

  it('have a tracking token only for the three roles that have tracking: Quantum’s value, and none in eX-Zed (its font is fixed-width)', () => {
    for (const role of ROLES) {
      const tracked = role in QUANTUM_TRACKING

      expect(contract.has(`--type-${role}-tracking`), role).toBe(tracked)
      expect(exzed.has(`--type-${role}-tracking`), role).toBe(tracked)
      if (tracked) {
        expect(contract.get(`--type-${role}-tracking`), role).toEqual([QUANTUM_TRACKING[role as keyof typeof QUANTUM_TRACKING]])
        expect(exzed.get(`--type-${role}-tracking`), role).toEqual(['0'])
      }
    }
  })

  it('are given by eX-Zed as design’s eX-Zed tokens.json has them (X-018)', () => {
    for (const role of ROLES) expect(exzed.get(`--type-${role}`), role).toEqual([EXZED[role]])
  })

  it('are the only type tokens: none is left for an element', () => {
    const allowed = new RegExp(`^--type-(${ROLES.join('|')})(-line|-tracking)?$`)
    const stray = [...contract.keys(), ...exzed.keys()].filter((token) => token.startsWith('--type-') && !allowed.test(token))

    expect(stray).toEqual([])
  })

  it('never hold a var(): the component adds the family itself', () => {
    const nested = [...contract, ...exzed].filter(([token, values]) => token.startsWith('--type-') && values.some((v) => v.includes('var(')))

    expect(nested.map(([token]) => token)).toEqual([])
  })
})

describe('the buttons’ type is t-button (`Button.css` and `exzed-buttons.css`)', () => {
  const BUTTON = 'components/quantum/Button/Button.css'

  it('is read from the role in `.q-btn`, and the primary button no longer sets a size: it is told apart by its fill, and is 13px (H-038)', () => {
    expect(valueOf(BUTTON, '.q-btn', 'font')).toBe('var(--type-button) var(--font-sans)')
    expect(valueOf(BUTTON, '.q-btn.primary', 'font-size')).toBeUndefined()
    expect(valueOf(BUTTON, '.q-btn.primary.sm', 'font-size')).toBeUndefined()
  })

  it('gives the ⋯ menu’s rows the same role: Quantum’s `.q-pop-menu button` (AppHeader.css) outranks `.q-btn`, so the rows are their own element', () => {
    expect(valueOf('screens/list/ListMorePopover.css', '.q-pop-menu .q-btn', 'font')).toBe('var(--type-button) var(--font-sans)')
  })

  it('is no longer set by eX-Zed’s button rules', () => {
    expect(exzedTypeOn('styles/theme/exzed-buttons.css', ['.q-btn', '.q-btn.primary', '.q-btn.primary.sm'])).toEqual([])
  })
})

describe('the Home rows’ type is t-name and t-figure (`HomeRow.css` and `exzed-home.css`)', () => {
  const HOME = 'components/quantum/HomeRow/HomeRow.css'

  it('reads the roles, the family kept in the rule; a count is one line, so it takes the one-line mono box’s line, not t-figure’s 1.25', () => {
    expect(valueOf(HOME, '.q-home-row .title', 'font')).toBe('var(--type-name) var(--font-sans)')
    expect(valueOf(HOME, '.q-home-count', 'font')).toBe('var(--type-figure) var(--font-mono)')
    expect(valueOf(HOME, '.q-home-count', 'line-height')).toBe('var(--type-meta-line)')
  })

  it('is no longer set by eX-Zed’s Home rules', () => {
    expect(exzedTypeOn('styles/theme/exzed-home.css', ['.q-home-row .title', '.q-home-count'])).toEqual([])
  })
})

describe('About’s update block and source rows read the roles (`AboutScreen.css`, `exzed-about-status.css`, `exzed-about-rows.css`)', () => {
  const ABOUT = 'screens/about/AboutScreen.css'
  const STATUS = 'styles/theme/exzed-about-status.css'
  const ROWS = 'styles/theme/exzed-about-rows.css'

  it('takes t-body for the status text and a source’s description, t-meta (mono) for the version line, t-small for the notice, t-heading for a source’s name', () => {
    expect(valueOf(ABOUT, '.q-about-update-text', 'font')).toBe('var(--type-body) var(--font-sans)')
    expect(valueOf(ABOUT, '.q-about-version-line', 'font')).toBe('var(--type-meta) var(--font-mono)')
    expect(valueOf(ABOUT, '.q-about-update-notice', 'font')).toBe('var(--type-small) var(--font-sans)')
    expect(valueOf(ABOUT, '.q-about-source-name', 'font')).toBe('var(--type-heading) var(--font-sans)')
    expect(valueOf(ABOUT, '.q-about-source-powers', 'font')).toBe('var(--type-body) var(--font-sans)')
  })

  it('keeps the line of the box where the text does not wrap as the box needs it, as another role’s line: the version line wraps like t-small, a source’s name sits in a row like t-name', () => {
    expect(valueOf(ABOUT, '.q-about-version-line', 'line-height')).toBe('var(--type-small-line)')
    expect(valueOf(ABOUT, '.q-about-source-name', 'line-height')).toBe('var(--type-name-line)')
  })

  it('is no longer set by eX-Zed’s About rules', () => {
    expect(exzedTypeOn(STATUS, ['.q-about-update-text', '.q-about-version-line', '.q-about-update-notice'])).toEqual([])
    expect(exzedTypeOn(ROWS, ['.q-about-source-name', '.q-about-source-powers'])).toEqual([])
  })

  it('keeps eX-Zed’s version line without tabular figures: its `font:` shorthand used to reset Quantum’s `tabular-nums`, and the rule now says so itself', () => {
    expect(valueOf(STATUS, 'html.theme-exzed .q-about-version-line', 'font-variant-numeric')).toBe('normal')
  })
})

describe('a role’s `font:` shorthand keeps the page’s tabular figures (found by the identity compare of 59.1)', () => {
  // `body` sets `font-variant-numeric: tabular-nums` (base.css), and the shorthand resets it to `normal` for the element and everything inside it. The text these rules had before
  // inherited the figures, and design's H-038 lists no change of them, so each says `inherit` after its shorthand (the same two words base.css gives a button).
  it.each([
    ['screens/about/AboutScreen.css', '.q-about-update-text'],
    ['screens/about/AboutScreen.css', '.q-about-source-name'],
    ['screens/about/AboutScreen.css', '.q-about-source-powers'],
    ['screens/settings/SettingsScreen.css', '.q-settings-check'],
  ])('%s: %s inherits font-variant-numeric', (file, selector) => {
    expect(valueOf(file, selector, 'font-variant-numeric')).toBe('inherit')
  })
})

describe('the done box’s glyph and Settings’ check labels (`DoneCheckbox.css`, `SettingsScreen.css`, `exzed-checkbox-links.css`)', () => {
  const DONE = 'components/quantum/DoneCheckbox/DoneCheckbox.css'
  const SETTINGS = 'screens/settings/SettingsScreen.css'
  const CHECKS = 'styles/theme/exzed-checkbox-links.css'

  it('keeps the ✓ off the roles, as design lists it (a glyph): its size is a glyph token, 13px, and 0 in eX-Zed, which draws its tick as a mask', () => {
    expect(valueOf(DONE, '.q-done > span', 'font')).toBe('600 var(--glyph-done-size)/1 var(--font-mono)')
    expect(contract.get('--glyph-done-size')).toEqual(['13px'])
    expect(exzed.get('--glyph-done-size')).toEqual(['0px'])
    expect(exzedTypeOn(CHECKS, ['.q-done > span'])).toEqual([])
  })

  it('reads t-body for a Settings label, and leaves eX-Zed only its line height, a rule (Quantum’s label takes the role’s line)', () => {
    expect(valueOf(SETTINGS, '.q-settings-check', 'font')).toBe('var(--type-body) var(--font-sans)')
    expect(exzedTypeOn(CHECKS, ['.q-settings-check'])).toEqual(['.q-settings-check { line-height: 16px }'])
  })
})

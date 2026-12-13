import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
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

describe('titles, subtitles and headings read their roles (59.2: `t-title`, `t-subtitle`, `t-heading`)', () => {
  const C = 'components/quantum/'
  // [file, selector, role, the line the rule keeps for a one-line box where design's list changes no line (H-038), the tracking token if the role has one and the rule used one].
  type Row = [file: string, selector: string, role: 'title' | 'subtitle' | 'heading', keepLine: string | null]
  const TITLES: Row[] = [
    [`${C}CategoryPicker/CategoryPicker.css`, '.q-picker-title', 'title', null],
    [`${C}CreateList/CreateList.css`, '.q-create-title', 'title', null],
    [`${C}Home/Home.css`, '.q-home-title', 'title', null],
    [`${C}PreviewLayer/PreviewLayer.css`, '.q-preview-title', 'title', null],
    [`${C}Sheet/Sheet.css`, '.q-sheet-title', 'title', null],
    [`${C}VaultBrowser/VaultBrowser.css`, '.q-vb-title', 'title', null],
    ['screens/about/AboutScreen.css', '.q-about-title', 'title', null],
    ['screens/list/ListScreen.css', '.q-list-title', 'title', null],
    ['screens/settings/SettingsScreen.css', '.q-settings-title', 'title', null],
  ]
  const SUBTITLES: Row[] = [
    [`${C}CategoryPicker/CategoryPicker.css`, '.q-tile-name b', 'subtitle', '1.15'],
    [`${C}HelperSheet/HelperSheet.css`, '.q-pick-item', 'subtitle', '1.25'],
    [`${C}HelperSheet/HelperSheet.css`, '.q-reel-name', 'subtitle', '1.25'],
    [`${C}VaultBrowser/VaultBrowser.css`, '.q-vb-empty-title', 'subtitle', null],
    // H-033's List Vault heading (59.5; design's list: 20px to 19px, -0.015em to -0.012em, line 1.1 to 1.2): the role's own line.
    [`${C}VaultShelf/VaultShelf.css`, '.q-vault-label', 'subtitle', null],
  ]
  const HEADINGS: Row[] = [
    [`${C}ErrorBlock/ErrorBlock.css`, '.q-error-block b', 'heading', null],
    [`${C}HelpButton/HelpButton.css`, '.q-help-pop strong', 'heading', 'inherit'],
    [`${C}KeyCard/KeyCard.css`, '.q-keycard-title', 'heading', null],
    [`${C}PlatformPanel/PlatformPanel.css`, '.q-platpanel-title', 'heading', '1.25'],
    [`${C}Popover/Popover.css`, '.q-pop-q', 'heading', null],
    [`${C}PreviewLayer/PreviewLayer.css`, '.q-preview-group', 'heading', '1.2'],
    [`${C}PreviewLayer/PreviewLayer.css`, '.q-preview-group .name', 'heading', '1.15'],
    [`${C}VaultShelf/VaultShelf.css`, '.q-vault-title', 'heading', null],
    ['screens/about/AboutScreen.css', '.q-about-source-name', 'heading', 'var(--type-name-line)'],
    ['screens/list/ItemInfoCard.css', '.q-info-title', 'heading', '1.25'],
    ['screens/list/Spine.css', '.q-group .name b', 'heading', '1.15'],
    ['screens/list/Spine.css', '.q-group-input', 'heading', '1.15'],
    ['screens/settings/ApiKeysSection.css', '.q-key-name', 'heading', '1.2'],
    ['screens/settings/ApiKeysSection.css', '.q-key-pop strong', 'heading', 'inherit'],
  ]
  const ALL = [...TITLES, ...SUBTITLES, ...HEADINGS]

  it.each(ALL)('%s: %s is the role in `font:` and sets no size, weight or tracking of its own', (file, selector, role, keepLine) => {
    expect(valueOf(file, selector, 'font'), selector).toMatch(new RegExp(`^var\\(--type-${role}\\) var\\(--font-sans\\)$`))
    for (const property of ['font-size', 'font-weight']) expect(valueOf(file, selector, property), `${selector} ${property}`).toBeUndefined()
    // The tracking is the role's token, and only where the role has one (heading has none: design drops the .01em of a group's name).
    const tracking = valueOf(file, selector, 'letter-spacing')
    if (role === 'heading') expect(tracking, `${selector} letter-spacing`).toBeUndefined()
    else expect(tracking, `${selector} letter-spacing`).toBe(`var(--type-${role}-tracking)`)
    // A line is the role's (inside `font:`) unless design's list changes no line and the box is one line, which keeps its own.
    expect(valueOf(file, selector, 'line-height'), `${selector} line-height`).toBe(keepLine ?? undefined)
  })

  it('keeps the page’s tabular figures where the rule used longhands (a `font:` shorthand resets them)', () => {
    const longhand = [
      ...TITLES.filter(([, selector]) => selector !== '.q-sheet-title'),
      ...ALL.filter(([, selector]) => ['.q-pick-item', '.q-reel-name', '.q-help-pop strong', '.q-key-name', '.q-key-pop strong'].includes(selector)),
    ]
    for (const [file, selector] of longhand) expect(valueOf(file, selector, 'font-variant-numeric'), selector).toBe('inherit')
  })

  it('leaves the sheet’s title with the figures it always had (its shorthand reset them: no inherit)', () => {
    expect(valueOf(`${C}Sheet/Sheet.css`, '.q-sheet-title', 'font-variant-numeric')).toBeUndefined()
  })

  it('leaves no type of eX-Zed’s own on them but a line (a one-line box or a wrapped neighbour’s 24px, a rule) and what is eX-Zed’s alone: no size, weight or tracking', () => {
    const base = (selector: string) => selector
    const files = readdirSync(join(import.meta.dirname)).filter((f) => /^exzed.*\.css$/.test(f) && !f.startsWith('exzed-tokens'))
    const bases = ALL.map(([, selector]) => base(selector))
    const found = files.flatMap((f) =>
      exzedTypeOn(`styles/theme/${f}`, bases).map((d) => `${f}: ${d}`).filter((d) => !/\{ line-height: \d+px \}$/.test(d)),
    )

    expect(found).toEqual([])
  })

  it('draws the gradient by the role: eX-Zed’s titles, a list’s name, a sheet’s title and the tiles’ and the pick’s subtitles read the fill tokens (X-018)', () => {
    const titles = read('styles/theme/exzed-titles.css')
    expect(titles).toMatch(/\.q-vb-empty-title,\s*html\.theme-exzed \.q-pick-item,\s*html\.theme-exzed \.q-reel-name,\s*html\.theme-exzed \.q-vault-label \{[^}]*background:\s*var\(--subtitle-fill\)/)
    expect(titles).toMatch(/\.q-tile-name b \{[^}]*background:\s*var\(--subtitle-fill-box\)/)
    expect(titles).toMatch(/\.q-tile:hover \.q-tile-name b \{[^}]*background:\s*none;[^}]*color:\s*var\(--zx-acc-ink\)/)
  })
})

describe('names, body and small text read their roles (59.3: `t-name`, `t-body`, `t-small`), and the root is `t-body`', () => {
  const C = 'components/quantum/'
  // [file, selector, role, the line the rule keeps where design's list changes no line (a one-line box, or the line it inherits), what else the `font:` shorthand needs after it]:
  // `tab`: the rule used longhands, so it says `font-variant-numeric: inherit` (a shorthand resets the page's tabular figures); `italic`: a helper's italic, which the shorthand also resets.
  type Row = [file: string, selector: string, role: 'name' | 'body' | 'small', keepLine: string | null, extra: { tab: boolean; italic?: boolean; letter?: string }]
  const NAME: Row[] = [
    [`${C}CrossHintRow/CrossHintRow.css`, '.q-hint-list .title', 'name', null, { tab: false }],
    [`${C}Field/Field.css`, '.q-input', 'name', '1.2', { tab: false }],
    [`${C}PreviewRow/PreviewRow.css`, '.q-preview-row .title', 'name', '1.2', { tab: false }],
    [`${C}SearchResultRow/SearchResultRow.css`, '.q-result .title', 'name', null, { tab: false }],
    [`${C}VaultBrowser/VaultBrowser.css`, '.q-vb-rowname', 'name', '1.3', { tab: false }],
    ['screens/list/Spine.css', '.q-item .title', 'name', '1.2', { tab: false }],
  ]
  const BODY: Row[] = [
    [`${C}Banner/Banner.css`, '.q-banner', 'body', null, { tab: true }],
    [`${C}CategoryPicker/CategoryPicker.css`, '.q-picker-sub', 'body', null, { tab: true }],
    [`${C}CreateList/CreateList.css`, '.q-create-sub', 'body', null, { tab: true }],
    [`${C}ErrorBlock/ErrorBlock.css`, '.q-error-block p', 'body', null, { tab: false }],
    [`${C}ErrorStrip/ErrorStrip.css`, '.q-error-strip', 'body', null, { tab: true }],
    [`${C}Field/Field.css`, '.q-input::placeholder', 'body', '1.2', { tab: false, italic: true }],
    [`${C}Field/Field.css`, '.q-input.sm', 'body', '1.2', { tab: false }],
    // Text that had no type of its own and took the root: now the role by name, its box unchanged (the dot takes the role's line, as design answered 2026-12-12: the sentence is as tall as its parts' roles make it; the loading text sits in a 56px box).
    [`${C}ProgressSentence/ProgressSentence.css`, '.q-sep', 'body', null, { tab: true }],
    [`${C}PreviewLayer/PreviewLayer.css`, '.q-preview-progress', 'body', null, { tab: true }],
    [`${C}HelperSheet/HelperSheet.css`, '.q-helper-note', 'body', null, { tab: true }],
    [`${C}HelperSheet/HelperSheet.css`, '.q-helper-progress', 'body', null, { tab: true }],
    [`${C}HelperSheet/HelperSheet.css`, '.q-tired-target', 'body', '1.2', { tab: false }],
    [`${C}HelperSheet/HelperSheet.css`, '.q-tired-picker .filter', 'body', '1.2', { tab: false }],
    [`${C}HelperSheet/HelperSheet.css`, '.q-tired-picker .option', 'body', '1.25', { tab: false }],
    [`${C}HelperSheet/HelperSheet.css`, '.q-pick-list', 'body', null, { tab: true }],
    [`${C}HelperSheet/HelperSheet.css`, '.q-pick-why', 'body', null, { tab: true }],
    [`${C}HelperSheet/HelperSheet.css`, '.q-reel-desc', 'body', null, { tab: true }],
    [`${C}KeyCard/KeyCard.css`, '.q-keycard-body', 'body', null, { tab: false }],
    [`${C}KeyCard/KeyCard.css`, '.q-keycard-link', 'body', '1.2', { tab: false }],
    [`${C}PlatformChip/PlatformCard.css`, '.q-platcard-row .name', 'body', '1.3', { tab: false }],
    [`${C}PlatformChip/PlatformCard.css`, '.q-platcard-note', 'body', null, { tab: true, italic: true }],
    [`${C}PlatformPanel/PlatformPanel.css`, '.q-platpanel-search', 'body', '1.2', { tab: false }],
    [`${C}PlatformPanel/PlatformPanel.css`, '.q-platpanel-name', 'body', '1.2', { tab: false }],
    [`${C}ProgressBar/ProgressBar.css`, '.q-pbar-head', 'body', '1', { tab: false }],
    [`${C}SearchResultRow/SearchResultRow.css`, '.q-result-more .desc', 'body', null, { tab: false }],
    [`${C}SearchResultsStop/SearchResultsStop.css`, '.q-search-stop-note', 'body', null, { tab: true }],
    [`${C}SearchTab/SearchTab.css`, '.q-search-progress', 'body', null, { tab: true }],
    [`${C}Sheet/Sheet.css`, '.q-sheet-explain', 'body', null, { tab: false }],
    [`${C}Sheet/Sheet.css`, '.q-sheet-bar', 'body', '1.3', { tab: false }],
    [`${C}Toast/Toast.css`, '.q-toast', 'body', '1.3', { tab: false }],
    [`${C}VaultBrowser/VaultBrowser.css`, '.q-vb-sub', 'body', null, { tab: true }],
    [`${C}VaultBrowser/VaultBrowser.css`, '.q-vb-cat', 'body', '1.3', { tab: false }],
    [`${C}VaultBrowser/VaultBrowser.css`, '.q-vb-empty-line', 'body', null, { tab: false }],
    [`${C}VaultShelf/VaultShelf.css`, '.q-vault-line', 'body', null, { tab: false }],
    ['screens/about/AboutScreen.css', '.q-about-credits', 'body', null, { tab: true }],
    ['screens/about/AboutScreen.css', '.q-about-link', 'body', '1.2', { tab: false }],
    ['screens/about/AboutScreen.css', '.q-about-attribution p', 'body', null, { tab: true }],
    ['screens/list/AddItemForm.css', '.q-add-plat-value.empty', 'body', '1.2', { tab: false, italic: true, letter: '0' }],
    ['screens/list/GroupCombobox.css', '.q-combo-list li', 'body', null, { tab: true }],
    ['screens/list/ItemEditPopover.css', '.q-edit-note', 'body', null, { tab: false }],
    ['screens/list/ItemEditPopover.css', '.q-platfield-value.empty, .q-tagchoice-value.empty', 'body', '1.2', { tab: false, italic: true, letter: '0' }],
    ['screens/list/ItemInfoCard.css', '.q-info-text', 'body', null, { tab: true }],
    ['screens/list/JumpRail.css', '.q-rail-entry', 'body', '1.2', { tab: false }],
    ['screens/list/ListScreen.css', '.q-list-desc', 'body', null, { tab: true }],
    ['screens/list/ListScreen.css', '.q-list-description', 'body', null, { tab: true }],
    ['screens/list/ListScreen.css', '.q-filter-input', 'body', '1.2', { tab: false }],
  ]
  const SMALL: Row[] = [
    [`${C}CrossHintRow/CrossHintRow.css`, '.q-hint-list .sub', 'small', null, { tab: false }],
    [`${C}Field/Field.css`, '.q-field-msg', 'small', null, { tab: true }],
    [`${C}HelpButton/HelpButton.css`, '.q-help-pop', 'small', null, { tab: true }],
    [`${C}HelperSheet/HelperSheet.css`, '.q-tired-picker .none', 'small', null, { tab: true }],
    [`${C}HelperSheet/HelperSheet.css`, '.q-reel-note', 'small', 'inherit', { tab: true }],
    [`${C}KeyCard/KeyCard.css`, '.q-keycard-failed', 'small', null, { tab: true }],
    [`${C}PlatformPanel/PlatformPanel.css`, '.q-platpanel-note', 'small', null, { tab: true }],
    [`${C}PlatformPanel/PlatformPanel.css`, '.q-platpanel-sub', 'small', '1.3', { tab: true }],
    [`${C}PlatformPanel/PlatformPanel.css`, '.q-platpanel-foot', 'small', null, { tab: true }],
    [`${C}PlatformPanel/PlatformPanel.css`, '.q-platpanel-source span', 'small', null, { tab: true }],
    [`${C}Popover/Popover.css`, '.q-pop-note', 'small', null, { tab: false }],
    [`${C}SearchResultRow/SearchResultRow.css`, '.q-result .meta', 'small', 'inherit', { tab: true }],
    [`${C}SearchResultRow/SearchResultRow.css`, '.q-result-more .prov', 'small', null, { tab: false }],
    [`${C}SearchResultRow/SearchResultRow.css`, '.q-result-more .unavailable', 'small', null, { tab: false }],
    [`${C}Tooltip/Tooltip.css`, '.q-tooltip', 'small', null, { tab: false }],
    [`${C}VaultShelf/VaultShelf.css`, '.q-vault-failed', 'small', null, { tab: true }],
    [`${C}VaultShelf/VaultShelf.css`, '.q-vault-caption', 'small', null, { tab: false }],
    ['screens/list/ListScreen.css', '.q-list-linkback', 'small', null, { tab: true }],
    ['screens/settings/ApiKeysSection.css', '.q-key-pop', 'small', null, { tab: true }],
  ]
  const ALL = [...NAME, ...BODY, ...SMALL]

  it.each(ALL)('%s: %s is the role in `font:` and sets no size, weight or tracking of its own', (file, selector, role, keepLine, extra) => {
    expect(valueOf(file, selector, 'font'), selector).toMatch(new RegExp(`^var\\(--type-${role}\\) var\\(--font-sans\\)$`))
    for (const property of ['font-size', 'font-weight']) expect(valueOf(file, selector, property), `${selector} ${property}`).toBeUndefined()
    // These roles have no tracking: only a helper's reset to none (`letter-spacing: 0`, against the mono field's .04em it follows) stays.
    expect(valueOf(file, selector, 'letter-spacing'), `${selector} letter-spacing`).toBe(extra.letter)
    expect(valueOf(file, selector, 'line-height'), `${selector} line-height`).toBe(keepLine ?? undefined)
    expect(valueOf(file, selector, 'font-variant-numeric'), `${selector} font-variant-numeric`).toBe(extra.tab ? 'inherit' : undefined)
    expect(valueOf(file, selector, 'font-style'), `${selector} font-style`).toBe(extra.italic ? 'italic' : undefined)
  })

  it('leaves no type of eX-Zed’s own on them but a line (a one-line box or a wrapped neighbour’s 24px, a rule): no size or weight (X-018: 16px, one weight)', () => {
    const files = readdirSync(join(import.meta.dirname)).filter((f) => /^exzed.*\.css$/.test(f) && !f.startsWith('exzed-tokens'))
    const bases = ALL.flatMap(([, selector]) => selector.split(',').map((s) => s.trim()))
    const found = files.flatMap((f) =>
      exzedTypeOn(`styles/theme/${f}`, bases)
        .map((d) => `${f}: ${d}`)
        // Not an A: a line (a rule), an `inherit` (a link takes its sentence's type) and a helper's italic (the role has no style: `font-style` is the rule's own).
        .filter((d) => !/\{ line-height: \d+px \}$/.test(d) && !/: inherit \}$/.test(d) && !/\{ font-style: (italic|normal) \}$/.test(d)),
    )

    expect(found).toEqual([])
  })

  it('makes the root `t-body` (design, 2026-12-12): the role in `font:`, the page’s tabular figures after it, no size, line or family of its own', () => {
    const root = 'styles/quantum/base.css'
    expect(valueOf(root, 'body', 'font')).toBe('var(--type-body) var(--font-sans)')
    expect(valueOf(root, 'body', 'font-variant-numeric')).toBe('tabular-nums')
    for (const property of ['font-size', 'line-height', 'font-family']) expect(valueOf(root, 'body', property), property).toBeUndefined()
  })

  it('keeps the off-role key field at 16px in eX-Zed, one weight (Quantum’s `.q-input.key` is heavier than the field rule that gave up its size; the import buffer is the figure role since 59.4)', () => {
    const fields = 'styles/theme/exzed-fields.css'
    expect(valueOf(fields, 'html.theme-exzed .q-input.key', 'font-size')).toBe('16px')
    expect(valueOf(fields, 'html.theme-exzed .q-input.key', 'font-weight')).toBe('400')
  })

  it('does not hand a form control the page’s tabular figures: a field’s role is said without `inherit` (its figures were `normal`) and keeps its 1.2 line', () => {
    for (const selector of ['.q-input.sm', '.q-input::placeholder']) {
      expect(valueOf('components/quantum/Field/Field.css', selector, 'font-variant-numeric'), selector).toBeUndefined()
      expect(valueOf('components/quantum/Field/Field.css', selector, 'line-height'), selector).toBe('1.2')
    }
  })
})

describe('buttons, figures, meta and caps read their roles (59.4: `t-button`, `t-figure`, `t-meta`, `t-caps`)', () => {
  const C = 'components/quantum/'
  // [file, the rule's whole selector list, role, the line the rule keeps where design's list changes no line (a one-line box, or the line a wrapped text has), the figures it says after the shorthand]:
  // a role's `font:` shorthand resets the page's tabular figures, so a rule that had them says `tabular-nums` again (these rules used the shorthand, so none needs `inherit`).
  type Row = [file: string, selector: string, role: 'button' | 'figure' | 'meta' | 'caps', keepLine: string | null, figures: string | null]
  const ROWS: Row[] = [
    [`${C}AppHeader/AppHeader.css`, '.q-pop-menu button', 'button', null, null],
    [`${C}FacetToggle/FacetToggle.css`, '.q-facet button', 'button', null, null],
    [`${C}LayerCard/LayerCard.css`, '.q-layer-tab', 'button', null, null],
    [`${C}PlatformPanel/PlatformPanel.css`, '.q-platpanel-source button', 'button', null, null],
    [`${C}StatusPicker/StatusPicker.css`, '.q-status-picker button', 'button', null, null],
    [`${C}TabStrip/TabStrip.css`, '.q-tabs button', 'button', null, null],
    [`${C}ToggleChip/ToggleChip.css`, '.q-chip', 'button', null, null],
    ['screens/list/ListScreen.css', '.q-fold, .q-hide-done', 'button', null, null],
    [`${C}Field/Field.css`, '.q-input.code', 'figure', '1.55', null],
    [`${C}HelperSheet/HelperSheet.css`, '.q-reel-meta', 'figure', '1', null],
    [`${C}Home/Home.css`, '.q-home-summary', 'figure', null, 'tabular-nums'],
    [`${C}MeterBar/MeterBar.css`, '.q-pct', 'figure', '1', 'tabular-nums'],
    [`${C}PreviewLayer/PreviewLayer.css`, '.q-preview-summary', 'figure', '1.3', null],
    [`${C}ProgressBar/ProgressBar.css`, '.q-pbar-pct', 'figure', '1', 'tabular-nums'],
    [`${C}ProgressSentence/ProgressSentence.css`, '.q-count', 'figure', '1', 'tabular-nums'],
    [`${C}ProgressSentence/ProgressSentence.css`, '.q-left', 'figure', '1', 'tabular-nums'],
    [`${C}SearchResultRow/SearchResultRow.css`, '.q-result .n', 'figure', '1', 'tabular-nums'],
    [`${C}VaultBrowser/VaultBrowser.css`, '.q-vb-items, .q-vb-time', 'figure', '1', 'tabular-nums'],
    [`${C}CategoryPicker/CategoryPicker.css`, '.q-tile-src', 'meta', null, null],
    [`${C}CategoryPicker/CategoryPicker.css`, '.q-count-chip', 'meta', null, 'tabular-nums'],
    [`${C}Field/Field.css`, '.q-field-meta', 'meta', null, 'tabular-nums'],
    [`${C}HelperSheet/HelperSheet.css`, '.q-tired-picker .count', 'meta', null, null],
    [`${C}ImportFileTab/ImportFileTab.css`, '.q-import-readout', 'meta', '1.4', null],
    [`${C}Marks/Marks.css`, '.q-tag', 'meta', null, null],
    [`${C}Marks/Marks.css`, '.q-year', 'meta', null, 'tabular-nums'],
    [`${C}PlatformChip/PlatformCard.css`, '.q-platcard-row .code', 'meta', null, null],
    [`${C}PlatformPanel/PlatformPanel.css`, '.q-platpanel-token', 'meta', '14px', null],
    [`${C}PlatformPanel/PlatformPanel.css`, '.q-platpanel-box', 'meta', null, null],
    [`${C}PlatformPanel/PlatformPanel.css`, '.q-platpanel-code', 'meta', '1.2', null],
    [`${C}PreviewLayer/PreviewLayer.css`, '.q-preview-group .count', 'meta', null, null],
    [`${C}PreviewRow/PreviewRow.css`, '.q-preview-row .mins', 'meta', null, 'tabular-nums'],
    [`${C}Tooltip/Tooltip.css`, '.q-tooltip.mono', 'meta', '1.2', 'tabular-nums'],
    [`${C}VaultBrowser/VaultBrowser.css`, '.q-vb-count', 'meta', null, 'tabular-nums'],
    [`${C}VaultBrowser/VaultBrowser.css`, '.q-vb-caption', 'meta', null, null],
    [`${C}VaultBrowser/VaultBrowser.css`, '.q-vb-unknown', 'meta', null, null],
    [`${C}VaultShelf/VaultShelf.css`, '.q-vault-meta', 'meta', null, null],
    ['screens/list/JumpRail.css', '.q-rail-entry .count', 'meta', null, 'tabular-nums'],
    ['screens/list/ListScreen.css', '.q-filter-note', 'meta', null, null],
    ['screens/list/Spine.css', '.q-droppin > span', 'meta', null, null],
    ['screens/list/Spine.css', '.q-mins', 'meta', null, 'tabular-nums'],
    ['screens/list/Spine.css', '.q-group .gcount', 'meta', null, 'tabular-nums'],
    ['screens/settings/ApiKeysSection.css', '.q-key-pop .host', 'meta', null, null],
    [`${C}CategoryPicker/CategoryPicker.css`, '.q-key-chip', 'caps', null, null],
    [`${C}Field/Field.css`, '.q-buffer-hint', 'caps', null, null],
    [`${C}Marks/Marks.css`, '.q-new', 'caps', null, null],
    [`${C}Marks/Marks.css`, '.q-tag.kind', 'caps', null, null],
    [`${C}Marks/Marks.css`, '.q-alldone', 'caps', null, null],
    [`${C}PlatformChip/PlatformChip.css`, '.q-plat, .q-plat-gap', 'caps', null, null],
    [`${C}PlatformPanel/PlatformPanel.css`, '.q-platpanel-kicker', 'caps', null, null],
    [`${C}PlatformPanel/PlatformPanel.css`, '.q-platpanel-section', 'caps', null, null],
    [`${C}SearchResultsStop/SearchResultsStop.css`, '.q-search-stop-caption', 'caps', null, null],
    [`${C}StatusChip/StatusChip.css`, '.q-status', 'caps', null, null],
    [`${C}VaultBrowser/VaultBrowser.css`, '.q-vb-sort', 'caps', null, null],
    [`${C}VaultBrowser/VaultBrowser.css`, '.q-vb-mine', 'caps', null, null],
    ['screens/list/JumpRail.css', '.q-rail-stub .label, .q-rail-fold .label', 'caps', null, null],
    ['screens/settings/ApiKeysSection.css', '.q-key-pill', 'caps', null, null],
    ['styles/quantum/base.css', '.q-kicker', 'caps', null, null],
  ]
  const FAMILY = { button: 'sans', figure: 'mono', meta: 'mono', caps: 'mono' } as const

  it.each(ROWS)('%s: %s is the role in `font:` and sets no size or weight of its own', (file, selector, role, keepLine, figures) => {
    expect(valueOf(file, selector, 'font'), selector).toBe(`var(--type-${role}) var(--font-${FAMILY[role]})`)
    for (const property of ['font-size', 'font-weight']) expect(valueOf(file, selector, property), `${selector} ${property}`).toBeUndefined()
    expect(valueOf(file, selector, 'line-height'), `${selector} line-height`).toBe(keepLine ?? undefined)
    expect(valueOf(file, selector, 'font-variant-numeric'), `${selector} font-variant-numeric`).toBe(figures ?? undefined)
  })

  it('gives every caps text the role’s one tracking (0.1em, `--type-caps-tracking`) and capitals; the other roles have none, so a rule’s own spacing is gone (design: 0.02em, 0.04em, 0.06em)', () => {
    for (const [file, selector, role] of ROWS) {
      const tracking = valueOf(file, selector, 'letter-spacing')
      if (role === 'caps') expect(tracking, selector).toBe('var(--type-caps-tracking)')
      else expect(tracking, selector).toBeUndefined()
    }
    for (const [file, selector] of ROWS.filter(([, , role]) => role === 'caps')) expect(valueOf(file, selector, 'text-transform'), selector).toBe('uppercase')
  })

  it('takes the sizes off the modifiers that restated one: the chips (13px), the item’s New mark (10px) and the short status (9.5px, .09em); a modifier’s own colours and padding stay', () => {
    for (const selector of ['.q-chip.help', '.q-chip.choice']) expect(valueOf(`${C}ToggleChip/ToggleChip.css`, selector, 'font-size'), selector).toBeUndefined()
    expect(valueOf(`${C}Marks/Marks.css`, '.q-new.item', 'font-size')).toBeUndefined()
    for (const property of ['font-size', 'letter-spacing']) expect(valueOf(`${C}StatusChip/StatusChip.css`, '.q-status.short', property), property).toBeUndefined()
  })

  it('has one tracking for the kickers: the section and strong kickers no longer set their own 0.14em', () => {
    for (const selector of ['.q-kicker.section', '.q-kicker.strong']) expect(valueOf('styles/quantum/base.css', selector, 'letter-spacing'), selector).toBeUndefined()
  })

  it('sets the all-done mark by the caps role: 500, 11px and 0.1em in the header too (`.q-left.all-done`), the sentence no longer sizes it in code', () => {
    const rule = 'components/quantum/ProgressSentence/ProgressSentence.css'
    expect(valueOf(rule, '.q-left.all-done', 'font')).toBe('var(--type-caps) var(--font-mono)')
    expect(valueOf(rule, '.q-left.all-done', 'letter-spacing')).toBe('var(--type-caps-tracking)')
    expect(valueOf(rule, '.q-left.all-done', 'font-weight')).toBeUndefined()
    expect(read('components/quantum/ProgressSentence/ProgressSentence.tsx')).not.toMatch(/Math\.max\(11/)
  })

  it('sizes the header’s sentence at 14 (t-figure) in all three parts, the group head’s at 12 (t-meta), by the code set', () => {
    const source = read('components/quantum/ProgressSentence/ProgressSentence.tsx')
    expect(source).toMatch(/header: \{ count: 14, time: 14, percent: 14 \}/)
    expect(source).toMatch(/group: \{ count: 12, time: 12, percent: 12 \}/)
  })

  it('leaves no size or weight of eX-Zed’s own on them (X-018: 16px, one weight), but a line, a tracking of 0 and an `inherit`, which are rules', () => {
    const files = readdirSync(join(import.meta.dirname)).filter((f) => /^exzed.*\.css$/.test(f) && !f.startsWith('exzed-tokens'))
    const bases = [
      ...ROWS.flatMap(([, selector]) => selector.split(',').map((s) => s.trim())),
      '.q-btn', '.q-btn.primary', '.q-btn.primary.sm', '.q-chip.help', '.q-chip.choice', '.q-new.item', '.q-status.short', '.q-left.all-done', '.q-kicker.section', '.q-kicker.strong',
    ]
    const found = files.flatMap((f) =>
      exzedTypeOn(`styles/theme/${f}`, bases)
        .map((d) => `${f}: ${d}`)
        // A `font-size: 0` is not a size of the theme's: it hides the glyph a box is drawn instead of (the platform panel's tick box).
        .filter((d) => !/\{ line-height: \d+px \}$/.test(d) && !/: inherit \}$/.test(d) && !/\{ font-size: 0 \}$/.test(d)),
    )

    expect(found).toEqual([])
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

describe('eX-Zed’s answers to the calls of 59.3 and 59.4 (design’s X-026, 2026-12-12)', () => {
  it('draws a progress sentence’s count and time slots as one-line boxes of the 16px line, not the root’s 24px (no fractional box)', () => {
    expect(valueOf('styles/theme/exzed-type.css', 'html.theme-exzed .q-slot', 'line-height')).toBe('16px')
  })

  it('holds the key field at 16px and weight 400 by a rule of its own, and the import buffer (the figure role: 16px, weight 400) on the fields’ 24px lines', () => {
    const fields = 'styles/theme/exzed-fields.css'
    expect(valueOf(fields, 'html.theme-exzed .q-input.key', 'font-size')).toBe('16px')
    expect(valueOf(fields, 'html.theme-exzed .q-input.key', 'font-weight')).toBe('400')
    expect(valueOf(fields, 'html.theme-exzed .q-input, html.theme-exzed .q-filter-input', 'line-height')).toBe('24px')
    expect(exzed.get('--type-figure')).toEqual([EXZED.figure.split('/')[0]!.concat('/', lineOf(EXZED.figure)!)])
    expect(valueOf(fields, 'html.theme-exzed .q-input.code', 'font-size')).toBeUndefined()
  })
})

describe('the off-role rules and the entries built before read the roles or say why not (59.5)', () => {
  const C = 'components/quantum/'
  /** The declarations of any rule whose selector list holds `selector`. */
  const anyRule = (path: string, selector: string) => declarations(read(path)).filter((d) => d.selector.split(',').map((part) => plain(part)).includes(plain(selector)))
  const anyValue = (path: string, selector: string, property: string) => anyRule(path, selector).find((d) => d.property === property)?.value

  it('has H-033’s List Vault heading as the subtitle role, in eX-Zed too (16px, one weight, the subtitle fill: its own 24px, weight 400 and plain ink are gone)', () => {
    const eXzed = read('styles/theme/exzed-vault-shelf.css')
    const rule = /html\.theme-exzed \.q-vault-label \{([^}]*)\}/.exec(eXzed)?.[1] ?? ''
    expect(rule).not.toMatch(/font-size|font-weight|color:/)
    expect(read('styles/theme/exzed-titles.css')).toMatch(/\.q-vault-label \{[^}]*background:\s*var\(--subtitle-fill\)[^}]*color:\s*transparent/)
  })

  it('keeps the weight 600 a role holds inside it where design lists the exception (a name in a sentence, the chosen category, the cross-category hint’s list name)', () => {
    expect(anyValue(`${C}Banner/Banner.css`, '.q-banner b', 'font-weight')).toBe('600')
    expect(anyValue(`${C}CrossHintRow/CrossHintRow.css`, '.q-result.q-hint .title', 'font-weight')).toBe('600')
    expect(anyValue(`${C}VaultBrowser/VaultBrowser.css`, '.q-vb-cat.on', 'font-weight')).toBe('600')
    expect(anyValue(`${C}VaultBrowser/VaultBrowser.css`, '.q-vb-name::after', 'font-weight')).toBe('600')
  })

  it('leaves the rules design lists as off the roles as they are (H-038: icons, the tick, the dials, the key field, the wordmark, About’s name, the platform values, the handle)', () => {
    expect(anyValue(`${C}Button/Button.css`, '.q-icon-btn', 'font-size')).toBe('16px')
    expect(anyValue(`${C}Button/Button.css`, '.q-icon-btn.rail', 'font-weight')).toBe('600')
    expect(anyValue(`${C}DoneCheckbox/DoneCheckbox.css`, '.q-done > span', 'font')).toBe('600 var(--glyph-done-size)/1 var(--font-mono)')
    expect(anyValue(`${C}Field/Field.css`, '.q-input.key', 'font')).toBe('500 14px/1.2 var(--font-mono)')
    expect(anyValue(`${C}HelperSheet/HelperSheet.css`, '.q-digit', 'font')).toBe('600 22px/1 var(--font-mono)')
    expect(anyValue(`${C}SearchResultRow/SearchResultRow.css`, '.q-result .chev', 'font-size')).toBe('15px')
    expect(anyValue(`${C}Wordmark/Wordmark.css`, '.q-wordmark', 'font')).toBe('700 19px/1 var(--font-sans)')
    expect(anyValue(`${C}Wordmark/Wordmark.css`, '.q-wordmark', 'letter-spacing')).toBe('0.14em')
    expect(anyValue('screens/about/AboutScreen.css', '.q-about-name', 'font-size')).toBe('34px')
    expect(anyValue('screens/list/AddItemForm.css', '.q-add-plat-value', 'font')).toBe('500 13px/1.2 var(--font-mono)')
    expect(anyValue('screens/list/ItemEditPopover.css', '.q-platfield-value', 'font')).toBe('500 13px/1.2 var(--font-mono)')
    expect(anyValue('screens/list/Spine.css', '.q-handle', 'font')).toBe('500 15px/1 var(--font-mono)')
  })

  it('has H-036’s Changelog link as the body role (the class `t-body`), H-037’s description as the body role and its More / Less a button (the ghost button is `t-button`)', () => {
    expect(read(`${C}VaultBrowser/VaultBrowser.tsx`)).toMatch(/className="q-vb-changelog t-body"/)
    expect(anyValue('screens/list/ListScreen.css', '.q-list-description', 'font')).toBe('var(--type-body) var(--font-sans)')
    expect(anyValue(`${C}Button/Button.css`, '.q-btn', 'font')).toBe('var(--type-button) var(--font-sans)')
    expect(read('screens/list/ListDescription.tsx')).toMatch(/<Button variant="ghost" className="q-desc-toggle"/)
  })
})

/**
 * Task 59.6 (Phase 59): eX-Zed's type A is zero. A declaration is type A when Quantum's rule for the same element reads a role for that property, so the theme's role token
 * (exzed.css) already carries it: the size and weight of a `font:` role, the role's own line, the caps tracking, the capitals. What stays in eX-Zed's stylesheets is its own:
 * a line that is not the role's line in this theme (a wrapped line on a one-box role, a one-box line on a wrapping role: layout, design's rule), the sizes and weights of the
 * elements Quantum leaves off the roles (a literal there), a glyph hidden with `font-size: 0`, and the tracking of an element whose Quantum rule sets none (B).
 * The classifier is `scripts/theme-inventory.mjs` (`--type-a`), tested on small stylesheets in `scripts/theme-inventory.test.mjs`.
 */
describe('eX-Zed has no type A declaration left (59.6)', () => {
  const found = JSON.parse(execFileSync('node', [join(import.meta.dirname, '..', '..', '..', '..', 'scripts', 'theme-inventory.mjs'), '--type-a'], { encoding: 'utf8' })) as {
    file: string
    line: number
    selector: string
    property: string
    value: string
  }[]

  it('sets no type that a role already gives the element', () => {
    expect(found.map((d) => `${d.file}:${d.line} ${d.selector} { ${d.property}: ${d.value} }`)).toEqual([])
  })

  it('has no rule of its own for the two texts that render nowhere in eX-Zed (design’s X-028): if one ever renders it takes its role’s 24px line, not a 16px line of the theme’s', () => {
    const own = readdirSync(join(import.meta.dirname)).filter((name) => /^exzed[\w-]*\.css$/.test(name))
    for (const name of own) expect(read(`styles/theme/${name}`), name).not.toMatch(/\.q-platcard-note|\.q-platpanel-sub/)
  })

  it('keeps the List Vault heading on its 24px line for good (design’s X-027): the subtitle role gives it, so no rule of its own is needed or allowed', () => {
    expect(lineOf(EXZED.subtitle)).toBe('24px')
    expect(valueOf('components/quantum/VaultShelf/VaultShelf.css', '.q-vault-label', 'font')).toBe('var(--type-subtitle) var(--font-sans)')
    expect(ruleOf('styles/theme/exzed-vault-shelf.css', 'html.theme-exzed .q-vault-label').map((d) => d.property)).toEqual(['text-transform'])
  })
})

/**
 * Task 59.7 (Phase 59): no Quantum rule sets a size, a weight or a tracking outside the ten roles, except design's off-role list (H-038: 12 rules, and the glyphs), the four weight-600
 * exceptions inside a role, the stand-ins' tracking reset and the form controls' `font: inherit`. The list is exhaustive both
 * ways: a new literal fails this test until design lists it, and an entry that no longer exists fails it until it is removed. (A line height is not here: a line that never wraps is
 * layout, and the roles give the lines of text that wraps. The sizes set in code, `ProgressSentence`'s and `MeterBar`'s, are held by the 59.4 rows above.)
 */
describe('Quantum sets no size, weight or tracking outside the roles but design’s list (59.7)', () => {
  /** [file, selector, property, value, why] */
  const ALLOWED: readonly (readonly [string, string, string, string, string])[] = [
    ["components/quantum/Banner/Banner.css", ".q-banner b", "font-weight", "600", "a weight-600 exception inside a role: a bold word in a sentence (design: Quantum keeps 600 for a name inside a sentence)"],
    ["components/quantum/Button/Button.css", ".q-icon-btn", "font-size", "16px", "off the roles as design lists them: a pixel icon button’s glyph size"],
    ["components/quantum/Button/Button.css", ".q-icon-btn.rail", "font-weight", "600", "off the roles as design lists them: the rail’s icon button (weight 600, 15px)"],
    ["components/quantum/Button/Button.css", ".q-icon-btn.rail", "font-size", "15px", "off the roles as design lists them: the rail’s icon button (weight 600, 15px)"],
    ["components/quantum/CrossHintRow/CrossHintRow.css", ".q-result.q-hint .title", "font-weight", "600", "a weight-600 exception inside a role: the cross-category hint’s list name"],
    ["components/quantum/DoneCheckbox/DoneCheckbox.css", ".q-done > span", "font", "600 var(--glyph-done-size)/1 var(--font-mono)", "off the roles as design lists them: the ✓ glyph in the done box (eX-Zed draws a mask)"],
    ["components/quantum/Field/Field.css", ".q-input.key", "font", "500 14px/1.2 var(--font-mono)", "off the roles as design lists them: the API key field (mono 500 14px; eX-Zed keeps 16px, X-026)"],
    ["components/quantum/HelperSheet/HelperSheet.css", ".q-digit", "font", "600 22px/1 var(--font-mono)", "off the roles as design lists them: Surprise Me’s digits"],
    ["components/quantum/PlatformPanel/PlatformPanel.css", ".q-platpanel-token span", "font-size", "13px", "a glyph, off the roles as design lists it: the platform token’s mark"],
    ["components/quantum/SearchResultRow/SearchResultRow.css", ".q-result .chev", "font-size", "15px", "off the roles as design lists them: the result row’s chevron"],
    ["components/quantum/VaultBrowser/VaultBrowser.css", ".q-vb-cat.on", "font-weight", "600", "a weight-600 exception inside a role: the picked category in the Vault"],
    ["components/quantum/VaultBrowser/VaultBrowser.css", ".q-vb-name::after", "font-weight", "600", "a weight-600 exception: the width reserve that stops the bold name moving the column"],
    ["components/quantum/Wordmark/Wordmark.css", ".q-wordmark", "font", "700 19px/1 var(--font-sans)", "off the roles as design lists them: the wordmark"],
    ["components/quantum/Wordmark/Wordmark.css", ".q-wordmark", "letter-spacing", "0.14em", "off the roles as design lists them: the wordmark"],
    ["components/quantum/Wordmark/Wordmark.css", ".q-wordmark > b", "font-weight", "inherit", "a glyph, off the roles as design lists it: the wordmark’s bold takes the wordmark’s weight"],
    ["screens/about/AboutScreen.css", ".q-about-name", "font-weight", "700", "off the roles as design lists them: About’s app name"],
    ["screens/about/AboutScreen.css", ".q-about-name", "font-size", "34px", "off the roles as design lists them: About’s app name"],
    ["screens/about/AboutScreen.css", ".q-about-name", "letter-spacing", "-0.03em", "off the roles as design lists them: About’s app name"],
    ["screens/list/AddItemForm.css", ".q-add-plat-value", "font", "500 13px/1.2 var(--font-mono)", "off the roles as design lists them: the platform value in the add row"],
    ["screens/list/AddItemForm.css", ".q-add-plat-value", "letter-spacing", "0.04em", "off the roles as design lists them: the platform value in the add row"],
    ["screens/list/AddItemForm.css", ".q-add-plat-value.empty", "letter-spacing", "0", "the stand-in of an off-role value: its tracking is reset (the stand-in is the body role’s one variant)"],
    ["screens/list/ItemEditPopover.css", ".q-platfield-value", "font", "500 13px/1.2 var(--font-mono)", "off the roles as design lists them: the platform value in the Edit popover"],
    ["screens/list/ItemEditPopover.css", ".q-platfield-value", "letter-spacing", "0.04em", "off the roles as design lists them: the platform value in the Edit popover"],
    ["screens/list/ItemEditPopover.css", ".q-platfield-value.empty, .q-tagchoice-value.empty", "letter-spacing", "0", "the stand-in of an off-role value: its tracking is reset (the stand-in is the body role’s one variant)"],
    ["screens/list/JumpRail.css", ".q-rail-toggle", "font", "600 15px/1 var(--font-sans)", "a glyph, off the roles as design lists it: the rail’s toggle"],
    ["screens/list/JumpRail.css", ".q-rail-entry .tick", "font-size", "12px", "a glyph, off the roles as design lists it: the rail entry’s tick"],
    ["screens/list/Spine.css", ".q-handle", "font", "500 15px/1 var(--font-mono)", "off the roles as design lists them: a row’s drag handle"],
    ["screens/list/Spine.css", ".q-handle", "letter-spacing", "-3px", "off the roles as design lists them: a row’s drag handle"],
    ["styles/quantum/base.css", "button, input, textarea, select", "font", "inherit", "the form controls’ reset: `font: inherit` sets nothing of its own (form controls take no role of their own)"],
  ]
  const key = (file: string, selector: string, property: string, value: string) => `${file} | ${selector} | ${property}: ${value}`

  const found = JSON.parse(execFileSync('node', [join(import.meta.dirname, '..', '..', '..', '..', 'scripts', 'theme-inventory.mjs'), '--type-literals'], { encoding: 'utf8' })) as {
    file: string
    selector: string
    property: string
    value: string
  }[]

  it('has every literal on the list, and nothing on the list that is gone', () => {
    const now = found.map((d) => key(d.file, d.selector, d.property, d.value)).sort()
    const listed = ALLOWED.map(([file, selector, property, value]) => key(file, selector, property, value)).sort()
    expect(now).toEqual(listed)
  })

  it('has the group head’s time read the meta role and its all-done mark the caps role, with no size of their own (design’s answer to 59.7, X-029)', () => {
    const spine = declarations(read('screens/list/Spine.css'))
    const own = (selector: string) => spine.filter((d) => plain(d.selector) === plain(selector))
    expect(own('.q-group .q-left:not(.all-done)').map((d) => `${d.property}: ${d.value}`)).toEqual(['font: var(--type-meta) var(--font-mono)', 'font-variant-numeric: tabular-nums'])
    expect(own('.q-group .q-left.all-done')).toEqual([])
    expect(own('.q-group .q-left')).toEqual([])
    expect(declarations(read('components/quantum/ProgressSentence/ProgressSentence.css')).find((d) => plain(d.selector) === '.q-left.all-done' && d.property === 'font')?.value).toBe('var(--type-caps) var(--font-mono)')
  })

  it('gives every entry its reason', () => {
    for (const [file, selector, , , why] of ALLOWED) expect(why.length, `${file} ${selector}`).toBeGreaterThan(10)
  })
})

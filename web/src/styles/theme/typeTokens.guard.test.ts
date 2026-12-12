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
    expect(titles).toMatch(/\.q-vb-empty-title,\s*html\.theme-exzed \.q-pick-item,\s*html\.theme-exzed \.q-reel-name \{[^}]*background:\s*var\(--subtitle-fill\)/)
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
    // Text that had no type of its own and took the root: now the role by name, its box unchanged (the dot's line holds the sentence's height; the loading text sits in a 56px box).
    [`${C}ProgressSentence/ProgressSentence.css`, '.q-sep', 'body', '21.75px', { tab: true }],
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

  it('keeps the two off-role fields at 16px in eX-Zed, one weight (the import buffer and the key field: Quantum’s `.q-input.code` and `.q-input.key` are heavier than the field rule that gave up its size)', () => {
    const fields = 'styles/theme/exzed-fields.css'
    expect(valueOf(fields, 'html.theme-exzed .q-input.code, html.theme-exzed .q-input.key', 'font-size')).toBe('16px')
    expect(valueOf(fields, 'html.theme-exzed .q-input.code, html.theme-exzed .q-input.key', 'font-weight')).toBe('400')
  })

  it('does not hand a form control the page’s tabular figures: a field’s role is said without `inherit` (its figures were `normal`) and keeps its 1.2 line', () => {
    for (const selector of ['.q-input.sm', '.q-input::placeholder']) {
      expect(valueOf('components/quantum/Field/Field.css', selector, 'font-variant-numeric'), selector).toBeUndefined()
      expect(valueOf('components/quantum/Field/Field.css', selector, 'line-height'), selector).toBe('1.2')
    }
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

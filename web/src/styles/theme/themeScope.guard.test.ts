import { describe, expect, it } from 'vitest'
import { read, stylesheets, themeScopedSelectors } from './cssGuard.js'

/**
 * The ratchet (Phase 54.3, DECISIONS 2026-12-26): a component stylesheet gets no new rule for one theme. A theme's difference is a value in a token,
 * or a rule in that theme's own stylesheet (`styles/theme/<theme>-*.css`); what themes may differ in is `docs/DESIGN.md` section 4. The rules that
 * stay are listed here with their reasons. The list may only shrink: a new theme-scoped selector fails, and so does an entry no rule matches.
 */
const OWN_STYLESHEET = /^styles\/theme\/(?:exzed|moebius)(?:-[\w-]+)?\.css$/

interface Allowed {
  file: string
  /** Why the rule is in a component stylesheet. */
  why: string
  selectors: readonly string[]
}

/** Every entry is "Quantum's drawing, kept off eX-Zed": a third theme that shares Quantum's structure matches them, which is what it wants. */
const ALLOWED: readonly Allowed[] = [
  {
    file: 'components/quantum/Button/Button.css',
    why: 'Quantum’s lit row icon, a wash in a 26px square; eX-Zed draws its row controls its own way (H-045)',
    selectors: [
      'html:not(.theme-exzed) .q-icon-btn.row:where(:not(:disabled)):hover',
      "html:not(.theme-exzed) .q-icon-btn.row[aria-expanded='true']",
      'html:not(.theme-exzed) .q-icon-btn.row:focus-visible',
    ],
  },
  {
    file: 'components/quantum/HelperSheet/HelperSheet.css',
    why: 'a disabled shelf chip restates its rest look; eX-Zed’s chips are drawn in exzed-chips.css',
    selectors: ['html:not(.theme-exzed) .q-shelves .q-chip.none:where(:not(:disabled)):hover'],
  },
  {
    file: 'components/quantum/Sheet/Sheet.css',
    why: 'the explanation’s width follows Quantum’s sheet head; eX-Zed’s sheet has its own width (BL-213)',
    selectors: ['html:not(.theme-exzed) .q-sheet-explain'],
  },
  {
    file: 'screens/list/AddItemForm.css',
    why: 'the add row’s two lines under a 960px list; eX-Zed steps by its own measure (H-050, D74.3)',
    selectors: [
      'html:not(.theme-exzed) .q-list[data-narrow] .q-add-item-row',
      'html:not(.theme-exzed) .q-list[data-narrow] .q-add-item-row > .q-field:first-child',
      'html:not(.theme-exzed) .q-list[data-narrow] .q-add-item-row > .q-combo',
      'html:not(.theme-exzed) .q-list[data-narrow] .q-add-item-row > .q-add-plat-field',
      'html:not(.theme-exzed) .q-list[data-narrow] .q-add-item-row > .q-combo',
      'html:not(.theme-exzed) .q-list[data-narrow] .q-add-item-row > .q-combo + .q-combo',
      'html:not(.theme-exzed) .q-list[data-narrow] .q-add-item-row > .q-add-plat-field',
    ],
  },
  {
    file: 'screens/list/ItemInfoCard.css',
    why: 'the note card’s ✎ lights as a row icon; eX-Zed draws its own',
    selectors: ['html:not(.theme-exzed) .q-info-head .q-icon-btn:not(:disabled):hover', 'html:not(.theme-exzed) .q-info-head .q-icon-btn:focus-visible'],
  },
  {
    file: 'screens/list/ListScreen.css',
    why: 'Quantum’s More / Less control; eX-Zed draws its own, a paper cell',
    selectors: ['html:not(.theme-exzed) .q-btn.q-desc-toggle', "html:not(.theme-exzed) .q-list-desc[data-open='false'] .q-btn.q-desc-toggle"],
  },
  {
    file: 'screens/list/Spine.css',
    why: 'Quantum’s lit drag handle; eX-Zed’s is its own block (H-045, X-036)',
    selectors: [
      'html:not(.theme-exzed) .q-item[data-pointer] .q-handle:hover',
      'html:not(.theme-exzed) .q-group[data-pointer] .q-handle:hover',
      'html:not(.theme-exzed) .q-item.dragging .q-handle',
      'html:not(.theme-exzed) .q-group.dragging .q-handle',
    ],
  },
]

const files = stylesheets().filter((path) => !OWN_STYLESHEET.test(path))

const found = files.flatMap((file) => themeScopedSelectors(read(file)).map((selector) => `${file}: ${selector}`))
const listed = ALLOWED.flatMap((entry) => entry.selectors.map((selector) => `${entry.file}: ${selector}`))

/** What `from` holds that `take` does not, counting copies: a second rule with a listed selector is new too. */
const without = (from: readonly string[], take: readonly string[]): string[] => {
  const left = [...take]
  return from.filter((item) => {
    const at = left.indexOf(item)
    if (at === -1) return true
    left.splice(at, 1)
    return false
  })
}

describe('theme-scoped rules in component stylesheets', () => {
  it('are looked for in every stylesheet but a theme’s own', () => {
    expect(files.length).toBeGreaterThan(50)
    expect(files).toContain('screens/settings/SettingsScreen.css')
    expect(files).toContain('styles/theme/contract.css')
    expect(files).toContain('styles/quantum/base.css')
    expect(files).not.toContain('styles/theme/exzed.css')
    expect(files).not.toContain('styles/theme/exzed-chips.css')
  })

  it('are none but the listed ones', () => {
    const added = without(found, listed)

    expect(
      added,
      'A rule for one theme in a component stylesheet. docs/DESIGN.md section 4 lists what themes may differ in: give the difference to a token, or put ' +
        'the rule in the theme’s own stylesheet (styles/theme/<theme>-*.css). If it has to stay here, add it to ALLOWED with its reason.',
    ).toEqual([])
  })

  it('are all still there: an entry no rule matches comes off the list, so the count only falls', () => {
    expect(without(listed, found)).toEqual([])
  })
})

describe('what counts as a theme-scoped selector', () => {
  it.each([
    ['a theme class', 'html.theme-exzed .q-a { color: red; }', ['html.theme-exzed .q-a']],
    ['a theme not yet built', '.theme-moebius .q-a { color: red; }', ['.theme-moebius .q-a']],
    ['every theme but one', 'html:not(.theme-exzed) .q-a { color: red; }', ['html:not(.theme-exzed) .q-a']],
    ['only the themed parts of a list', '.q-a,\nhtml.theme-exzed .q-b,\n.q-c { color: red; }', ['html.theme-exzed .q-b']],
    ['a rule inside an at-rule', '@media (min-width: 10px) { html.theme-exzed .q-a { color: red; } }', ['html.theme-exzed .q-a']],
    ['a rule that only nests others', 'html.theme-exzed { .q-a { color: red; } }', ['html.theme-exzed']],
    ['a theme’s skins by prefix', "[data-theme^='exzed'] .q-a { color: red; }", ["[data-theme^='exzed'] .q-a"]],
    ['one of a theme’s skins', '[data-theme="moebius-01"] .q-a { color: red; }', ['[data-theme="moebius-01"] .q-a']],
  ])('takes %s', (_, css, expected) => {
    expect(themeScopedSelectors(css)).toEqual(expected)
  })

  it.each([
    ['a comment', '/* html.theme-exzed .q-a { } */ .q-a { color: red; }'],
    ['a Quantum skin', "[data-theme='dark-violet'] .q-a { color: red; }"],
    ['a class that only starts alike', '.q-theme-row { color: red; }'],
    ['a value', ".q-a { content: '.theme-exzed'; }"],
  ])('leaves %s alone', (_, css) => {
    expect(themeScopedSelectors(css)).toEqual([])
  })
})

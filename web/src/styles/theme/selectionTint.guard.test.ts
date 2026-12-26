import { describe, expect, it } from 'vitest'
import { declarations, definitions, plain, read, stylesheets } from './cssGuard.js'

/**
 * Phase 62, task 62.3 (H-045, owner 2026-12-07; eX-Zed X-022 point 11, option C): a selection is never the main action's fill. In Quantum it is the `selected` tint with an accent edge and `ink`
 * words, and under the pointer the `hover` wash lies over the tint; in eX-Zed it is the `acc` block with a 2px `paper` gap inside its edge. The role guard holds the token values; this holds which
 * rule reads them. `e2e/selection-tint.spec.ts` measures the drawing.
 */
const WASH = 'linear-gradient(var(--c-hover-ground), var(--c-hover-ground)), var(--c-selected-ground)'
const value = (file: string, selector: string, property: string) =>
  plain(
    declarations(read(file))
      // Any part of a selector list: the facet dropdown's hover rule is its open rule too (62.4).
      .filter((d) => [d.selector, ...d.selector.split(',')].some((part) => part.replace(/\s+/g, ' ').trim() === selector) && d.property === property)
      .at(-1)?.value ?? '',
  )

const Q = 'components/quantum/'
/** Every place Quantum draws a selection with its own edge: the rule at rest and the rule under the pointer. */
const SELECTIONS: readonly { file: string; rest: string; over: string }[] = [
  { file: `${Q}ToggleChip/ToggleChip.css`, rest: ".q-chip[aria-pressed='true']", over: ".q-chip[aria-pressed='true']:where(:not(:disabled)):hover" },
  { file: 'screens/settings/SettingsScreen.css', rest: ".q-chip.choice.skin[aria-pressed='true']", over: ".q-chip.choice.skin[aria-pressed='true']:where(:not(:disabled)):hover" },
  { file: `${Q}FacetToggle/FacetToggle.css`, rest: ".q-facet button[aria-pressed='true']", over: ".q-facet button[aria-pressed='true']:hover" },
  { file: `${Q}FacetToggle/FacetToggle.css`, rest: ".q-facet .q-facet-summary[data-on='true']", over: ".q-facet .q-facet-summary[data-on='true']:hover" },
  { file: `${Q}StatusPicker/StatusPicker.css`, rest: ".q-status-picker button[aria-pressed='true']", over: ".q-status-picker button[aria-pressed='true']:hover" },
  { file: `${Q}AppHeader/AppHeader.css`, rest: ".q-pop-menu button[aria-current='true']", over: ".q-pop-menu button[aria-current='true']:hover" },
  { file: 'screens/list/ListScreen.css', rest: ".q-hide-done[aria-pressed='true']", over: ".q-hide-done[aria-pressed='true']:hover" },
  { file: `${Q}Home/Home.css`, rest: '.q-help-row .q-btn.quiet.on', over: '.q-help-row .q-btn.quiet.on:where(:not(:disabled)):hover' },
  { file: `${Q}HelperSheet/HelperSheet.css`, rest: '.q-tired-picker .option.current', over: '.q-tired-picker .option.current:hover' },
]

describe('a selection is a tint (62.3)', () => {
  it.each([
    ['--c-selected-ground', 'var(--selected)'],
    ['--c-selected-ink', 'var(--ink)'],
    ['--c-selected-line', 'var(--accent)'],
  ])('has %s read %s', (token, expected) => {
    expect(plain(definitions(token, ['styles/theme/contract.css'])[0] ?? '')).toBe(expected)
  })

  it('leaves no temporary selection token or tab brightness behind', () => {
    for (const file of stylesheets()) expect(read(file), file).not.toMatch(/--c-selected-ground-hover|--c-selected-ink-ink|--c-selected-line-accent|--c-selected-hover-hover|--hover-filter-tab/)
  })

  it.each(SELECTIONS)('draws $rest from the roles, at rest and under the pointer', ({ file, rest, over }) => {
    expect(value(file, rest, 'background'), 'ground').toBe('var(--c-selected-ground)')
    expect(value(file, rest, 'border-color'), 'edge').toBe('var(--c-selected-line)')
    expect(value(file, over, 'background'), 'the wash over the tint').toBe(plain(WASH))
    expect(value(file, over, 'filter'), 'no brightness step').toBe('')
  })

  it.each(SELECTIONS.filter((s) => !s.rest.includes('tired')))('gives $rest `ink` words', ({ file, rest }) => {
    expect(value(file, rest, 'color')).toBe('var(--c-selected-ink)')
  })

  it('tints a picked platform row, which is a list row and has no edge', () => {
    const file = `${Q}PlatformPanel/PlatformPanel.css`
    expect(value(file, ".q-platpanel-row[aria-pressed='true']", 'background')).toBe('var(--c-selected-ground)')
    expect(value(file, ".q-platpanel-row[aria-pressed='true']:hover", 'background')).toBe(plain(WASH))
  })

  it('grows the chosen tab out of the strip: an accent edge on top and sides, and the strip’s 2px line accent under it', () => {
    const file = `${Q}TabStrip/TabStrip.css`
    const rest = ".q-tabs button[aria-selected='true']"
    expect(value(file, rest, 'background')).toBe('var(--c-selected-ground)')
    expect(value(file, rest, 'color')).toBe('var(--c-selected-ink)')
    expect(value(file, rest, 'box-shadow')).toBe('var(--e-selected-tab)')
    expect(plain(definitions('--e-selected-tab', ['styles/theme/contract.css'])[0] ?? '')).toBe(
      plain('inset 0 1px 0 var(--c-selected-line), inset 1px 0 0 var(--c-selected-line), inset -1px 0 0 var(--c-selected-line), 0 2px 0 var(--c-selected-line)'),
    )
    expect(value(file, `${rest}:hover`, 'background')).toBe(plain(WASH))
    expect(value(file, `${rest}:hover`, 'filter')).toBe('')
  })

  it('draws a pressed facet’s whole accent edge over its neighbour’s in a joined run (the run draws each shared edge once)', () => {
    const file = `${Q}FacetToggle/FacetToggle.css`
    const selector = ".q-facet-seg button[aria-pressed='true']"
    expect(value(file, selector, 'position')).toBe('relative')
    expect(value(file, selector, 'z-index')).toBe('1')
    expect(value(file, selector, 'margin-left')).toBe('calc(-1 * var(--line-w))')
    expect(value(file, selector, 'border-left')).toBe('var(--line-w) solid var(--c-selected-line)')
  })

  it.each([
    ['styles/theme/exzed-chips.css', "html.theme-exzed .q-chip[aria-pressed='true'], html.theme-exzed .q-status-picker button[aria-pressed='true'], html.theme-exzed .q-facet button[aria-pressed='true'], html.theme-exzed .q-facet .q-facet-summary[data-on='true']"],
    ['styles/theme/exzed-chips.css', "html.theme-exzed .q-tabs button[aria-selected='true'], html.theme-exzed .q-tabs button[aria-selected='true']:where(:not(:disabled)):hover"],
    ['styles/theme/exzed-owner-look.css', "html.theme-exzed .q-hide-done[aria-pressed='true'], html.theme-exzed .q-hide-done[aria-pressed='true']:where(:not(:disabled)):hover"],
    ['styles/theme/exzed.css', 'html.theme-exzed .q-pop-menu button[aria-current=true]'],
  ])('gives eX-Zed’s selection in %s the 2px paper gap (option C)', (file, selector) => {
    expect(value(file, selector, 'box-shadow')).toBe('var(--e-selected-gap)')
    expect(plain(definitions('--e-selected-gap', ['styles/theme/exzed.css'])[0] ?? '')).toBe(plain('inset 0 0 0 2px var(--zx-paper)'))
  })
})

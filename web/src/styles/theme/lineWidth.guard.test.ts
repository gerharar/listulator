import { describe, expect, it } from 'vitest'
import { declarations, definitions, plain, read, stylesheets } from './cssGuard.js'

/**
 * Phase 66.1 (M-001): a line's width is the token `--line-w`, 1px in Quantum, so a theme with another line sets one value. A theme's own stylesheets
 * draw their own widths; Quantum's art keeps its literals. The triangle's rule has its own `--group-line` and is 1px in every theme.
 */
const OWN_OR_ART = /^styles\/theme\/(?:exzed|moebius)|\/(?:Atmosphere|HeaderPlate)\.css$/

/** A literal 1px or -1px: not the end of `11px`, not the start of `1px2`. */
const ONE_PX = /(?<![\d.])-?1px(?!\w)/

const files = stylesheets().filter((path) => !OWN_OR_ART.test(path))

describe('the line width is a token (66.1)', () => {
  it('is 1px, defined once', () => {
    expect(definitions('--line-w', files).map(plain)).toEqual(['1px'])
  })

  it('has no border that writes 1px itself', () => {
    const found = files.flatMap((file) =>
      declarations(read(file))
        .filter((d) => /^border(?!.*radius)/.test(d.property) && ONE_PX.test(d.value))
        .map((d) => `${file} | ${d.selector} | ${d.property}: ${d.value}`),
    )
    expect(found).toEqual([])
  })

  /** Offsets that exist only to cover, balance or stay inside a line: at another width they must move with it. */
  it.each([
    ['components/quantum/FacetToggle/FacetToggle.css', '.q-facet-seg', 'padding'],
    ['components/quantum/FacetToggle/FacetToggle.css', '.q-facet-seg button', 'margin'],
    ['components/quantum/FacetToggle/FacetToggle.css', ".q-facet-seg button[aria-pressed='true']", 'margin-left'],
    ['components/quantum/Field/Field.css', '.q-key button', 'right'],
    ['components/quantum/Field/Field.css', '.q-key button', 'top'],
    ['components/quantum/Field/Field.css', '.q-key button', 'bottom'],
    ['components/quantum/SearchResultsStop/SearchResultsStop.css', '.q-search-stop', 'margin-top'],
    ['screens/list/JumpRail.css', '.q-rail.q-rail-out', 'top'],
    ['screens/list/ListScreen.css', '.q-filter-clear', 'right'],
    ['screens/list/ListScreen.css', '.q-filter-clear', 'top'],
    ['screens/list/ListScreen.css', '.q-filter-clear', 'bottom'],
    ['screens/list/Spine.css', '.q-item', 'padding'],
  ])('%s %s %s follows the line', (file, selector, property) => {
    const values = declarations(read(file))
      .filter((d) => d.selector === selector && d.property === property)
      .map((d) => d.value)
    expect(values.length).toBeGreaterThan(0)
    for (const value of values) expect(value).toContain('var(--line-w)')
  })
})

import { describe, expect, it } from 'vitest'
import { declarations, read } from './cssGuard.js'

/**
 * D52 (design, the eX-Zed canvas, 2026-11-20; planned as 57.14): the empty Hold My Beer shelf chip (`aria-disabled`, since 56.8) is drawn as a disabled chip, the dotted 2px `ink2`
 * outline, `ink2` label, no hover. It supersedes D10 and D48 (a live chip: ink2 label, solid frame, the hover block). The browser's view is `theme-exzed-empty-shelf`; this pins the
 * source, where a later rule of the same specificity could win by its place without a browser test noticing.
 */
const FILE = 'styles/theme/exzed-chips.css'
const all = declarations(read(FILE))
const parts = (selector: string) => selector.split(',').map((part) => part.trim())
const rulesFor = (selector: string) => all.filter((d) => parts(d.selector).includes(selector))
const DISABLED = ['html.theme-exzed .q-chip:disabled', "html.theme-exzed .q-chip[aria-disabled='true']"]

describe('the empty shelf chip is a disabled chip (D52)', () => {
  it.each(DISABLED)('%s draws the dotted ink2 outline with no solid border and an ink2 label', (selector) => {
    const rule = Object.fromEntries(rulesFor(selector).map((d) => [d.property, d.value]))

    expect(rule).toMatchObject({ background: 'var(--zx-dotted)', 'background-origin': 'border-box', 'border-color': 'transparent', color: 'var(--zx-ink2)' })
  })

  it('has no hover: every chip hover rule keeps :where(:not(:disabled)) and the disabled rules come after them, so the look at rest also wins under the pointer', () => {
    const order = all.map((d) => d.selector)
    const lastHover = Math.max(...order.map((selector, index) => (parts(selector).some((part) => part.startsWith('html.theme-exzed .q-chip') && part.endsWith(':hover')) ? index : -1)))
    const firstDisabled = Math.min(...DISABLED.map((selector) => order.findIndex((entry) => parts(entry).includes(selector))))

    expect(lastHover, 'the chip hover rules are in the file').toBeGreaterThan(-1)
    expect(firstDisabled, 'the disabled rules are in the file').toBeGreaterThan(-1)
    expect(firstDisabled).toBeGreaterThan(lastHover)
  })

  it('has no rule of its own left over from D10 or D48: nothing in the file names a shelf with none', () => {
    expect(all.filter((d) => /\.q-chip\.none\b/.test(d.selector)).map((d) => d.selector)).toEqual([])
  })

  it('keeps a shelf with lists in ink (D10 stands for it)', () => {
    const rule = rulesFor("html.theme-exzed .q-shelves .q-chip:not(.none):not([aria-pressed='true']):where(:not(:disabled)):not(:hover)")

    expect(rule.find((d) => d.property === 'color')?.value).toBe('var(--zx-ink)')
  })
})

import { describe, expect, it } from 'vitest'
import { declarations, read, drawnUnderExzed } from './cssGuard.js'

/**
 * D47 and D66 (design, 2026-11-29), read at the source: what reacts to the pointer is `ctl`, what only informs is `ink2`. 57.12n and 57.12o had drawn three lines that only inform in `ctl` from the
 * boards' `dim ctlc` class, which design called its own error; and a platform chip that is a button (a click opens the platform list) had been `ink2`. The browser's view of each is in
 * `theme-exzed-search-key-progress`, `-preview-head`, `-search-mega-stop` and `-tags`; this pins that the rules say it too, in the file that sets them.
 */
const colour = (file: string, selector: string) =>
  declarations(read(file))
    .filter((d) => d.selector.split(',').map((part) => part.trim()).includes(`html.theme-exzed ${selector}`) && d.property === 'color')
    .map((d) => d.value)

describe('lines that only inform are ink2, never ctl (D47, D66)', () => {
  it.each([
    ['styles/theme/exzed-search.css', '.q-search-progress'],
    ['styles/theme/exzed-search.css', '.q-result-more .unavailable'],
    ['styles/theme/exzed-preview.css', '.q-preview-progress'],
  ])('%s: %s is ink2', (file, selector) => {
    const own = colour(file, selector)
    const values = own.length > 0 ? own : [drawnUnderExzed(selector, 'color') ?? ''].filter(Boolean)

    expect(values.length, `${selector} sets a colour`).toBeGreaterThan(0)
    expect(values.every((value) => value === 'var(--zx-ink2)'), values.join(', ')).toBe(true)
  })
})

describe('a platform chip that is a button is a control (D66, BL-188)', () => {
  const FILE = 'styles/theme/exzed-tags.css'
  const props = (selector: string) => Object.fromEntries(declarations(read(FILE)).filter((d) => d.selector.split(',').map((part) => part.trim()).includes(selector)).map((d) => [d.property, d.value]))

  it('has its outline and text in ctl, and is not the read-only chip or the add chip', () => {
    expect(props('html.theme-exzed button.q-plat:where(:not(.q-tag-add))')).toEqual({ 'border-color': 'var(--zx-ctl)', color: 'var(--zx-ctl)' })
  })

  it('gives the add chip (a button that opens the platform list) a ctl outline and ctl text, a solid 2px one (D68)', () => {
    const rule = props('html.theme-exzed button.q-tag-add.q-tag-add')

    expect(rule).toMatchObject({ border: '2px solid var(--zx-ctl)', color: 'var(--zx-ctl)' })
    expect(rule.border).not.toMatch(/dotted|dashed/)
  })

  it('leaves the read-only chip, the empty slot and the medium tag in ink2: none of their rules sets ctl', () => {
    const named = (part: string) => (d: { selector: string }) => d.selector.split(',').map((x) => x.trim()).some((x) => x === `html.theme-exzed ${part}`)
    const ctl = (d: { property: string; value: string }) => ['color', 'border-color', 'border'].includes(d.property) && d.value.includes('--zx-ctl')
    const all = declarations(read(FILE))

    for (const part of ['.q-plat.readonly', '.q-plat-gap', '.q-tag', '.q-tag.kind']) expect(all.filter(named(part)).filter(ctl), part).toEqual([])
  })

  it('lights on hover with the highlight, a rule more specific than the resting ctl', () => {
    expect(props('html.theme-exzed .q-plat:where(:not(:disabled):not(.readonly)):hover')).toMatchObject({ background: 'var(--zx-hl-bg)', color: 'var(--zx-hl-ink)' })
  })
})

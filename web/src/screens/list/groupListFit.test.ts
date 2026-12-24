import { describe, expect, it } from 'vitest'
import { LANGUAGES } from '../../lib/preferences/language.js'
import { EXZED_BAR_CUTOFF, fitExzedBar, fitQuantumBar, type HeadRoom } from './groupListFit.js'
import * as groupListFit from './groupListFit.js'

/**
 * A head, in pixels: `room` is what its name, its years and its bar share (the gaps between them already taken off), `name` the whole name, `floor` its first nine characters, `years` the years with the gap before
 * them (0: a head without).
 */
const head = (room: number, over: Partial<HeadRoom> = {}): HeadRoom => ({ room, name: 300, floor: 150, years: 100, ...over })

describe('fitExzedBar (X-044, X-048): the list decides only the bar', () => {
  /** The room a head with a 300px name and 100px of years needs for each bar: the bars are framed, 164 and 84. */
  const FULL = 300 + 100 + 164
  const SHORT_FLOOR = 150 + 84
  const fit = (heads: HeadRoom[], listWidth = 1184) => fitExzedBar(heads, { listWidth, language: 'en' })
  const roomy = head(2000)

  it('keeps full bars while every head shows its name and years whole beside them', () => {
    expect(fit([head(FULL), roomy])).toBe('full')
    expect(fit([])).toBe('full')
  })

  it('steps every bar to 80 when one head cannot show name and years beside 160', () => {
    expect(fit([roomy, head(FULL - 1)])).toBe('short')
  })

  it('keeps the bars 80 however little room a head has for its years: they drop on that head, never on the list (X-048)', () => {
    expect(fit([roomy, head(SHORT_FLOOR)])).toBe('short')
    expect(fit([roomy, head(300 + 84 - 1)])).toBe('short')
  })

  it('drops every bar when one head cannot keep nine characters of name beside an 80 one', () => {
    expect(fit([roomy, head(SHORT_FLOOR - 1)])).toBe('none')
    expect(fit([head(0)])).toBe('none')
  })

  it('never asks a name shorter than the floor for more than itself', () => {
    expect(fit([head(100 + 84, { name: 100, years: 0 })])).toBe('short')
    expect(fit([head(100 + 84 - 1, { name: 100, years: 0 })])).toBe('none')
  })

  it('is not moved by a head without years: it asks for nothing but its name', () => {
    expect(fit([head(300 + 164, { years: 0 }), roomy])).toBe('full')
    expect(fit([head(300 + 164 - 1, { years: 0 }), roomy])).toBe('short')
  })

  it('takes a room short by the rounding of a fraction of a pixel as fitting', () => {
    expect(fit([head(FULL - 0.4)])).toBe('full')
  })

  it.each(LANGUAGES)('takes no step at or above the cutoff in %s, whatever a head needs', (language) => {
    const cutoff = EXZED_BAR_CUTOFF[language]
    expect(fitExzedBar([head(0)], { listWidth: cutoff, language })).toBe('full')
    expect(fitExzedBar([head(0)], { listWidth: cutoff - 1, language })).toBe('none')
  })

  it('has design’s cutoffs: 1376 in English, 1504 in German and Russian (X-050 item 2: X-048’s 1408 and 1536 less the 32px rows no longer indent; measured in BL-245)', () => {
    expect(EXZED_BAR_CUTOFF).toEqual({ en: 1376, de: 1504, ru: 1504 })
  })
})

describe('fitQuantumBar (H-050 as changed 2026-12-24, BL-253): the list decides only the bar, one width for every head, at any list width', () => {
  const full = 180
  const least = 59
  const fit = (heads: HeadRoom[]) => fitQuantumBar(heads, { full, least })
  const roomy = head(2000)
  /** A head with a 300px name and 100px of years needs this for a bar of `bar` pixels. */
  const needs = (bar: number) => 300 + 100 + bar

  it('keeps full bars while every name shows whole with its years beside them', () => {
    expect(fit([roomy, head(needs(full))])).toBe(full)
    expect(fit([])).toBe(full)
  })

  it('gives every head the width the one with the least room needs', () => {
    expect(fit([roomy, head(needs(120)), head(needs(150))])).toBe(120)
    expect(fit([roomy, head(needs(least))])).toBe(least)
  })

  it('never goes under the smallest bar: a head with less room than that has its own years dropped and its name cut (`fitHeadYears`), the list’s bar stays', () => {
    expect(fit([roomy, head(needs(least) - 1)])).toBe(least)
    expect(fit([roomy, head(0)])).toBe(least)
  })

  it('never goes over the whole bar', () => {
    expect(fit([roomy])).toBe(full)
  })

  it('asks of a head without years only its name', () => {
    expect(fit([head(300 + 120, { years: 0 }), roomy])).toBe(120)
  })

  it('is not moved by the floor: years never decide the list, only the bar does', () => {
    expect(fit([head(needs(100), { floor: 10 })])).toBe(100)
    expect(fit([head(needs(100), { floor: 290 })])).toBe(100)
  })

  it('has no cutoff: a head short of room shortens the bars in a list as wide as you like (the owner, 2026-12-24; the 1080 of 2.0.0 is gone)', () => {
    expect(groupListFit).not.toHaveProperty('QUANTUM_BAR_CUTOFF')
    // A list's width is not an input any more: a stray one changes nothing.
    const widest = { full, least, listWidth: 5000 } as Parameters<typeof fitQuantumBar>[1]
    expect(fitQuantumBar([head(0)], widest)).toBe(least)
    expect(fitQuantumBar([roomy, head(needs(120))], widest)).toBe(120)
  })
})

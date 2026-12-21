import { describe, expect, it } from 'vitest'
import { LANGUAGES } from '../../lib/preferences/language.js'
import { EXZED_BAR_CUTOFF, fitExzedBar, fitQuantumList, type HeadRoom } from './groupListFit.js'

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

  it('has design’s cutoffs: 1408 in English, about 1536 in German and Russian (X-048; to be measured in 64.4)', () => {
    expect(EXZED_BAR_CUTOFF).toEqual({ en: 1408, de: 1536, ru: 1536 })
  })
})

describe('fitQuantumList (H-050 amended): one bar width for the list, then the years', () => {
  const full = 180
  const least = 59
  const fit = (heads: HeadRoom[], listWidth = 800) => fitQuantumList(heads, { listWidth, full, least })
  const roomy = head(2000)
  /** A head with a 300px name, 100px of years, needs this for a bar of `bar` pixels. */
  const needs = (bar: number) => 300 + 100 + bar

  it('keeps full bars while every name shows whole with its years beside them', () => {
    expect(fit([roomy, head(needs(full))])).toEqual({ bar: full, years: true })
    expect(fit([])).toEqual({ bar: full, years: true })
  })

  it('gives every head the width the one with the least room needs', () => {
    expect(fit([roomy, head(needs(120)), head(needs(150))])).toEqual({ bar: 120, years: true })
    expect(fit([roomy, head(needs(least))])).toEqual({ bar: least, years: true })
  })

  it('never goes under the smallest bar: the name is cut there, the years still on while nine characters show', () => {
    expect(fit([roomy, head(needs(least) - 1)])).toEqual({ bar: least, years: true })
    expect(fit([roomy, head(150 + 100 + least)])).toEqual({ bar: least, years: true })
  })

  it('then drops the years from every head when one cannot show nine characters with its own, the bars staying smallest', () => {
    expect(fit([roomy, head(150 + 100 + least - 1)])).toEqual({ bar: least, years: false })
    expect(fit([roomy, head(0)])).toEqual({ bar: least, years: false })
  })

  it('does not drop the years for a head that has none, however little room it has', () => {
    expect(fit([roomy, head(10, { years: 0 })])).toEqual({ bar: least, years: true })
  })

  it('never asks a name shorter than nine characters for more than itself', () => {
    expect(fit([head(80 + 100 + least, { name: 80 })])).toEqual({ bar: least, years: true })
  })

  it('takes a room short by the rounding of a fraction of a pixel as fitting', () => {
    expect(fit([head(150 + 100 + least - 0.4)])).toEqual({ bar: least, years: true })
  })

  it('takes no step at 960 and wider, whatever a head needs', () => {
    expect(fit([head(0)], 960)).toEqual({ bar: full, years: true })
    expect(fit([head(0)], 959)).toEqual({ bar: least, years: false })
  })
})

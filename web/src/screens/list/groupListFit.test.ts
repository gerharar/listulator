import { describe, expect, it } from 'vitest'
import { LANGUAGES } from '../../lib/preferences/language.js'
import { EXZED_BAR_CUTOFF, fitExzedList, fitQuantumList, type HeadRoom } from './groupListFit.js'

/**
 * A head, in pixels: `room` is what its name, its years and its bar share (the gaps between them already taken off), `name` the whole name, `floor` its first nine characters, `years` the years with the gap before
 * them (0: a head without).
 */
const head = (room: number, over: Partial<HeadRoom> = {}): HeadRoom => ({ room, name: 300, floor: 150, years: 100, ...over })

describe('fitExzedList (X-044, X-047): the list takes the furthest step any head needs', () => {
  /** The room a head with a 300px name and 100px of years needs for each step: the bars are framed, 164 and 84. */
  const FULL = 300 + 100 + 164
  const SHORT = 300 + 100 + 84
  const NAME_ONLY = 300 + 84
  const FLOOR = 150 + 84
  const fit = (heads: HeadRoom[], listWidth = 1184) => fitExzedList(heads, { listWidth, language: 'en' })
  const roomy = head(2000)

  it('keeps full bars and the years while every name shows whole beside them', () => {
    expect(fit([head(FULL), roomy])).toEqual({ bar: 'full', years: true })
    expect(fit([])).toEqual({ bar: 'full', years: true })
  })

  it('steps every bar to 80 when one head cannot, the years still there', () => {
    expect(fit([roomy, head(FULL - 1)])).toEqual({ bar: 'short', years: true })
    expect(fit([roomy, head(SHORT)])).toEqual({ bar: 'short', years: true })
  })

  it('then drops the years from every head, and the bars stay 80 although 160 would fit without them', () => {
    expect(fit([roomy, head(SHORT - 1)])).toEqual({ bar: 'short', years: false })
    expect(300 + 164).toBeLessThan(SHORT - 1)
  })

  it('cuts names with the bars still 80, down to the floor', () => {
    expect(fit([roomy, head(NAME_ONLY - 1)])).toEqual({ bar: 'short', years: false })
    expect(fit([roomy, head(FLOOR)])).toEqual({ bar: 'short', years: false })
  })

  it('drops every bar when one head cannot keep the floor beside an 80 one', () => {
    expect(fit([roomy, head(FLOOR - 1)])).toEqual({ bar: 'none', years: false })
  })

  it('never asks a name shorter than the floor for more than itself', () => {
    expect(fit([head(100 + 84, { name: 100, years: 0 })])).toEqual({ bar: 'short', years: true })
    expect(fit([head(100 + 84 - 1, { name: 100, years: 0 })])).toEqual({ bar: 'none', years: false })
  })

  it('takes the years off every head when a head without years has its name cut: it is past that step (X-047 item 3)', () => {
    const noYears = { years: 0 }
    expect(fit([head(FULL), head(300 + 84, noYears)])).toEqual({ bar: 'short', years: true })
    expect(fit([head(FULL), head(300 + 84 - 1, noYears)])).toEqual({ bar: 'short', years: false })
  })

  it('takes a room short by the rounding of a fraction of a pixel as fitting', () => {
    expect(fit([head(FULL - 0.4)])).toEqual({ bar: 'full', years: true })
  })

  it.each(LANGUAGES)('takes no step at or above the cutoff in %s, whatever a head needs', (language) => {
    const cutoff = EXZED_BAR_CUTOFF[language]
    expect(fitExzedList([head(0)], { listWidth: cutoff, language })).toEqual({ bar: 'full', years: true })
    expect(fitExzedList([head(0)], { listWidth: cutoff - 1, language })).toEqual({ bar: 'none', years: false })
  })

  it('has design’s cutoffs: 1416 in English, about 1544 in German and Russian (to be measured in 64.4)', () => {
    expect(EXZED_BAR_CUTOFF).toEqual({ en: 1416, de: 1544, ru: 1544 })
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

import { describe, expect, it } from 'vitest'
import { fitGroupHead } from './groupHeadFit.js'

/** eX-Zed's cell: the pixel face is 16px wide per character. The bars are framed: 164 and 84. A gap is 8. */
const cell = 16
/** "Dungeon Siege III" and "(2002–2011)". */
const name = 17 * cell
const years = 11 * cell
const fit = (room: number, over: { name?: number; years?: number } = {}) => fitGroupHead({ room, name, years, cell, ...over })

/** The room each step needs: name, its gap and years, the bar, the bar's gap. */
const FULL = name + 8 + years + 164 + 8
const SHORT = name + 8 + years + 84 + 8
/** Without the years: the name's 9 characters and the 80px bar. */
const FLOOR = 9 * cell + 84 + 8

describe('fitGroupHead (X-042): what gives way on an eX-Zed group head short of room', () => {
  it('keeps the 160 bar and the years while both fit beside the whole name', () => {
    expect(fit(FULL)).toEqual({ bar: 'full', years: true })
    expect(fit(2000)).toEqual({ bar: 'full', years: true })
  })

  it('steps the bar to 80 first, the years still there', () => {
    expect(fit(FULL - 1)).toEqual({ bar: 'short', years: true })
    expect(fit(SHORT)).toEqual({ bar: 'short', years: true })
  })

  it('then drops the years whole, and the bar stays 80 although the 160 one would fit without them', () => {
    expect(fit(SHORT - 1)).toEqual({ bar: 'short', years: false })
    expect(name + 164 + 8).toBeLessThan(SHORT - 1)
  })

  it('then cuts the name, the bar still 80, down to 9 characters', () => {
    expect(fit(name + 84 + 8 - 1)).toEqual({ bar: 'short', years: false })
    expect(fit(FLOOR)).toEqual({ bar: 'short', years: false })
  })

  it('last drops the bar', () => {
    expect(fit(FLOOR - 1)).toEqual({ bar: 'none', years: false })
    expect(fit(0)).toEqual({ bar: 'none', years: false })
  })

  it('never asks a name shorter than 9 characters for more than itself', () => {
    const short = 6 * cell
    expect(fit(short + 84 + 8, { name: short })).toEqual({ bar: 'short', years: false })
    expect(fit(short + 84 + 8 - 1, { name: short })).toEqual({ bar: 'none', years: false })
  })

  it('steps a head without years straight from the bar to the name', () => {
    expect(fit(name + 164 + 8, { years: 0 })).toEqual({ bar: 'full', years: true })
    expect(fit(name + 164 + 8 - 1, { years: 0 })).toEqual({ bar: 'short', years: true })
    expect(fit(FLOOR, { years: 0 })).toEqual({ bar: 'short', years: true })
    expect(fit(FLOOR - 1, { years: 0 })).toEqual({ bar: 'none', years: true })
  })

  it('takes a room short by the rounding of a fraction of a pixel as fitting', () => {
    expect(fit(FULL - 0.4)).toEqual({ bar: 'full', years: true })
  })
})

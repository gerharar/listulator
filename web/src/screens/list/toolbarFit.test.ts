import { describe, expect, it } from 'vitest'
import { FIELD_LEAST, FIELD_MOST, chooseToolbarFit } from './toolbarFit.js'

/** D71 (2026-11-30): the list toolbar's ladder in eX-Zed. The browser spec measures it on the real screen; this pins the order the steps are taken in. */
describe('chooseToolbarFit (D71)', () => {
  it('keeps every word and the 250px field when the toolbar fits as it is', () => {
    expect(chooseToolbarFit({ fits: () => true, slack: () => 99 })).toEqual({ fit: 'words', field: FIELD_MOST })
  })

  it('shrinks the field first, by exactly what is missing, not under 160px', () => {
    const asked: string[] = []
    const choice = chooseToolbarFit({
      fits: (fit) => (asked.push(fit), fit !== 'words'),
      slack: () => 40,
    })

    expect(choice).toEqual({ fit: 'field', field: FIELD_LEAST + 40 })
    expect(asked).toEqual(['words', 'field'])
  })

  it('never lets the field grow past 250px, however much room is left', () => {
    expect(chooseToolbarFit({ fits: (fit) => fit !== 'words', slack: () => 500 })).toEqual({ fit: 'field', field: FIELD_MOST })
  })

  it('drops the words only when the shortest field is still not enough, and keeps the field at 160px', () => {
    const asked: string[] = []
    const choice = chooseToolbarFit({ fits: (fit) => (asked.push(fit), fit === 'icons'), slack: () => 12 })

    expect(choice).toEqual({ fit: 'icons', field: FIELD_LEAST })
    expect(asked).toEqual(['words', 'field', 'icons'])
  })

  it('shortens the count only when the icons are still not enough (X-062)', () => {
    const asked: string[] = []
    const choice = chooseToolbarFit({ fits: (fit) => (asked.push(fit), fit === 'short'), slack: () => 0 })

    expect(choice).toEqual({ fit: 'short', field: FIELD_LEAST })
    expect(asked).toEqual(['words', 'field', 'icons', 'short'])
  })

  it('stays on the short count when nothing fits: the right-hand group wraps, as a block, in CSS', () => {
    expect(chooseToolbarFit({ fits: () => false, slack: () => 0 })).toEqual({ fit: 'short', field: FIELD_LEAST })
  })
})

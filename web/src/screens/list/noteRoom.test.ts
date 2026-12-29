import { describe, expect, it } from 'vitest'
import { de } from '../../locale/de.js'
import { en } from '../../locale/en.js'
import { ru } from '../../locale/ru.js'
import { noteRoomFor, shortNoteRoomFor } from './noteRoom.js'

/** H-019 revision: the count note sits in a slot as many characters wide as the longest form it takes, so it moves nothing beside it. */
describe('noteRoomFor', () => {
  it.each([
    ['en', en.quantum.list.filter],
    ['ru', ru.quantum.list.filter],
    ['de', de.quantum.list.filter],
  ])('is the "n of n shown" form in %s, the longest the note can be while filtering', (_language, filter) => {
    expect(noteRoomFor(598, filter)).toBe(filter.shown(598, 598))
  })

  it('grows with the digits of the total, so a list of a thousand items has the room for four', () => {
    const { filter } = en.quantum.list

    expect(noteRoomFor(1000, filter).length).toBe(noteRoomFor(100, filter).length + 2)
  })

  it('is the plain form when a language writes that one longer, and the first on a tie', () => {
    const forms = { shown: (a: number, b: number) => `${a}/${b}`, total: (n: number) => `${n} items in all` }

    expect(noteRoomFor(7, forms)).toBe('7 items in all')
    expect(noteRoomFor(7, { shown: () => 'abc', total: () => 'xyz' })).toBe('abc')
  })
})

/** X-062: eX-Zed's short count, taken before its toolbar wraps. */
describe('shortNoteRoomFor', () => {
  it.each([
    ['en', en.quantum.list.filter, '12 of 120'],
    ['de', de.quantum.list.filter, '12 von 120'],
    ['ru', ru.quantum.list.filter, '12 из 120'],
  ])('%s drops "shown", and its slot holds the longer of the resting count and "n of n"', (_language, filter, short) => {
    expect(filter.shownShort(12, 120)).toBe(short)
    expect(shortNoteRoomFor(120, filter).length).toBe(Math.max(filter.total(120).length, filter.shownShort(120, 120).length))
    expect(shortNoteRoomFor(120, filter).length).toBeLessThan(noteRoomFor(120, filter).length)
  })
})

import { describe, expect, it } from 'vitest'
import { keepsYear } from './yearFit.js'

// X-049: a row's year shows whenever title and year fit together, and drops whole before the title is cut.
describe('keepsYear', () => {
  const sizes = { title: 200, gap: 8, year: 96, room: 400 }

  it('keeps a shown year while the title beside it is whole', () => {
    expect(keepsYear({ ...sizes, shown: true, cut: false })).toBe(true)
  })

  it('drops a shown year as soon as the title beside it is cut', () => {
    expect(keepsYear({ ...sizes, shown: true, cut: true })).toBe(false)
  })

  it('brings a dropped year back once both fit with a pixel to spare', () => {
    expect(keepsYear({ ...sizes, shown: false, cut: false, room: 305 })).toBe(true)
  })

  // The title's full width is a whole number; a year that came back on the exact figure could be dropped again at once, for ever.
  it('leaves it dropped on the exact figure', () => {
    expect(keepsYear({ ...sizes, shown: false, cut: false, room: 304 })).toBe(false)
  })

  it('leaves it dropped where the title fits alone but not beside it', () => {
    expect(keepsYear({ ...sizes, shown: false, cut: false, room: 250 })).toBe(false)
  })
})

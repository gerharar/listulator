// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { opensUp, roomToRowEnd } from './dropDirection.js'

describe('opensUp', () => {
  it('opens down while the list fits below the field', () => {
    expect(opensUp({ top: 300, bottom: 337 }, 900)).toBe(false)
  })

  it('opens up when the list would run past the window’s bottom and there is more room above', () => {
    expect(opensUp({ top: 820, bottom: 857 }, 900)).toBe(true)
  })

  it('stays down when there is even less room above', () => {
    expect(opensUp({ top: 60, bottom: 97 }, 200)).toBe(false)
  })
})

describe('roomToRowEnd', () => {
  const place = (element: HTMLElement, left: number, right: number) => {
    element.getBoundingClientRect = () => ({ left, right, top: 0, bottom: 40, width: right - left, height: 40, x: left, y: 0, toJSON: () => ({}) })
  }

  it('gives the room from the field’s left edge to the add row’s end', () => {
    const row = document.createElement('div')
    row.className = 'q-add-item-row'
    const field = document.createElement('input')
    row.append(field)
    place(row, 100, 876.6)
    place(field, 324, 524)

    expect(roomToRowEnd(field)).toEqual({ '--room': '552px' })
  })

  it('gives nothing outside the add row', () => {
    const field = document.createElement('input')
    document.createElement('div').append(field)

    expect(roomToRowEnd(field)).toBeNull()
  })
})

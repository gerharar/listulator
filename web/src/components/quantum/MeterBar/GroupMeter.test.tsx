// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeContext } from '../DocumentTheme/ThemeContext.js'
import { GroupMeter, meterFit } from './GroupMeter.js'

/** jsdom lays nothing out: the slot's width is given, and the observer is called by hand. */
let width = 0
let resized: (() => void)[] = []
beforeEach(() => {
  width = 0
  resized = []
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly callback: () => void) {}
      observe() {
        resized.push(this.callback)
      }
      disconnect() {}
    },
  )
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const resize = (next: number) => {
  width = next
  act(() => resized.forEach((callback) => callback()))
}
const px = (sizes: { cell: number; gap: number }) => 20 * (sizes.cell + sizes.gap) - sizes.gap

describe('meterFit (H-050): a group head’s bar, shortened in whole cells', () => {
  it('is the designed 7px cell and 2px gap when there is room', () => {
    expect(meterFit(178, 1)).toEqual({ cell: 7, gap: 2 })
    expect(meterFit(500, 1)).toEqual({ cell: 7, gap: 2 })
  })

  it('takes the widest whole-pixel cells that fit, down to 2px cells with 1px gaps (59px)', () => {
    expect(px(meterFit(177, 1))).toBe(158)
    expect(px(meterFit(100, 1))).toBe(98)
    expect(meterFit(59, 1)).toEqual({ cell: 2, gap: 1 })
    expect(meterFit(10, 1)).toEqual({ cell: 2, gap: 1 })
  })

  it('keeps every cell and gap a whole number of device pixels at 125%', () => {
    for (const slot of [63.2, 90, 140, 173.6]) {
      const { cell, gap } = meterFit(slot, 1.25)
      expect(Number.isInteger(Math.round(cell * 1.25 * 1000) / 1000)).toBe(true)
      expect(Number.isInteger(Math.round(gap * 1.25 * 1000) / 1000)).toBe(true)
      expect(px({ cell, gap })).toBeLessThanOrEqual(slot + 0.01)
    }
  })
})

const drawn = (theme: 'quantum' | 'exzed', done: number, short?: boolean) => {
  const view = render(
    <ThemeContext.Provider value={theme}>
      <GroupMeter done={done} total={4} short={short} />
    </ThemeContext.Provider>,
  )

  return () => view.container.querySelector<HTMLElement>('.q-meter')!
}

describe('GroupMeter', () => {
  it('is the whole bar before it has a width, and follows the slot under Quantum', () => {
    const bar = drawn('quantum', 1)
    expect(bar().style.getPropertyValue('--w')).toBe('7px')
    resize(100)
    expect(bar().style.getPropertyValue('--w')).toBe('3px')
    expect(bar().classList.contains('short')).toBe(false)
  })

  it('is 160 or 80 under eX-Zed as its head says, whatever its slot measures (X-042)', () => {
    const full = drawn('exzed', 1)
    resize(100)
    expect(full().classList.contains('short')).toBe(false)
    expect(full().querySelector('svg')).toBeNull()

    cleanup()
    expect(drawn('exzed', 1, true)().classList.contains('short')).toBe(true)
  })

  it('draws a finished short bar as the four bands, to 80 by 16', () => {
    const bar = drawn('exzed', 4, true)
    const svg = bar().querySelector('svg')!
    expect(svg.getAttribute('viewBox')).toBe('0 0 80 16')
    expect([...new Set([...svg.querySelectorAll('rect')].map((rect) => rect.getAttribute('fill')))]).toEqual(['#ff0000', '#ffff00', '#00ff00', '#00ffff'])
  })
})

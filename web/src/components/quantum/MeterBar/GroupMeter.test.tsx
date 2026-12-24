// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ThemeContext } from '../DocumentTheme/ThemeContext.js'
import { GroupMeter, groupBarFit, groupBarLimits, METER_WIDTH, METER_WIDTH_MIN } from './GroupMeter.js'

afterEach(cleanup)

describe('groupBarFit (H-050, H-053): a group head’s bar is any whole pixel from 59 to 178', () => {
  it('is the whole bar, 178, when there is room', () => {
    expect(groupBarFit(178)).toBe(178)
    expect(groupBarFit(500)).toBe(178)
  })

  it('takes the width itself, a whole pixel, between the two limits', () => {
    expect(groupBarFit(177)).toBe(177)
    expect(groupBarFit(100)).toBe(100)
    expect(groupBarFit(59)).toBe(59)
  })

  it('never goes under 59, and rounds a fraction to the pixel', () => {
    expect(groupBarFit(10)).toBe(59)
    expect(groupBarFit(120.4)).toBe(120)
    expect(groupBarFit(120.6)).toBe(121)
  })

  it('has the tokens’ limits: 178 and 59 at every screen scale', () => {
    expect(groupBarLimits()).toEqual({ full: 178, least: 59 })
    expect([METER_WIDTH, METER_WIDTH_MIN]).toEqual([178, 59])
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
  it('is a solid bar in its slot under Quantum, never short', () => {
    const bar = drawn('quantum', 1)

    expect(bar().querySelectorAll('.q-meter-fill')).toHaveLength(1)
    expect(bar().classList.contains('short')).toBe(false)
    expect(bar().parentElement?.classList.contains('q-meter-slot')).toBe(true)
  })

  it('is 160 or 80 under eX-Zed as its head says (X-042)', () => {
    const full = drawn('exzed', 1)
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

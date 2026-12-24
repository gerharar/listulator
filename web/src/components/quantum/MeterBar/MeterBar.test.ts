import { describe, expect, it } from 'vitest'
import { meterPercent, meterState, spectrumFill } from './MeterBar.js'

describe('meterState (H-053: one solid bar filled to the exact share)', () => {
  it('reports the share done unrounded, as a percentage of the bar', () => {
    expect(meterState(16, 38).p).toBeCloseTo(42.1053, 4)
    expect(meterState(1, 598).p).toBeCloseTo(0.1672, 4)
    expect(meterState(299, 598).p).toBe(50)
  })

  it('draws a 7-item and a 598-item list at the same share the same way', () => {
    expect(meterState(3, 6).p).toBe(meterState(299, 598).p)
  })

  it('has no fill when nothing is done, and on an empty list, which is never full either (owner, 2026-10-31)', () => {
    expect(meterState(0, 598)).toEqual({ p: 0, none: true, full: false })
    expect(meterState(0, 0)).toEqual({ p: 0, none: true, full: false })
  })

  it('is full only when every item is done', () => {
    expect(meterState(1, 1)).toMatchObject({ none: false, full: true })
    expect(meterState(598, 598)).toMatchObject({ none: false, full: true })
    expect(meterState(597, 598)).toMatchObject({ none: false, full: false })
  })

  it('does the sum in whole numbers: 29 of 100 is 29, not 28.999…', () => {
    expect(meterState(29, 100).p).toBe(29)
    expect(meterState(57, 100).p).toBe(57)
  })
})

describe('spectrumFill (X-053: eX-Zed fills to the nearest 2px)', () => {
  it('is 2 × round(done / total × width / 2), on the 2px grid', () => {
    expect(spectrumFill(4, 60, 160)).toBe(10)
    expect(spectrumFill(25, 60, 160)).toBe(66)
    expect(spectrumFill(3, 7, 320)).toBe(138)
    expect(spectrumFill(1, 2, 80)).toBe(40)
  })

  it('shows at least 4px once anything is done, and leaves at least 4px empty until everything is', () => {
    for (const width of [80, 160, 320]) {
      expect(spectrumFill(1, 598, width)).toBe(4)
      expect(spectrumFill(597, 598, width)).toBe(width - 4)
    }
  })

  it('has no fill when nothing is done or the list is empty, and the whole width when all is done', () => {
    expect(spectrumFill(0, 598, 160)).toBe(0)
    expect(spectrumFill(0, 0, 160)).toBe(0)
    expect(spectrumFill(598, 598, 160)).toBe(160)
  })

  it('is always an even number of px within 1px of the exact share, except at the two 4px limits', () => {
    for (const width of [80, 160, 320]) {
      for (const total of [3, 7, 20, 60, 105, 598, 4001]) {
        for (let done = 1; done < total; done += Math.max(1, Math.floor(total / 40))) {
          const fill = spectrumFill(done, total, width)
          expect(fill % 2, `${done}/${total} at ${width}`).toBe(0)
          expect(fill).toBeGreaterThanOrEqual(4)
          expect(fill).toBeLessThanOrEqual(width - 4)
          const exact = (done / total) * width
          if (exact >= 4 && exact <= width - 4) expect(Math.abs(fill - exact), `${done}/${total} at ${width}`).toBeLessThanOrEqual(1)
        }
      }
    }
  })
})

describe('meterPercent (H-024: floor, “100%” only when done, “<1%” when started)', () => {
  it('rounds down, never up', () => {
    expect(meterPercent(16, 38)).toBe('42%')
    expect(meterPercent(2, 3)).toBe('66%')
    expect(meterPercent(1, 3)).toBe('33%')
    expect(meterPercent(4, 105)).toBe('3%')
  })

  it('does the sums in whole numbers, so 29 of 100 is 29% and 7 of 100 is 7% (float division gives 28 and 6)', () => {
    expect(meterPercent(29, 100)).toBe('29%')
    expect(meterPercent(57, 100)).toBe('57%')
  })

  it('reads “99%” on 597 of 598, never “100%”', () => {
    expect(meterPercent(597, 598)).toBe('99%')
    expect(meterPercent(999, 1000)).toBe('99%')
  })

  it('reads “100%” only when every item is done', () => {
    expect(meterPercent(598, 598)).toBe('100%')
    expect(meterPercent(1, 1)).toBe('100%')
  })

  it('reads “<1%” when something is done but under 1%, so a started list never reads 0%', () => {
    expect(meterPercent(1, 598)).toBe('<1%')
    expect(meterPercent(1, 101)).toBe('<1%')
    expect(meterPercent(1, 100)).toBe('1%')
  })

  it('reads “0%” when nothing is done, and on an empty list (owner, 2026-10-31)', () => {
    expect(meterPercent(0, 598)).toBe('0%')
    expect(meterPercent(0, 0)).toBe('0%')
  })
})

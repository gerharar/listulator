import { describe, expect, it } from 'vitest'
import { formatProgress, groupColumnChars } from './ProgressSentence.js'

describe('formatProgress', () => {
  it("matches the design system's own worked example, the count alone (H-024: the % sits beside the bar): 16/38 · 14h 43m left", () => {
    expect(formatProgress(16, 38, 14 * 60 + 43, null)).toEqual({
      count: '16/38',
      allDone: false,
      left: '14h 43m left',
    })
  })

  it('reads "✓ All Done" when finished and status is unknown', () => {
    expect(formatProgress(22, 22, 0, null)).toEqual({
      count: '22/22',
      allDone: true,
      left: '✓ All Done',
    })
  })

  it('reads "✓ All Done" when finished and the source is marked Complete', () => {
    expect(formatProgress(22, 22, 0, 'complete')).toEqual({
      count: '22/22',
      allDone: true,
      left: '✓ All Done',
    })
  })

  it('reads "✓ Done (for now)" when finished but the source is marked Ongoing — it is not a lie about the series', () => {
    expect(formatProgress(301, 301, 0, 'ongoing')).toEqual({
      count: '301/301',
      allDone: true,
      left: '✓ Done (for now)',
    })
  })

  it('has no time field on an empty list', () => {
    expect(formatProgress(0, 0, 0, null)).toEqual({
      count: '0/0',
      allDone: false,
      left: null,
    })
  })

  it('keeps the percentage out of the count (H-024)', () => {
    expect(formatProgress(1, 3, 60, null)).toEqual({
      count: '1/3',
      allDone: false,
      left: '1h left',
    })
  })

  describe('while lengths are still being looked up (15.7)', () => {
    it('marks the time left as approximate, since part of it is the category\'s estimate', () => {
      expect(formatProgress(16, 38, 14 * 60 + 43, null, 12)).toEqual({
        count: '16/38',
        allDone: false,
        left: '≈14h 43m left',
      })
    })

    it('says nothing different when nothing is pending', () => {
      expect(formatProgress(16, 38, 14 * 60 + 43, null, 0).left).toBe('14h 43m left')
      expect(formatProgress(16, 38, 14 * 60 + 43, null).left).toBe('14h 43m left')
    })

    it('does not touch a finished list: nothing is left to be approximate about', () => {
      expect(formatProgress(22, 22, 0, null, 3).left).toBe('✓ All Done')
    })

    it('does not give an empty list a time', () => {
      expect(formatProgress(0, 0, 0, null, 3).left).toBeNull()
    })
  })
})

describe('groupColumnChars (BL-160: the group heads\' bars start in one column)', () => {
  const items = (...minutes: number[]) => ({ minutes })
  const repeat = (count: number, minutes: number) => ({ minutes: Array.from({ length: count }, () => minutes) })

  it('is nothing for a list without groups', () => {
    expect(groupColumnChars([], 'quantum')).toEqual({ count: 0, left: 0 })
  })

  it('sizes the count by the widest group at its longest, "38/38": marking items never changes it', () => {
    expect(groupColumnChars([repeat(38, 60)], 'quantum').count).toBe(5)
    expect(groupColumnChars([repeat(38, 60), repeat(120, 60)], 'quantum').count).toBe(7)
  })

  it('sizes the time by the times the group can really show, the sums of the items still unticked, not every minute on the way down (the owner, 2026-12-02)', () => {
    // 54h and 18h read 72h, 54h or 18h left, never 71h 59m: the slot is as wide as the finished label, the widest thing the head can show.
    expect(groupColumnChars([items(54 * 60, 18 * 60)], 'quantum').left).toBe(Math.ceil(('✓ All Done'.length * 11) / 10))
  })

  it('still finds the longest sum when it is not the total: 130 episodes of 5 minutes pass through 10h 50m and 9h 55m, the first the longest', () => {
    expect(groupColumnChars([repeat(130, 5)], 'quantum').left).toBe('10h 50m left'.length)
  })

  it('finds a long sum only some subsets reach: 10h and 43m read 10h 43m left, longer than either alone', () => {
    expect(groupColumnChars([items(600, 43)], 'quantum').left).toBe('10h 43m left'.length)
  })

  it('counts a tidy 10h of 4 items of 150 minutes as what they can read: 10h, 7h 30m, 5h, 2h 30m', () => {
    expect(groupColumnChars([repeat(4, 150), items(1)], 'quantum').left).toBe(Math.max('7h 30m left'.length, Math.ceil(('✓ All Done'.length * 11) / 10)))
  })

  it('keeps room for the finished state, which Quantum draws smaller but spaced wider than the time', () => {
    expect(groupColumnChars([items(20)], 'quantum').left).toBe(Math.ceil(('✓ All Done'.length * 11) / 10))
  })

  it('counts the finished state as eX-Zed draws it: the 16px done icon and its 8px gap (1.5 characters) in place of the tick and space, then the words', () => {
    expect(groupColumnChars([items(20)], 'exzed').left).toBe('All Done'.length + 1.5)
    expect(groupColumnChars([items(54 * 60, 18 * 60)], 'exzed').left).toBe('All Done'.length + 1.5)
  })

  it('gives a group with no items a count but no time, and the widest group still decides', () => {
    expect(groupColumnChars([items()], 'quantum')).toEqual({ count: 3, left: 0 })
    expect(groupColumnChars([items(), repeat(9, 5)], 'quantum').count).toBe(3)
  })

  it('stays quick on a very long group: 3,000 items of 2 hours', () => {
    const started = performance.now()

    expect(groupColumnChars([repeat(3000, 120)], 'quantum').left).toBe(Math.max('6000h left'.length, Math.ceil(('✓ All Done'.length * 11) / 10)))
    expect(performance.now() - started).toBeLessThan(250)
  })
})

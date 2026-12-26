import { describe, expect, it } from 'vitest'
import { PEEK_BACKGROUND_KEY, resolvePeekBackground, setPeekBackground } from './peekBackground.js'
import type { PreferencesStore } from './store.js'

/** H-054 (task 67.4): the setting "Peek at the background", on unless clearly turned off. */
const holding = (value: unknown): PreferencesStore => ({ get: async () => value as string | undefined, set: async () => undefined })
const broken: PreferencesStore = {
  get: async () => {
    throw new Error('no store')
  },
  set: async () => {
    throw new Error('no store')
  },
}

describe('the peekBackground preference', () => {
  it('has the key the design names', () => {
    expect(PEEK_BACKGROUND_KEY).toBe('peekBackground')
  })

  it.each([undefined, 'true', 'yes', 'nonsense', true, 1])('is on for %s', async (value) => {
    expect(await resolvePeekBackground(holding(value))).toBe(true)
  })

  it.each(['false', 'off', 'no', '0', ' FALSE ', false, 0])('is off for %s', async (value) => {
    expect(await resolvePeekBackground(holding(value))).toBe(false)
  })

  it('is on when the store cannot be read, and a failed write is quiet', async () => {
    expect(await resolvePeekBackground(broken)).toBe(true)
    await expect(setPeekBackground(broken, false)).resolves.toBeUndefined()
  })

  it('writes the choice as text', async () => {
    const written: string[][] = []
    await setPeekBackground({ get: async () => undefined, set: async (key, value) => void written.push([key, value]) }, false)
    expect(written).toEqual([['peekBackground', 'false']])
  })
})

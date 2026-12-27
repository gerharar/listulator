import { describe, expect, it, vi } from 'vitest'
import type { PreferencesStore } from './store.js'
import { resolveMoebiusSkin, setMoebiusSkin } from './moebiusSkin.js'
import { MOEBIUS_SKINS } from './moebiusSkins.js'

function fakeStore(initial: Record<string, string> = {}): PreferencesStore {
  const data = new Map(Object.entries(initial))
  return {
    get: vi.fn(async (key: string) => data.get(key)),
    set: vi.fn(async (key: string, value: string) => {
      data.set(key, value)
    }),
  }
}

describe('Moebius’s skin (70.2, M-002)', () => {
  it('is one of thirteen, by number', () => {
    expect(MOEBIUS_SKINS).toEqual(Array.from({ length: 13 }, (_, i) => `moebius-${String(i + 1).padStart(2, '0')}`))
  })

  it.each(MOEBIUS_SKINS.map((skin, i) => [skin, i] as const))('can pick %s at random when nothing is stored, and stores it at once', async (skin, i) => {
    const store = fakeStore()

    expect(await resolveMoebiusSkin(store, () => i / 13)).toBe(skin)
    expect(store.set).toHaveBeenCalledExactlyOnceWith('moebiusSkin', skin)
    expect(await resolveMoebiusSkin(store, () => 0.999)).toBe(skin)
  })

  it.each(MOEBIUS_SKINS)('reads the stored %s back and writes nothing', async (skin) => {
    const store = fakeStore()
    await setMoebiusSkin(store, skin)
    vi.mocked(store.set).mockClear()

    expect(await resolveMoebiusSkin(store)).toBe(skin)
    expect(store.set).not.toHaveBeenCalled()
  })

  it.each(['moebius-14', 'moebius-1', 's01', 'dark-blue', ''])('draws moebius-01 for the unknown %j and leaves it stored', async (value) => {
    const store = fakeStore({ moebiusSkin: value })

    expect(await resolveMoebiusSkin(store)).toBe('moebius-01')
    expect(store.set).not.toHaveBeenCalled()
  })

  it('is moebius-01 when the store cannot be read', async () => {
    expect(await resolveMoebiusSkin({ get: () => Promise.reject(new Error('blocked')), set: async () => {} })).toBe('moebius-01')
  })
})

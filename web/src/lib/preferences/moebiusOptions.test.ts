import { describe, expect, it, vi } from 'vitest'
import type { PreferencesStore } from './store.js'
import { DEFAULT_MOEBIUS_OPTIONS, resolveMoebiusOptions, setMoebiusOption } from './moebiusOptions.js'

function fakeStore(initial: Record<string, unknown> = {}): PreferencesStore {
  const data = new Map(Object.entries(initial))
  return {
    get: vi.fn(async (key: string) => data.get(key) as string | undefined),
    set: vi.fn(async (key: string, value: string) => {
      data.set(key, value)
    }),
  }
}

describe('Moebius’s three options (72.1, M-002)', () => {
  it('are tape on, stylish disabled controls and the straight ramp with nothing stored, and reading writes nothing', async () => {
    const store = fakeStore()

    expect(await resolveMoebiusOptions(store)).toEqual({ tape: true, dashed: true, fill: 'straight' })
    expect(store.set).not.toHaveBeenCalled()
  })

  it('come back as they were set, each under its own key', async () => {
    const store = fakeStore()
    await setMoebiusOption(store, 'tape', false)
    await setMoebiusOption(store, 'dashed', true)
    await setMoebiusOption(store, 'fill', 'sun')

    expect(vi.mocked(store.set).mock.calls).toEqual([
      ['moebius.tape', 'false'],
      ['moebius.dashed', 'true'],
      ['moebius.fill', 'sun'],
    ])
    expect(await resolveMoebiusOptions(store)).toEqual({ tape: false, dashed: true, fill: 'sun' })
  })

  it.each([false, 'off', ' NO '])('reads a hand-written %j as the tape off', async (value) => {
    expect((await resolveMoebiusOptions(fakeStore({ 'moebius.tape': value }))).tape).toBe(false)
  })

  it.each([true, 'on', ' YES '])('reads a hand-written %j as dashed on', async (value) => {
    expect((await resolveMoebiusOptions(fakeStore({ 'moebius.dashed': value }))).dashed).toBe(true)
  })

  it('takes the default for a value nobody wrote, and leaves it stored', async () => {
    const store = fakeStore({ 'moebius.tape': 'maybe', 'moebius.dashed': '', 'moebius.fill': 'wavy' })

    expect(await resolveMoebiusOptions(store)).toEqual(DEFAULT_MOEBIUS_OPTIONS)
    expect(store.set).not.toHaveBeenCalled()
  })

  it('takes the defaults when the store cannot be read, and a store that cannot write is not an error', async () => {
    const broken: PreferencesStore = { get: () => Promise.reject(new Error('blocked')), set: () => Promise.reject(new Error('blocked')) }

    expect(await resolveMoebiusOptions(broken)).toEqual(DEFAULT_MOEBIUS_OPTIONS)
    await expect(setMoebiusOption(broken, 'fill', 'slant')).resolves.toBeUndefined()
  })
})

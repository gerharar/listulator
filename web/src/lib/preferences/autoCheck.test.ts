import { describe, expect, it } from 'vitest'
import type { PreferencesStore } from './store.js'
import { AUTO_CHECK_KEY, resolveAutoCheck, setAutoCheck } from './autoCheck.js'

function memoryStore(initial: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(initial))
  const store = { get: async (key: string) => data.get(key), set: async (key: string, value: string) => void data.set(key, value) } as unknown as PreferencesStore

  return { store, data }
}

/** 58.8: whether the app checks the lists with a source for new items when it starts (the owner's request of 2026-12-10). On unless clearly off. */
describe('the start-up check preference (58.8)', () => {
  it('is stored under updates:auto', () => {
    expect(AUTO_CHECK_KEY).toBe('updates:auto')
  })

  it('is on by default: nothing stored', async () => {
    expect(await resolveAutoCheck(memoryStore().store)).toBe(true)
  })

  it('is off only for a clear no, as text or as the desktop file’s boolean or number', async () => {
    for (const no of ['false', 'FALSE', ' off ', 'no', '0', false, 0]) {
      expect(await resolveAutoCheck(memoryStore({ [AUTO_CHECK_KEY]: no }).store), String(no)).toBe(false)
    }
  })

  it('is on for a yes, and for anything it cannot read', async () => {
    for (const yes of ['true', 'on', '1', true, 1, 'maybe', '', {}, null]) {
      expect(await resolveAutoCheck(memoryStore({ [AUTO_CHECK_KEY]: yes }).store), String(yes)).toBe(true)
    }
  })

  it('is on when the store cannot be read: a broken store never turns a check off by itself', async () => {
    const broken = { get: async () => Promise.reject(new Error('locked')), set: async () => undefined } as PreferencesStore

    expect(await resolveAutoCheck(broken)).toBe(true)
  })

  it('writes the text true or false, as the other settings do, and a store that cannot write is a quiet no-op', async () => {
    const { store, data } = memoryStore()

    await setAutoCheck(store, false)
    expect(data.get(AUTO_CHECK_KEY)).toBe('false')
    await setAutoCheck(store, true)
    expect(data.get(AUTO_CHECK_KEY)).toBe('true')

    const broken = { get: async () => undefined, set: async () => Promise.reject(new Error('read only')) } as PreferencesStore
    await expect(setAutoCheck(broken, false)).resolves.toBeUndefined()
  })
})

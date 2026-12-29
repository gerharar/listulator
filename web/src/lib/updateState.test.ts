import { describe, expect, it, vi } from 'vitest'
import type { PreferencesStore } from './preferences/store.js'
import { createUpdateState } from './updateState.js'

const memory = (seed: Record<string, string> = {}) => {
  const data = new Map(Object.entries(seed))
  const store: PreferencesStore = { get: async (k) => data.get(k), set: async (k, v) => void data.set(k, v), delete: async (k) => void data.delete(k) }

  return { data, store }
}

const loaded = async (seed?: Record<string, string>) => {
  const kept = memory(seed)
  const updates = createUpdateState(kept.store)
  await updates.load()

  return { updates, ...kept }
}

describe('updateState: what was dismissed before 3.0 still counts as deleted (H-062, point 9)', () => {
  it('reads the stored keys per list, and keeps the readable ones only', async () => {
    const { updates } = await loaded({ 'updates:dismissed': JSON.stringify({ a: ['x:1', 2], b: 'junk' }) })

    expect(updates.dismissedKeys('a')).toEqual(['x:1'])
    expect(updates.dismissedKeys('b')).toEqual([])
  })

  it('starts with none from text it cannot read', async () => {
    expect((await loaded({ 'updates:dismissed': '{' })).updates.dismissedKeys('a')).toEqual([])
  })

  it('drops what was found and never applied: the next check simply adds it', async () => {
    const { data } = await loaded({ 'updates:pending': '{"a":{"count":2,"checkedAt":"2026-01-01T00:00:00.000Z"}}' })

    expect(data.has('updates:pending')).toBe(false)
  })

  it('forgets the keys of lists that no longer exist', async () => {
    const { updates, data } = await loaded({ 'updates:dismissed': JSON.stringify({ a: ['1'], b: ['2'] }) })

    await updates.prune(['a'])

    expect(data.get('updates:dismissed')).toBe(JSON.stringify({ a: ['1'] }))
  })
})

describe('updateState: one add per list at a time', () => {
  it('a second run of a list joins the first; another list runs on its own', async () => {
    const { updates } = await loaded()
    let release!: (count: number) => void
    const run = vi.fn(() => new Promise<number>((resolve) => (release = resolve)))

    const first = updates.once('a', run)
    const second = updates.once('a', run)
    void updates.once('b', async () => 0)
    release(3)

    expect(await Promise.all([first, second])).toEqual([3, 3])
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('a run that ended, well or badly, is not joined', async () => {
    const { updates } = await loaded()

    await expect(updates.once('a', async () => Promise.reject(new Error('down')))).rejects.toThrow('down')

    expect(await updates.once('a', async () => 1)).toBe(1)
    expect(await updates.once('a', async () => 2)).toBe(2)
  })

  it('tells who listens which list got items, once per run, and nothing when it added none', async () => {
    const { updates } = await loaded()
    const heard = vi.fn()
    const stop = updates.onAdded(heard)

    await Promise.all([updates.once('a', async () => 2), updates.once('a', async () => 2)])
    await updates.once('b', async () => 0)
    stop()
    await updates.once('c', async () => 1)

    expect(heard.mock.calls).toEqual([['a', 2]])
  })
})

describe('updateState: whether a check runs, and when the last automatic one did (58.7)', () => {
  it('says it is checking, to subscribers, only when that changes', async () => {
    const { updates } = await loaded()
    const listener = vi.fn()
    updates.subscribe(listener)

    updates.setChecking(true)
    updates.setChecking(true)

    expect(updates.isChecking()).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('remembers the stamp across a restart, and counts one it cannot read as none', async () => {
    const { updates, store, data } = await loaded()
    expect(updates.lastAuto()).toBeUndefined()

    await updates.markAuto(new Date('2026-02-03T04:05:06.000Z'))
    const again = createUpdateState(store)
    await again.load()
    expect(again.lastAuto()?.toISOString()).toBe('2026-02-03T04:05:06.000Z')

    data.set('updates:lastAuto', 'yesterday')
    await again.load()
    expect(again.lastAuto()).toBeUndefined()
  })
})

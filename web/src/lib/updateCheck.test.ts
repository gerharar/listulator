import { describe, expect, it, vi } from 'vitest'
import type { MediaList } from './api.js'
import type { PreferencesStore } from './preferences/store.js'
import { createUpdateState } from './updateState.js'
import { CHECK_CONCURRENCY, checkList, checkLists, runStartCheck, startCheckDue } from './updateCheck.js'

const memory = (): PreferencesStore => {
  const data = new Map<string, string>()
  return { get: async (k) => data.get(k), set: async (k, v) => void data.set(k, v) }
}

const list = (id: string, externalRef: string | null = `ref:${id}`, title = `List ${id}`, status: MediaList['status'] = null) =>
  ({ id, title, externalRef, status }) as MediaList

const found = (n: number) => ({
  newItems: Array.from({ length: n }, (_, i) => ({ title: `New ${i}` })),
  upstreamCount: 10,
  existingCount: 8,
  dismissedCount: 0,
})

async function dismissing(dismissed: Record<string, string[]>) {
  const store = memory()
  await store.set('updates:dismissed', JSON.stringify(dismissed))
  const updates = createUpdateState(store)
  await updates.load()
  return updates
}

async function setup() {
  const updates = createUpdateState(memory())
  await updates.load()
  return updates
}

describe('checkLists', () => {
  it('counts what was really added: the add leaves out what the list got in the meantime (72.4k)', async () => {
    const updates = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(3)), importItems: vi.fn(async () => [{ id: 'x' }] as never) }

    expect(await checkList('a', { api, updates })).toBe(1)
  })

  it('looks only at lists that have a source', async () => {
    const updates = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(0)), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }

    await checkLists([list('a'), list('b', null), list('c')], { api, updates })

    expect(api.checkForUpdates.mock.calls).toEqual([['a', false], ['c', false]])
  })

  it('leaves out a Complete list, and checks an Ongoing one and one with no status (BL-130)', async () => {
    const updates = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(0)), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }

    const summary = await checkLists(
      [list('done', 'ref:done', 'Done', 'complete'), list('going', 'ref:going', 'Going', 'ongoing'), list('unknown', 'ref:unknown', 'Unknown', null)],
      { api, updates },
    )

    expect(api.checkForUpdates.mock.calls).toEqual([['going', false], ['unknown', false]])
    expect(summary?.checked).toBe(2)
  })

  it('checks nothing when every list with a source is Complete (BL-130)', async () => {
    const updates = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(0)), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }

    const summary = await checkLists([list('a', 'ref:a', 'A', 'complete')], { api, updates })

    expect(api.checkForUpdates).not.toHaveBeenCalled()
    expect(summary).toEqual({ checked: 0, added: [], failed: [] })
  })

  it("still checks a Complete list on its own: checkList does not look at the status (BL-130)", async () => {
    const updates = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(1)), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }

    expect(await checkList('done', { api, updates })).toBe(1)
    expect(api.checkForUpdates).toHaveBeenCalledWith('done', false)
  })

  it('goes one list at a time, in order, for lists of one source', async () => {
    const updates = await setup()
    let running = 0
    let most = 0
    const api = {
      checkForUpdates: vi.fn(async (...args: [string, boolean?]) => {
        void args
        running += 1
        most = Math.max(most, running)
        await new Promise((resolve) => setTimeout(resolve, 1))
        running -= 1
        return found(0)
      }),
      importItems: vi.fn(async (_id: string, items: unknown[]) => items as never),
    }

    await checkLists([list('a'), list('b'), list('c')], { api, updates, sourceOf: () => 'TMDB' })

    expect(most).toBe(1)
    expect(api.checkForUpdates.mock.calls.map((c) => c[0])).toEqual(['a', 'b', 'c'])
  })

  describe('several lists at once, one per source (BL-054)', () => {
    /** An API whose checks stay open until released, so what runs together can be seen. */
    function gated() {
      const open = new Map<string, () => void>()
      let running = 0
      let most = 0
      const started: string[] = []
      const api = {
        checkForUpdates: vi.fn(async (id: string) => {
          started.push(id)
          running += 1
          most = Math.max(most, running)
          await new Promise<void>((resolve) => open.set(id, resolve))
          running -= 1

          return found(id === 'b' ? 2 : 0)
        }),
        importItems: vi.fn(async (_id: string, items: unknown[]) => items as never),
      }

      return { api, open, started, most: () => most }
    }
    const SOURCES: Record<string, string> = { a: 'TMDB', b: 'MusicBrainz', c: 'Wikipedia', d: 'GitHub', e: 'Open Library', f: 'YouTube', g: 'TMDB', h: 'TMDB' }
    const sourceOf = (item: MediaList) => SOURCES[item.id]!

    it('runs lists of different sources together, and never more than the limit', async () => {
      const updates = await setup()
      const { api, open, started, most } = gated()
      const everyList = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => list(id))

      const done = checkLists(everyList, { api, updates, sourceOf })
      await vi.waitFor(() => expect(started).toHaveLength(CHECK_CONCURRENCY))
      expect(started).toEqual(['a', 'b', 'c', 'd'])
      // The fifth waits for a place, the sixth behind it.
      await Promise.resolve()
      expect(started).toHaveLength(CHECK_CONCURRENCY)

      open.get('a')!()
      await vi.waitFor(() => expect(started).toContain('e'))
      for (const id of ['b', 'c', 'd']) open.get(id)!()
      await vi.waitFor(() => expect(started).toContain('f'))
      open.get('e')!()
      open.get('f')!()
      await done

      expect(most()).toBeLessThanOrEqual(CHECK_CONCURRENCY)
      expect(most()).toBeGreaterThan(1)
    })

    it('never has two lists of one source going at once: the next of that source waits, the others pass it', async () => {
      const updates = await setup()
      const { api, open, started } = gated()

      // a, g and h are all TMDB; b is MusicBrainz.
      const done = checkLists(['a', 'g', 'h', 'b'].map((id) => list(id)), { api, updates, sourceOf })
      await vi.waitFor(() => expect(started).toEqual(['a', 'b']))

      open.get('b')!()
      await Promise.resolve()
      expect(started).toEqual(['a', 'b'])

      open.get('a')!()
      await vi.waitFor(() => expect(started).toEqual(['a', 'b', 'g']))
      open.get('g')!()
      await vi.waitFor(() => expect(started).toEqual(['a', 'b', 'g', 'h']))
      open.get('h')!()
      await done
    })

    it('reports the lists it could not reach in the order the lists are shown, whichever failed first', async () => {
      const updates = await setup()
      const finish: Record<string, () => void> = {}
      const api = {
        checkForUpdates: vi.fn(
          (id: string) =>
            new Promise<ReturnType<typeof found>>((_resolve, reject) => {
              finish[id] = () => reject(new Error(`${id} is down`))
            }),
        ),
        importItems: vi.fn(async (_id: string, items: unknown[]) => items as never),
      }

      const done = checkLists([list('a', 'ref:a', 'Ay'), list('b', 'ref:b', 'Bee'), list('c', 'ref:c', 'Sea')], { api, updates, sourceOf })
      await vi.waitFor(() => expect(Object.keys(finish)).toHaveLength(3))
      finish['c']!()
      finish['a']!()
      finish['b']!()

      expect((await done)?.failed.map((entry) => entry.title)).toEqual(['Ay', 'Bee', 'Sea'])
    })

    it('names what was added in the order the lists are shown, and counts every list it looked at', async () => {
      const updates = await setup()
      const { api, open } = gated()

      const done = checkLists(['a', 'b', 'c'].map((id) => list(id)), { api, updates, sourceOf })
      await vi.waitFor(() => expect(open.size).toBe(3))
      for (const release of [...open.values()].reverse()) release()

      expect(await done).toEqual({ checked: 3, added: [{ listId: 'b', title: 'List b', count: 2 }], failed: [] })
    })
  })

  it('adds what each list’s source has, as arrivals', async () => {
    const updates = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(2)), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }

    const summary = await checkLists([list('a', 'ref:a', 'Ay')], { api, updates })

    expect(api.importItems).toHaveBeenCalledExactlyOnceWith('a', found(2).newItems, 'import', true)
    expect(summary?.added).toEqual([{ listId: 'a', title: 'Ay', count: 2 }])
  })

  it('carries on past a list it cannot reach or add to, and reports it at the end', async () => {
    const updates = await setup()
    const api = {
      checkForUpdates: vi.fn(async (id: string) => {
        if (id === 'b') throw new Error('Source is down')
        return found(1)
      }),
      importItems: vi.fn(async (id: string, items: unknown[]) => {
        if (id === 'c') throw new Error('disk full')
        return items as never
      }),
    }

    const result = await checkLists([list('a'), list('b', 'ref:b', 'Bee'), list('c', 'ref:c', 'Sea')], { api, updates })

    expect(result?.added.map((entry) => entry.listId)).toEqual(['a'])
    expect(result?.failed).toEqual([
      { listId: 'b', title: 'Bee', message: 'Source is down' },
      { listId: 'c', title: 'Sea', message: 'disk full' },
    ])
  })

  it('says it is checking for as long as it runs, and not twice at once', async () => {
    const updates = await setup()
    let release!: () => void
    const api = {
      checkForUpdates: vi.fn(() => new Promise<ReturnType<typeof found>>((resolve) => (release = () => resolve(found(0))))),
      importItems: vi.fn(async (_id: string, items: unknown[]) => items as never),
    }

    const first = checkLists([list('a')], { api, updates })
    expect(updates.isChecking()).toBe(true)
    expect(await checkLists([list('a')], { api, updates })).toBeNull()

    release()
    await first
    expect(updates.isChecking()).toBe(false)
  })
})

describe('checkList', () => {
  it('adds what is new and says how many; a second check adds nothing', async () => {
    const updates = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(3)), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }

    expect(await checkList('a', { api, updates })).toBe(3)
    api.checkForUpdates.mockResolvedValue(found(0))
    expect(await checkList('a', { api, updates })).toBe(0)
    expect(api.importItems).toHaveBeenCalledTimes(1)
  })

  it('two checks of one list at once add once (the list’s own and the start-up one)', async () => {
    const updates = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(2)), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }

    expect(await Promise.all([checkList('a', { api, updates }), checkList('a', { api, updates })])).toEqual([2, 2])
    expect(api.importItems).toHaveBeenCalledTimes(1)
  })

  it('leaves out what was dismissed before 3.0, by the item’s reference or else its title (H-062, point 9)', async () => {
    const updates = await dismissing({ a: ['x:1', 'No ref'] })
    const items = [{ title: 'With ref', externalRef: 'x:1' }, { title: 'No ref' }, { title: 'Fresh' }]
    const api = { checkForUpdates: vi.fn(async () => ({ ...found(0), newItems: items })), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }

    expect(await checkList('a', { api, updates })).toBe(1)
    expect(api.importItems).toHaveBeenCalledWith('a', [{ title: 'Fresh' }], 'import', true)
  })

  it('lets a failure through', async () => {
    const updates = await setup()
    const api = { checkForUpdates: vi.fn(async () => { throw new Error('down') }), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }

    await expect(checkList('a', { api, updates })).rejects.toThrow('down')
  })
})

describe('runStartCheck (58.6)', () => {
  it('checks the lists that have a source and are not Complete, and no other', async () => {
    const updates = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(0)), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }

    await runStartCheck([list('a'), list('b', null), list('c', 'ref:c', 'C', 'complete'), list('d', 'ref:d', 'D', 'ongoing')], { api, updates })

    expect(api.checkForUpdates.mock.calls).toEqual([['a', false], ['d', false]])
  })

  it('adds what it finds and says what it added, to be told', async () => {
    const updates = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(2)), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }

    const summary = await runStartCheck([list('a', 'ref:a', 'Ay')], { api, updates })

    expect(summary?.added).toEqual([{ listId: 'a', title: 'Ay', count: 2 }])
    expect(api.importItems).toHaveBeenCalledTimes(1)
  })

  it('does not throw when a source fails, and still adds from the others', async () => {
    const updates = await setup()
    const api = {
      checkForUpdates: vi.fn(async (id: string) => {
        if (id === 'a') throw new Error('Source is down')

        return found(1)
      }),
      importItems: vi.fn(async (_id: string, items: unknown[]) => items as never),
    }

    const summary = await runStartCheck([list('a'), list('b')], { api, updates })

    expect(summary?.added.map((entry) => entry.listId)).toEqual(['b'])
  })

  it('has nothing to say when every source fails, and does not throw when the stamp cannot be kept', async () => {
    const down = { checkForUpdates: vi.fn(async () => Promise.reject(new Error('offline'))), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }
    expect((await runStartCheck([list('a'), list('b')], { api: down, updates: await setup() }))?.added).toEqual([])

    const broken = createUpdateState({ get: async () => undefined, set: async () => Promise.reject(new Error('disk full')) })
    await broken.load()
    const api = { checkForUpdates: vi.fn(async () => found(0)), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }
    await expect(runStartCheck([list('a')], { api, updates: broken })).resolves.not.toBeNull()
  })

  it('does not start while a check is running: the explicit one wins', async () => {
    const updates = await setup()
    updates.setChecking(true)
    const api = { checkForUpdates: vi.fn(async () => found(1)), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }

    await runStartCheck([list('a')], { api, updates })

    expect(api.checkForUpdates).not.toHaveBeenCalled()
    expect(updates.isChecking()).toBe(true)
  })

  it('keeps BL-054’s pacing: two lists of one source are never asked at once', async () => {
    const updates = await setup()
    let running = 0
    let most = 0
    const api = {
      checkForUpdates: vi.fn(async () => {
        running += 1
        most = Math.max(most, running)
        await new Promise((resolve) => setTimeout(resolve, 5))
        running -= 1

        return found(0)
      }),
      importItems: vi.fn(async (_id: string, items: unknown[]) => items as never),
    }

    await runStartCheck([list('a'), list('b'), list('c')], { api, updates, sourceOf: () => 'TMDB' })

    expect(api.checkForUpdates).toHaveBeenCalledTimes(3)
    expect(most).toBe(1)
  })
})

// 58.7 (the start-up check, slice 3): at most once a day.
const HOUR = 3_600_000
const at = (iso: string) => new Date(iso)
const NOON = at('2026-05-10T12:00:00.000Z')

describe('startCheckDue (58.7)', () => {
  it('is due with no stamp', () => {
    expect(startCheckDue(undefined, NOON)).toBe(true)
  })

  it('is not due within 24 hours, and due after more than 24', () => {
    expect(startCheckDue(new Date(NOON.getTime() - 23 * HOUR), NOON)).toBe(false)
    expect(startCheckDue(new Date(NOON.getTime() - 24 * HOUR), NOON)).toBe(false)
    expect(startCheckDue(new Date(NOON.getTime() - 25 * HOUR), NOON)).toBe(true)
  })

  it('is due when the stamp is in the future (the clock was moved back)', () => {
    expect(startCheckDue(new Date(NOON.getTime() + HOUR), NOON)).toBe(true)
  })
})

describe('runStartCheck: at most once a day (58.7)', () => {
  const ok = () => ({ checkForUpdates: vi.fn(async () => found(0)), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) })

  it('two starts within 24 hours run one check', async () => {
    const updates = await setup()
    const api = ok()

    await runStartCheck([list('a')], { api, updates }, () => NOON)
    await runStartCheck([list('a')], { api, updates }, () => new Date(NOON.getTime() + 2 * HOUR))

    expect(api.checkForUpdates).toHaveBeenCalledTimes(1)
  })

  it('a start 25 hours after the last run runs again, and stamps again', async () => {
    const updates = await setup()
    const api = ok()
    await runStartCheck([list('a')], { api, updates }, () => NOON)

    await runStartCheck([list('a')], { api, updates }, () => new Date(NOON.getTime() + 25 * HOUR))

    expect(api.checkForUpdates).toHaveBeenCalledTimes(2)
    expect(updates.lastAuto()?.getTime()).toBe(NOON.getTime() + 25 * HOUR)
  })

  it('stamps when the run ends, with the time it ended', async () => {
    const updates = await setup()
    const times = [NOON, new Date(NOON.getTime() + 5000)]

    await runStartCheck([list('a')], { api: ok(), updates }, () => times.shift() ?? NOON)

    expect(updates.lastAuto()?.getTime()).toBe(NOON.getTime() + 5000)
  })

  it('a run in which every check failed leaves the day open', async () => {
    const updates = await setup()
    const down = { checkForUpdates: vi.fn(async () => Promise.reject(new Error('offline'))), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }

    await runStartCheck([list('a'), list('b')], { api: down, updates }, () => NOON)
    expect(updates.lastAuto()).toBeUndefined()

    const api = ok()
    await runStartCheck([list('a')], { api, updates }, () => new Date(NOON.getTime() + HOUR))
    expect(api.checkForUpdates).toHaveBeenCalledTimes(1)
  })

  it('a run in which only some checks failed uses the day up', async () => {
    const updates = await setup()
    const api = { checkForUpdates: vi.fn(async (id: string) => (id === 'a' ? Promise.reject(new Error('down')) : found(0))), importItems: vi.fn(async (_id: string, items: unknown[]) => items as never) }

    await runStartCheck([list('a'), list('b')], { api, updates }, () => NOON)

    expect(updates.lastAuto()?.getTime()).toBe(NOON.getTime())
  })

  it('a start with no list to check stamps, and runs nothing', async () => {
    const updates = await setup()
    const api = ok()

    await runStartCheck([list('a', null), list('b', 'ref:b', 'B', 'complete')], { api, updates }, () => NOON)

    expect(api.checkForUpdates).not.toHaveBeenCalled()
    expect(updates.lastAuto()?.getTime()).toBe(NOON.getTime())
  })

  it('does not stamp when it could not start because the reader’s own check was running', async () => {
    const updates = await setup()
    updates.setChecking(true)

    await runStartCheck([list('a')], { api: ok(), updates }, () => NOON)

    expect(updates.lastAuto()).toBeUndefined()
  })

  it('does not stamp when nothing could be added (the day stays open)', async () => {
    const updates = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(1)), importItems: vi.fn(async () => Promise.reject(new Error('disk full'))) }

    await runStartCheck([list('a')], { api, updates }, () => NOON)

    expect(updates.lastAuto()).toBeUndefined()
  })

  it('counts an unreadable stamp as none, and a stamp in the future as due', async () => {
    const junk = createUpdateState({ get: async (key) => (key === 'updates:lastAuto' ? 'garbage' : undefined), set: async () => undefined })
    await junk.load()
    const api = ok()
    await runStartCheck([list('a')], { api, updates: junk }, () => NOON)
    expect(api.checkForUpdates).toHaveBeenCalledTimes(1)

    const future = await setup()
    await future.markAuto(new Date(NOON.getTime() + 48 * HOUR))
    const second = ok()
    await runStartCheck([list('a')], { api: second, updates: future }, () => NOON)
    expect(second.checkForUpdates).toHaveBeenCalledTimes(1)
  })
})

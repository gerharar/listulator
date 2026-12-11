import { describe, expect, it, vi } from 'vitest'
import type { MediaList } from './api.js'
import type { PreferencesStore } from './preferences/store.js'
import { createPendingUpdates } from './pendingUpdates.js'
import { applyUpdate, CHECK_CONCURRENCY, checkList, checkLists, runStartCheck, startCheckDue } from './updateCheck.js'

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

async function setup() {
  const pending = createPendingUpdates(memory())
  await pending.load()
  return pending
}

describe('checkLists', () => {
  it('looks only at lists that have a source', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(0)), importItems: vi.fn() }

    await checkLists([list('a'), list('b', null), list('c')], { api, pending })

    expect(api.checkForUpdates.mock.calls).toEqual([['a', false], ['c', false]])
  })

  it('leaves out a Complete list, and checks an Ongoing one and one with no status (BL-130)', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(0)), importItems: vi.fn() }

    const summary = await checkLists(
      [list('done', 'ref:done', 'Done', 'complete'), list('going', 'ref:going', 'Going', 'ongoing'), list('unknown', 'ref:unknown', 'Unknown', null)],
      { api, pending },
    )

    expect(api.checkForUpdates.mock.calls).toEqual([['going', false], ['unknown', false]])
    expect(summary?.checked).toBe(2)
  })

  it('checks nothing when every list with a source is Complete (BL-130)', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(0)), importItems: vi.fn() }

    const summary = await checkLists([list('a', 'ref:a', 'A', 'complete')], { api, pending })

    expect(api.checkForUpdates).not.toHaveBeenCalled()
    expect(summary).toEqual({ checked: 0, found: 0, failed: [] })
  })

  it("still checks a Complete list on its own: checkList does not look at the status (BL-130)", async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(1)), importItems: vi.fn() }

    expect(await checkList('done', { api, pending })).toBe(1)
    expect(api.checkForUpdates).toHaveBeenCalledWith('done', false)
  })

  it('goes one list at a time, in order, for lists of one source', async () => {
    const pending = await setup()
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
      importItems: vi.fn(),
    }

    await checkLists([list('a'), list('b'), list('c')], { api, pending, sourceOf: () => 'TMDB' })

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
        importItems: vi.fn(),
      }

      return { api, open, started, most: () => most }
    }
    const SOURCES: Record<string, string> = { a: 'TMDB', b: 'MusicBrainz', c: 'Wikipedia', d: 'GitHub', e: 'Open Library', f: 'YouTube', g: 'TMDB', h: 'TMDB' }
    const sourceOf = (item: MediaList) => SOURCES[item.id]!

    it('runs lists of different sources together, and never more than the limit', async () => {
      const pending = await setup()
      const { api, open, started, most } = gated()
      const everyList = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => list(id))

      const done = checkLists(everyList, { api, pending, sourceOf })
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
      const pending = await setup()
      const { api, open, started } = gated()

      // a, g and h are all TMDB; b is MusicBrainz.
      const done = checkLists(['a', 'g', 'h', 'b'].map((id) => list(id)), { api, pending, sourceOf })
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

    it('records each finding as it arrives, while the others are still being looked at', async () => {
      const pending = await setup()
      const { api, open, started } = gated()

      const done = checkLists([list('a'), list('b'), list('c')], { api, pending, sourceOf })
      await vi.waitFor(() => expect(started).toHaveLength(3))
      open.get('b')!()

      await vi.waitFor(() => expect(pending.get()['b']?.count).toBe(2))
      expect(pending.isChecking()).toBe(true)

      open.get('a')!()
      open.get('c')!()
      await done
    })

    it('reports the lists it could not reach in the order the lists are shown, whichever failed first', async () => {
      const pending = await setup()
      const finish: Record<string, () => void> = {}
      const api = {
        checkForUpdates: vi.fn(
          (id: string) =>
            new Promise<ReturnType<typeof found>>((_resolve, reject) => {
              finish[id] = () => reject(new Error(`${id} is down`))
            }),
        ),
        importItems: vi.fn(),
      }

      const done = checkLists([list('a', 'ref:a', 'Ay'), list('b', 'ref:b', 'Bee'), list('c', 'ref:c', 'Sea')], { api, pending, sourceOf })
      await vi.waitFor(() => expect(Object.keys(finish)).toHaveLength(3))
      finish['c']!()
      finish['a']!()
      finish['b']!()

      expect((await done)?.failed.map((entry) => entry.title)).toEqual(['Ay', 'Bee', 'Sea'])
    })

    it('does not let a failure to remember one finding leave other checks running: it ends when all have ended, then says so', async () => {
      const pending = await setup()
      const realSet = pending.set.bind(pending)
      vi.spyOn(pending, 'set').mockImplementation(async (id: string, count: number) => {
        if (id === 'a') throw new Error('disk full')
        await realSet(id, count)
      })
      let finishedB = false
      const api = {
        checkForUpdates: vi.fn(async (id: string) => {
          if (id === 'b') {
            await new Promise((resolve) => setTimeout(resolve, 5))
            finishedB = true
            return found(1)
          }

          return found(1)
        }),
        importItems: vi.fn(),
      }

      await expect(checkLists([list('a'), list('b')], { api, pending, sourceOf })).rejects.toThrow('disk full')

      // The slower check was not abandoned half-way, and the run is over: a new one may start.
      expect(finishedB).toBe(true)
      expect(pending.isChecking()).toBe(false)
      expect(pending.get()['b']?.count).toBe(1)
    })

    it('counts every list it looked at, found or not, as before', async () => {
      const pending = await setup()
      const { api, open } = gated()

      const done = checkLists(['a', 'b', 'c'].map((id) => list(id)), { api, pending, sourceOf })
      await vi.waitFor(() => expect(Object.keys(Object.fromEntries(open))).toHaveLength(3))
      for (const release of open.values()) release()

      expect(await done).toEqual({ checked: 3, found: 1, failed: [] })
    })
  })

  it('records each finding as soon as it arrives, not at the end', async () => {
    const pending = await setup()
    let releaseSecond!: () => void
    const api = {
      checkForUpdates: vi.fn(async (id: string) => {
        if (id === 'b') await new Promise<void>((resolve) => (releaseSecond = resolve))
        return found(id === 'a' ? 2 : 1)
      }),
      importItems: vi.fn(),
    }

    const done = checkLists([list('a'), list('b')], { api, pending })
    await vi.waitFor(() => expect(pending.get()['a']?.count).toBe(2))
    expect(pending.get()['b']).toBeUndefined()

    releaseSecond()
    await done
    expect(pending.get()['b']?.count).toBe(1)
  })

  it('clears an entry for a list that has nothing new any more', async () => {
    const pending = await setup()
    await pending.set('a', 5)
    const api = { checkForUpdates: vi.fn(async () => found(0)), importItems: vi.fn() }

    await checkLists([list('a')], { api, pending })

    expect(pending.get()).toEqual({})
  })

  it('brings a dismissed update back: an explicit check shows everything available', async () => {
    const pending = await setup()
    await pending.set('a', 2)
    await pending.remove('a')
    const api = { checkForUpdates: vi.fn(async () => found(2)), importItems: vi.fn() }

    await checkLists([list('a')], { api, pending })

    expect(pending.get()['a']?.count).toBe(2)
  })

  it('carries on past a list it cannot reach, and reports it at the end', async () => {
    const pending = await setup()
    const api = {
      checkForUpdates: vi.fn(async (id: string) => {
        if (id === 'b') throw new Error('Source is down')
        return found(1)
      }),
      importItems: vi.fn(),
    }

    const result = await checkLists([list('a'), list('b', 'ref:b', 'Bee'), list('c')], { api, pending })

    expect(result).toEqual({ checked: 3, found: 2, failed: [{ listId: 'b', title: 'Bee', message: 'Source is down' }] })
    expect(Object.keys(pending.get()).sort()).toEqual(['a', 'c'])
  })

  it('leaves the old entry alone for a list it could not reach', async () => {
    const pending = await setup()
    await pending.set('b', 4)
    const api = { checkForUpdates: vi.fn(async () => { throw new Error('down') }), importItems: vi.fn() }

    await checkLists([list('b')], { api, pending })

    expect(pending.get()['b']?.count).toBe(4)
  })

  it('says it is checking for as long as it runs, and not twice at once', async () => {
    const pending = await setup()
    let release!: () => void
    const api = {
      checkForUpdates: vi.fn(() => new Promise<ReturnType<typeof found>>((resolve) => (release = () => resolve(found(1))))),
      importItems: vi.fn(),
    }

    const first = checkLists([list('a')], { api, pending })
    expect(pending.isChecking()).toBe(true)
    const second = await checkLists([list('a')], { api, pending })
    expect(second).toBeNull()
    expect(api.checkForUpdates).toHaveBeenCalledTimes(1)

    release()
    await first
    expect(pending.isChecking()).toBe(false)
  })

  it('stops saying it is checking even when something unexpected throws', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(1)), importItems: vi.fn() }
    vi.spyOn(pending, 'set').mockRejectedValueOnce(new Error('disk full'))

    await expect(checkLists([list('a')], { api, pending })).rejects.toThrow('disk full')

    expect(pending.isChecking()).toBe(false)
  })
})

describe('checkList', () => {
  it('checks one list, records what it found, and says how many', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(3)), importItems: vi.fn() }

    expect(await checkList('a', { api, pending })).toBe(3)
    expect(pending.get()['a']?.count).toBe(3)
  })

  it('clears the entry, and says zero, when there is nothing', async () => {
    const pending = await setup()
    await pending.set('a', 3)
    const api = { checkForUpdates: vi.fn(async () => found(0)), importItems: vi.fn() }

    expect(await checkList('a', { api, pending })).toBe(0)
    expect(pending.get()).toEqual({})
  })

  it('lets a failure through, and keeps what it had', async () => {
    const pending = await setup()
    await pending.set('a', 3)
    const api = { checkForUpdates: vi.fn(async () => { throw new Error('down') }), importItems: vi.fn() }

    await expect(checkList('a', { api, pending })).rejects.toThrow('down')
    expect(pending.get()['a']?.count).toBe(3)
  })
})

describe('applyUpdate', () => {
  it('asks the source again, adds what is new as arrivals, and clears the entry', async () => {
    const pending = await setup()
    await pending.set('a', 1)
    const items = found(2).newItems
    const api = { checkForUpdates: vi.fn(async () => ({ ...found(2), newItems: items })), importItems: vi.fn(async () => []) }

    const added = await applyUpdate('a', { api, pending })

    expect(added).toBe(2)
    expect(api.checkForUpdates).toHaveBeenCalledWith('a', false)
    expect(api.importItems).toHaveBeenCalledWith('a', items, 'import', true)
    expect(pending.get()).toEqual({})
  })

  it('adds what is new NOW, not what was counted when the band appeared', async () => {
    const pending = await setup()
    await pending.set('a', 1)
    const api = { checkForUpdates: vi.fn(async () => found(4)), importItems: vi.fn(async () => []) }

    expect(await applyUpdate('a', { api, pending })).toBe(4)
  })

  it('adds nothing, and clears the entry, when the source no longer has anything new', async () => {
    const pending = await setup()
    await pending.set('a', 2)
    const api = { checkForUpdates: vi.fn(async () => found(0)), importItems: vi.fn() }

    expect(await applyUpdate('a', { api, pending })).toBe(0)
    expect(api.importItems).not.toHaveBeenCalled()
    expect(pending.get()).toEqual({})
  })

  it('keeps the entry, and lets the error through, when the add fails', async () => {
    const pending = await setup()
    await pending.set('a', 2)
    const api = {
      checkForUpdates: vi.fn(async () => found(2)),
      importItems: vi.fn(async () => { throw new Error('nope') }),
    }

    await expect(applyUpdate('a', { api, pending })).rejects.toThrow('nope')
    expect(pending.get()['a']?.count).toBe(2)
  })

  it('keeps the entry when the source cannot be reached', async () => {
    const pending = await setup()
    await pending.set('a', 2)
    const api = { checkForUpdates: vi.fn(async () => { throw new Error('down') }), importItems: vi.fn() }

    await expect(applyUpdate('a', { api, pending })).rejects.toThrow('down')
    expect(pending.get()['a']?.count).toBe(2)
  })
})

// 58.5 (the start-up check, slice 1): the automatic check drops what the reader dismissed; the explicit one shows everything.
const upstream = (...refs: string[]) => ({
  newItems: refs.map((ref) => ({ title: `Title of ${ref}`, externalRef: ref })),
  upstreamCount: 10,
  existingCount: 8,
  dismissedCount: 0,
})

describe('dismissed findings (58.5)', () => {
  it('records the keys of what it found: the item’s reference, or its title when it has none', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => ({ ...found(0), newItems: [{ title: 'No ref', externalRef: undefined }, { title: 'With ref', externalRef: 'x:1' }] })), importItems: vi.fn() }

    await checkLists([list('a')], { api, pending })

    expect(pending.get()['a']).toMatchObject({ count: 2, keys: ['No ref', 'x:1'] })
  })

  it('an automatic check after a dismissal, with the same upstream, raises no band', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => upstream('x:1', 'x:2')), importItems: vi.fn() }
    await checkLists([list('a')], { api, pending })
    await pending.dismiss('a')

    const summary = await checkLists([list('a')], { api, pending }, 'automatic')

    expect(pending.get()).toEqual({})
    expect(summary).toEqual({ checked: 1, found: 0, failed: [] })
  })

  it('an automatic check with one more item upstream raises a band of 1, keyed by that item', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => upstream('x:1', 'x:2')), importItems: vi.fn() }
    await checkLists([list('a')], { api, pending })
    await pending.dismiss('a')
    api.checkForUpdates.mockImplementation(async () => upstream('x:1', 'x:2', 'x:3'))

    const summary = await checkLists([list('a')], { api, pending }, 'automatic')

    expect(pending.get()['a']).toMatchObject({ count: 1, keys: ['x:3'] })
    expect(summary?.found).toBe(1)
  })

  it('an explicit check after the dismissal shows the full count again', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => upstream('x:1', 'x:2')), importItems: vi.fn() }
    await checkLists([list('a')], { api, pending })
    await pending.dismiss('a')

    await checkLists([list('a')], { api, pending })

    expect(pending.get()['a']).toMatchObject({ count: 2, keys: ['x:1', 'x:2'] })
  })

  it('a list’s own check follows the same two modes', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => upstream('x:1')), importItems: vi.fn() }
    await checkList('a', { api, pending })
    await pending.dismiss('a')

    expect(await checkList('a', { api, pending }, 'automatic')).toBe(0)
    expect(pending.get()).toEqual({})
    expect(await checkList('a', { api, pending })).toBe(1)
    expect(pending.get()['a']).toMatchObject({ count: 1 })
  })

  it('an automatic check that finds only dismissed items clears a stale entry the list had', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => upstream('x:1')), importItems: vi.fn() }
    await checkLists([list('a')], { api, pending })
    await pending.dismiss('a')
    await pending.set('a', 1, ['x:1'])

    await checkLists([list('a')], { api, pending }, 'automatic')

    expect(pending.get()).toEqual({})
  })

  it('applying clears the list’s dismissed keys, so a later item is a new finding again', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => upstream('x:1')), importItems: vi.fn(async () => []) }
    await checkLists([list('a')], { api, pending })
    await pending.dismiss('a')
    expect(pending.dismissedKeys('a')).toEqual(['x:1'])

    await applyUpdate('a', { api, pending })

    expect(pending.dismissedKeys('a')).toEqual([])
  })

  it('does not forget a dismissal when applying fails', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => upstream('x:1')), importItems: vi.fn(async () => Promise.reject(new Error('no'))) }
    await checkLists([list('a')], { api, pending })
    await pending.dismiss('a')

    await expect(applyUpdate('a', { api, pending })).rejects.toThrow('no')

    expect(pending.dismissedKeys('a')).toEqual(['x:1'])
  })
})

// 58.6 (the start-up check, slice 2): the run itself. Silent, automatic, applies nothing.
describe('runStartCheck (58.6)', () => {
  it('checks the lists that have a source and are not Complete, and no other', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(0)), importItems: vi.fn() }

    await runStartCheck([list('a'), list('b', null), list('c', 'ref:c', 'C', 'complete'), list('d', 'ref:d', 'D', 'ongoing')], { api, pending })

    expect(api.checkForUpdates.mock.calls).toEqual([['a', false], ['d', false]])
  })

  it('raises a band for what it finds, in the automatic mode: what the reader dismissed stays out', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => upstream('x:1', 'x:2')), importItems: vi.fn() }
    await checkLists([list('a')], { api, pending })
    await pending.dismiss('a')
    api.checkForUpdates.mockImplementation(async () => upstream('x:1', 'x:2', 'x:3'))

    await runStartCheck([list('a'), list('b')], { api, pending })

    expect(pending.get()['a']).toMatchObject({ count: 1, keys: ['x:3'] })
    expect(pending.get()['b']).toMatchObject({ count: 3 })
  })

  it('applies nothing: Update List stays the reader’s press', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async () => found(2)), importItems: vi.fn() }

    await runStartCheck([list('a')], { api, pending })

    expect(api.importItems).not.toHaveBeenCalled()
  })

  it('is silent when a source fails, and still checks the others', async () => {
    const pending = await setup()
    const api = {
      checkForUpdates: vi.fn(async (id: string) => {
        if (id === 'a') throw new Error('Source is down')

        return found(1)
      }),
      importItems: vi.fn(),
    }

    await expect(runStartCheck([list('a'), list('b')], { api, pending })).resolves.toBeUndefined()

    expect(pending.get()['b']).toMatchObject({ count: 1 })
    expect(pending.get()['a']).toBeUndefined()
  })

  it('is silent when every source fails, and when the finding cannot be remembered', async () => {
    const down = { checkForUpdates: vi.fn(async () => Promise.reject(new Error('offline'))), importItems: vi.fn() }
    await expect(runStartCheck([list('a'), list('b')], { api: down, pending: await setup() })).resolves.toBeUndefined()

    const broken = createPendingUpdates({ get: async () => undefined, set: async () => Promise.reject(new Error('disk full')) })
    await broken.load()
    const api = { checkForUpdates: vi.fn(async () => found(1)), importItems: vi.fn() }
    await expect(runStartCheck([list('a')], { api, pending: broken })).resolves.toBeUndefined()
  })

  it('does not start while a check is running: the explicit one wins', async () => {
    const pending = await setup()
    pending.setChecking(true)
    const api = { checkForUpdates: vi.fn(async () => found(1)), importItems: vi.fn() }

    await runStartCheck([list('a')], { api, pending })

    expect(api.checkForUpdates).not.toHaveBeenCalled()
    expect(pending.isChecking()).toBe(true)
  })

  it('keeps BL-054’s pacing: two lists of one source are never asked at once', async () => {
    const pending = await setup()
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
      importItems: vi.fn(),
    }

    await runStartCheck([list('a'), list('b'), list('c')], { api, pending, sourceOf: () => 'TMDB' })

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
  const ok = () => ({ checkForUpdates: vi.fn(async () => found(0)), importItems: vi.fn() })

  it('two starts within 24 hours run one check', async () => {
    const pending = await setup()
    const api = ok()

    await runStartCheck([list('a')], { api, pending }, () => NOON)
    await runStartCheck([list('a')], { api, pending }, () => new Date(NOON.getTime() + 2 * HOUR))

    expect(api.checkForUpdates).toHaveBeenCalledTimes(1)
  })

  it('a start 25 hours after the last run runs again, and stamps again', async () => {
    const pending = await setup()
    const api = ok()
    await runStartCheck([list('a')], { api, pending }, () => NOON)

    await runStartCheck([list('a')], { api, pending }, () => new Date(NOON.getTime() + 25 * HOUR))

    expect(api.checkForUpdates).toHaveBeenCalledTimes(2)
    expect(pending.lastAuto()?.getTime()).toBe(NOON.getTime() + 25 * HOUR)
  })

  it('stamps when the run ends, with the time it ended', async () => {
    const pending = await setup()
    const times = [NOON, new Date(NOON.getTime() + 5000)]

    await runStartCheck([list('a')], { api: ok(), pending }, () => times.shift() ?? NOON)

    expect(pending.lastAuto()?.getTime()).toBe(NOON.getTime() + 5000)
  })

  it('a run in which every check failed leaves the day open', async () => {
    const pending = await setup()
    const down = { checkForUpdates: vi.fn(async () => Promise.reject(new Error('offline'))), importItems: vi.fn() }

    await runStartCheck([list('a'), list('b')], { api: down, pending }, () => NOON)
    expect(pending.lastAuto()).toBeUndefined()

    const api = ok()
    await runStartCheck([list('a')], { api, pending }, () => new Date(NOON.getTime() + HOUR))
    expect(api.checkForUpdates).toHaveBeenCalledTimes(1)
  })

  it('a run in which only some checks failed uses the day up', async () => {
    const pending = await setup()
    const api = { checkForUpdates: vi.fn(async (id: string) => (id === 'a' ? Promise.reject(new Error('down')) : found(0))), importItems: vi.fn() }

    await runStartCheck([list('a'), list('b')], { api, pending }, () => NOON)

    expect(pending.lastAuto()?.getTime()).toBe(NOON.getTime())
  })

  it('a start with no list to check stamps, and runs nothing', async () => {
    const pending = await setup()
    const api = ok()

    await runStartCheck([list('a', null), list('b', 'ref:b', 'B', 'complete')], { api, pending }, () => NOON)

    expect(api.checkForUpdates).not.toHaveBeenCalled()
    expect(pending.lastAuto()?.getTime()).toBe(NOON.getTime())
  })

  it('does not stamp when it could not start because the reader’s own check was running', async () => {
    const pending = await setup()
    pending.setChecking(true)

    await runStartCheck([list('a')], { api: ok(), pending }, () => NOON)

    expect(pending.lastAuto()).toBeUndefined()
  })

  it('does not stamp when a finding could not be stored (the day stays open)', async () => {
    const broken = createPendingUpdates({ get: async () => undefined, set: async () => Promise.reject(new Error('disk full')) })
    await broken.load()
    const api = { checkForUpdates: vi.fn(async () => found(1)), importItems: vi.fn() }

    await runStartCheck([list('a')], { api, pending: broken }, () => NOON)

    expect(broken.lastAuto()).toBeUndefined()
  })

  it('counts an unreadable stamp as none, and a stamp in the future as due', async () => {
    const junk = createPendingUpdates({ get: async (key) => (key === 'updates:lastAuto' ? 'garbage' : undefined), set: async () => undefined })
    await junk.load()
    const api = ok()
    await runStartCheck([list('a')], { api, pending: junk }, () => NOON)
    expect(api.checkForUpdates).toHaveBeenCalledTimes(1)

    const future = await setup()
    await future.markAuto(new Date(NOON.getTime() + 48 * HOUR))
    const second = ok()
    await runStartCheck([list('a')], { api: second, pending: future }, () => NOON)
    expect(second.checkForUpdates).toHaveBeenCalledTimes(1)
  })
})

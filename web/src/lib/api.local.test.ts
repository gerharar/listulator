import BetterSqlite3 from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createMediaTypeRegistry,
  type ExpandOptions,
  type MediaType,
  type MediaTypeCandidate,
  type RuntimeLookup,
  type SearchAdapter,
} from '../../../server/src/ingestion/mediaTypes.js'
import { createTestApp, type TestApp } from '../../../server/src/testing/harness.js'

/**
 * Task 15.6: the desktop builds a list at once from a listing and fills its lengths afterwards, the same as
 * the server does (15.5). The SQL plugin is replaced by a real in-memory SQLite (the real migrations run),
 * and the registry by a fake source that can skip and later look lengths up.
 */

let sqlite: BetterSqlite3.Database
/** The real plugin answers over an IPC, so statements of two overlapping calls take turns; a test turns that on (BL-103). */
let yieldBetweenStatements = false
/** Bytes the SQL plugin has sent back to the webview since a test last zeroed this: what the IPC carries (BL-104). */
let bytesSelected = 0
/** A statement that should fail once, as a plugin call that errors half-way through a rebuild would (28.4): armed by a test, disarmed when it fires. */
let failOnce: ((sql: string) => boolean) | null = null
const pause = () => (yieldBetweenStatements ? new Promise((resolve) => setImmediate(resolve)) : undefined)
const positional = (sql: string) => sql.replace(/\$\d+/g, '?')

vi.mock('@tauri-apps/plugin-sql', async () => {
  // Every statement goes through the desktop's isolation hook first, as in the built app (19.12.3).
  const { sqlThroughHook } = await import('./isolationHook.testing.js')
  const checked = sqlThroughHook()

  return {
    default: {
      load: vi.fn(async () => ({
        execute: async (sql: string, params: unknown[] = []) => {
          checked('execute', sql, params)
          batchSpy.pluginWrites += 1
          await pause()
          if (failOnce?.(sql)) {
            failOnce = null
            throw new Error('boom')
          }
          sqlite.prepare(positional(sql)).run(...params)
        },
        select: async (sql: string, params: unknown[] = []) => {
          checked('select', sql, params)
          if (/^\s*(insert|update|delete)\b/i.test(sql)) batchSpy.pluginWrites += 1
          await pause()
          // An `insert … returning` reaches the plugin as a select.
          if (failOnce?.(sql)) {
            failOnce = null
            throw new Error('boom')
          }
          const rows = sqlite.prepare(positional(sql)).all(...params)
          bytesSelected += JSON.stringify(rows).length
          return rows
        },
      })),
    },
  }
})

// The migrations (53.4) and the whole-list rewrites (53.5) are calls of the native `sql_batch`: a real SQLite behind it, after the isolation hook
// has looked at it. `calls` counts them; `options` can make the process die in the middle of the next one (a stand-in for a kill).
const batchSpy = vi.hoisted(() => ({ calls: 0, pluginWrites: 0, options: {} as { dieAfterStatements?: number } }))
vi.mock('@tauri-apps/api/core', async () => {
  const { nativeInvoke } = await import('./db/sqlBatch.testing.js')
  const run = nativeInvoke(() => sqlite, () => batchSpy.options)

  return {
    invoke: async (command: string, args?: unknown) => {
      if (command === 'sql_batch') batchSpy.calls += 1

      return await run(command, args)
    },
  }
})

const registryHolder = vi.hoisted(() => ({ current: [] as readonly MediaType[] }))
vi.mock('./ingestion/localMediaTypes.js', () => ({
  getLocalMediaTypes: async () => registryHolder.current,
  resetLocalMediaTypes: () => undefined,
  LOCAL_FETCHERS: {},
}))

const DEFAULT_MINUTES = 120

/** Films `film:N`: 1 to 3 under `first`, 2 to 4 under `second`, in two seasons so grouping is exercised. */
function filmSource(options: { available?: boolean; answer?: (ref: string) => RuntimeLookup } = {}) {
  let gate: Promise<void> | undefined
  const hold = (): (() => void) => {
    let release!: () => void
    gate = new Promise<void>((resolve) => (release = resolve))

    return release
  }
  /** A source can change after a list was built from it: `grow('first', [1, 2, 3, 4])`. */
  const overrides = new Map<string, number[]>()
  const grow = (ref: string, numbers: number[]) => void overrides.set(ref, numbers)
  const expand = vi.fn(async (ref: string, expandOptions?: ExpandOptions) => ({
    items: (overrides.get(ref) ?? (ref === 'huge' ? Array.from({ length: 10_001 }, (_, index) => index + 1) : ref === 'first' ? [1, 2, 3] : [2, 3, 4])).map(
      (n): MediaTypeCandidate => ({
        title: `Film ${n}`,
        externalRef: `film:${n}`,
        year: 2000 + n,
        group: n % 2 === 0 ? 'Even' : 'Odd',
        ...(expandOptions?.runtimes === 'skip' ? {} : { timeToConsumeMinutes: 100 + n }),
      }),
    ),
  }))
  const enrich = vi.fn(async (refs: string[]) => {
    await gate

    return new Map(refs.map((ref): [string, RuntimeLookup] => [ref, options.answer?.(ref) ?? { status: 'found', minutes: 100 + Number(ref.split(':')[1]) }]))
  })
  const adapter: SearchAdapter = {
    isAvailable: () => options.available ?? true,
    search: async () => [],
    expand,
    enrich,
    enrichPrefixes: ['film'],
  }

  return { adapter, expand, enrich, hold, grow }
}

const movieType = (adapter: SearchAdapter): MediaType => ({
  key: 'movie',
  label: 'Movies',
  sortOrder: 10,
  defaultDurationMinutes: DEFAULT_MINUTES,
  sourceName: 'Fake',
  sourceCopyMaxDays: 180,
  adapter,
})

async function freshModules() {
  vi.resetModules()
  const [local, db, user, repository] = await Promise.all([
    import('./api.local.js'),
    import('./db/localDb.js'),
    import('./db/localUser.js'),
    import('../../../server/src/catalog/repository.js'),
  ])

  return { local, db, user, repository }
}

describe('the desktop builds a list at once and fills its lengths afterwards (15.6)', () => {
  beforeEach(() => {
    sqlite = new BetterSqlite3(':memory:')
  })

  afterEach(() => {
    sqlite.close()
    registryHolder.current = []
  })

  async function start(source: ReturnType<typeof filmSource>) {
    registryHolder.current = [movieType(source.adapter)]
    const modules = await freshModules()
    const api = modules.local.createLocalApi()
    const filler = await modules.local.getLocalRuntimeFiller()

    return { ...modules, api, filler }
  }

  const summary = (items: { title: string; group: string | null; orderIndex: number; timeToConsumeMinutes: number; timeToConsumeIsEstimated: boolean; runtimePending?: boolean }[]) =>
    items.map((item) => [item.title, item.group, item.orderIndex, item.timeToConsumeMinutes, item.timeToConsumeIsEstimated, item.runtimePending])

  it('lists the source without lengths, makes the list at once with the estimate, and says how many are waiting', async () => {
    const source = filmSource()
    const release = source.hold()
    const { api, filler } = await start(source)

    const list = await api.createFromSource({ mediaType: 'movie', externalRef: 'first', title: 'First' })

    expect(source.expand).toHaveBeenCalledExactlyOnceWith('first', { runtimes: 'skip' })
    expect(list.stats).toMatchObject({ totalItems: 3, runtimesPending: 3 })
    expect((await api.list(list.id)).items.map((item) => [item.timeToConsumeMinutes, item.timeToConsumeIsEstimated])).toEqual([
      [DEFAULT_MINUTES, true],
      [DEFAULT_MINUTES, true],
      [DEFAULT_MINUTES, true],
    ])

    release()
    await filler.fill(list.id)

    const after = await api.list(list.id)
    expect(after.items.map((item) => [item.timeToConsumeMinutes, item.timeToConsumeIsEstimated])).toEqual([
      [101, false],
      [103, false],
      [102, false],
    ])
    expect(after.stats.runtimesPending).toBe(0)
  })

  it('starts the lookup after the reply and does not wait for it', async () => {
    const source = filmSource()
    const release = source.hold()
    const { api, filler } = await start(source)

    const list = await api.createFromSource({ mediaType: 'movie', externalRef: 'first', title: 'First' })

    await vi.waitFor(() => expect(source.enrich).toHaveBeenCalled())
    release()
    await filler.fill(list.id)
  })

  it('gives a second list the lengths the first already looked up, in the reply itself', async () => {
    const source = filmSource()
    const { api, filler } = await start(source)
    const first = await api.createFromSource({ mediaType: 'movie', externalRef: 'first', title: 'First' })
    await filler.fill(first.id)
    const release = source.hold()

    const second = await api.createFromSource({ mediaType: 'movie', externalRef: 'second', title: 'Second' })

    // Films 2 and 3 are known, film 4 is the estimate: said by the reply itself, before any lookup ran.
    expect(second.stats).toMatchObject({ runtimesPending: 1, timeRemainingMinutes: 102 + 103 + DEFAULT_MINUTES })
    release()
    await filler.fill(second.id)
  })

  it('keeps a lookup that failed pending, and the build still succeeds', async () => {
    const source = filmSource({ answer: (ref) => (ref === 'film:2' ? { status: 'failed', error: new Error('down') } : { status: 'found', minutes: 90 }) })
    const { api, filler } = await start(source)

    const list = await api.createFromSource({ mediaType: 'movie', externalRef: 'first', title: 'First' })
    await filler.fill(list.id)

    expect((await api.list(list.id)).stats.runtimesPending).toBe(1)
  })

  it('counts an item the source estimated better than the category default at that, still estimated', async () => {
    const expand = vi.fn<(ref: string) => Promise<{ items: MediaTypeCandidate[] }>>(async () => ({
      items: [{ title: 'A' }, { title: 'A DLC', estimatedMinutes: 20 }, { title: 'B', timeToConsumeMinutes: 30, estimatedMinutes: 20 }],
    }))
    registryHolder.current = [{ key: 'plain', label: 'Plain', sortOrder: 1, defaultDurationMinutes: 45, adapter: { isAvailable: () => true, search: async () => [], expand } }]
    const { local } = await freshModules()
    const api = local.createLocalApi()

    const list = await api.createFromSource({ mediaType: 'plain', externalRef: 'anything', title: 'Plain list' })
    await api.importItems(list.id, [{ title: 'Later DLC', estimatedMinutes: 20 }])

    expect((await api.list(list.id)).items.map((item) => [item.title, item.timeToConsumeMinutes, item.timeToConsumeIsEstimated])).toEqual([
      ['A', 45, true],
      ['A DLC', 20, true],
      ['B', 30, false],
      ['Later DLC', 20, true],
    ])
  })

  it('leaves a source with nothing to look up as it was', async () => {
    const expand = vi.fn<(ref: string) => Promise<{ items: MediaTypeCandidate[] }>>(async () => ({
      items: [{ title: 'A' }, { title: 'B', timeToConsumeMinutes: 30 }],
    }))
    registryHolder.current = [{ key: 'plain', label: 'Plain', sortOrder: 1, defaultDurationMinutes: 45, adapter: { isAvailable: () => true, search: async () => [], expand } }]
    const { local } = await freshModules()
    const api = local.createLocalApi()

    const list = await api.createFromSource({ mediaType: 'plain', externalRef: 'anything', title: 'Plain list' })

    expect(expand).toHaveBeenCalledExactlyOnceWith('anything')
    expect(list.stats).toMatchObject({ totalItems: 2, runtimesPending: 0 })
  })

  describe('the per-result count and the Preview (15.8)', () => {
    it('counts a source by its listing alone, and previews its items without lengths', async () => {
      const source = filmSource()
      const { api } = await start(source)

      const counted = await api.expansion('movie', 'first')
      const previewed = await api.preview('movie', 'first')

      expect(counted).toEqual({ itemCount: 3 })
      expect(previewed.items.map((item) => [item.title, item.timeToConsumeMinutes])).toEqual([
        ['Film 1', undefined],
        ['Film 2', undefined],
        ['Film 3', undefined],
      ])
      expect(source.expand).toHaveBeenCalledExactlyOnceWith('first', { runtimes: 'skip' })
      expect(source.enrich).not.toHaveBeenCalled()
    })

    it('shares one listing between the count, the Preview and Add list', async () => {
      const source = filmSource()
      const { api, filler } = await start(source)

      await api.expansion('movie', 'first')
      await api.preview('movie', 'first')
      const added = await api.createFromSource({ mediaType: 'movie', externalRef: 'first', title: 'First' })

      expect(added.stats.totalItems).toBe(3)
      expect(source.expand).toHaveBeenCalledTimes(1)
      await filler.fill(added.id)
    })
  })

  describe('a count that costs less than a listing (YouTube audit)', () => {
    function countedSource(total: number) {
      const count = vi.fn(async () => total)
      const expand = vi.fn(async () => ({ items: [{ title: 'A' }, { title: 'B' }] }))
      registryHolder.current = [
        { key: 'plain', label: 'Plain', sortOrder: 1, defaultDurationMinutes: 45, adapter: { isAvailable: () => true, search: async () => [], expand, count } },
      ]

      return { count, expand }
    }

    it('counts by the adapter’s own count without listing, and lists for the Preview', async () => {
      const { count, expand } = countedSource(6184)
      const { local } = await freshModules()
      const api = local.createLocalApi()

      expect(await api.expansion('plain', 'channel:UC1')).toEqual({ itemCount: 6184 })
      expect(count).toHaveBeenCalledExactlyOnceWith('channel:UC1')
      expect(expand).not.toHaveBeenCalled()

      expect((await api.preview('plain', 'channel:UC1')).itemCount).toBe(2)
      expect(expand).toHaveBeenCalledTimes(1)
    })

    it('refuses a counted source above the ceiling with the API’s own error', async () => {
      countedSource(10_001)
      const { local } = await freshModules()
      const api = local.createLocalApi()

      await expect(api.expansion('plain', 'channel:UC1')).rejects.toMatchObject({ code: 'list.sourceTooLarge', status: 422 })
    })
  })

  describe('a page of results at a time (Comic Vine "Show more")', () => {
    function pagingSource() {
      const searchPage = vi.fn(async (_query: string, options?: { page?: number }) =>
        options?.page === 2
          ? { sources: [{ externalRef: 'volume:21', title: 'Batman (1961)' }], total: 21 }
          : { sources: [{ externalRef: 'volume:1', title: 'Batman (1940)', itemCount: 716 }], hasMore: true as const, total: 21, totalIsLowerBound: true as const },
      )
      registryHolder.current = [
        {
          key: 'plain',
          label: 'Plain',
          sortOrder: 1,
          defaultDurationMinutes: 45,
          adapter: { isAvailable: () => true, search: async () => [], expand: async () => ({ items: [] }), searchPage },
        },
      ]

      return searchPage
    }

    it('answers with whether there is more and how many, as the server does', async () => {
      pagingSource()
      const { local } = await freshModules()
      const api = local.createLocalApi()

      // (The community library is not reachable from a test, so `libraryUnreachable` may be there too.)
      expect(await api.searchSources('plain', 'batman')).toMatchObject({
        sources: [{ externalRef: 'volume:1', title: 'Batman (1940)', itemCount: 716 }],
        hasMore: true,
        total: 21,
        totalIsLowerBound: true,
      })
    })

    it('asks the adapter for the page named', async () => {
      const searchPage = pagingSource()
      const { local } = await freshModules()
      const api = local.createLocalApi()

      expect(await api.searchSources('plain', 'batman', { page: 2 })).toEqual({
        sources: [{ externalRef: 'volume:21', title: 'Batman (1961)' }],
        total: 21,
      })
      expect(searchPage).toHaveBeenCalledWith('batman', { page: 2 })
    })
  })

  describe('the ceiling on a list: ten thousand items (15.9)', () => {
    it('fails the count and the Preview of a source above it, and refuses to build it, with the API’s own error', async () => {
      const { api } = await start(filmSource())

      await expect(api.expansion('movie', 'huge')).rejects.toMatchObject({ code: 'list.sourceTooLarge', status: 422 })
      await expect(api.preview('movie', 'huge')).rejects.toMatchObject({ code: 'list.sourceTooLarge' })
      await expect(api.createFromSource({ mediaType: 'movie', externalRef: 'huge', title: 'Everything TMDB has' })).rejects.toMatchObject({
        code: 'list.sourceTooLarge',
        message: expect.stringContaining('Everything TMDB has'),
      })
      expect(await api.lists()).toEqual([])
    })
  })

  describe('Check for updates and Update List without the cost (15.10)', () => {
    async function builtList(source: ReturnType<typeof filmSource>, ref = 'first', title = 'First') {
      const started = await start(source)
      const list = await started.api.createFromSource({ mediaType: 'movie', externalRef: ref, title })
      await started.filler.fill(list.id)
      source.expand.mockClear()
      source.enrich.mockClear()

      return { ...started, list }
    }

    it('lists the source without lengths, finds what is new, and looks nothing up to do it', async () => {
      const source = filmSource()
      const { api, list } = await builtList(source)
      source.grow('first', [1, 2, 3, 4])

      const found = await api.checkForUpdates(list.id)

      expect(found).toMatchObject({ upstreamCount: 4, existingCount: 3 })
      expect(found.newItems.map((item) => [item.title, item.timeToConsumeMinutes])).toEqual([['Film 4', undefined]])
      expect(source.expand).toHaveBeenCalledExactlyOnceWith('first', { runtimes: 'skip' })
      expect(source.enrich).not.toHaveBeenCalled()
    })

    it('does not offer back a film the user deleted, until the check is told to ignore dismissals (BL-010)', async () => {
      const source = filmSource()
      const { api, list } = await builtList(source)
      const deleted = (await api.list(list.id)).items.find((item) => item.title === 'Film 2')!
      await api.deleteItem(list.id, deleted.id)
      source.grow('first', [1, 2, 3, 4])

      const found = await api.checkForUpdates(list.id)
      const everything = await api.checkForUpdates(list.id, true)

      expect(found.newItems.map((item) => item.title)).toEqual(['Film 4'])
      expect(found.dismissedCount).toBe(1)
      expect(everything.newItems.map((item) => item.title).sort()).toEqual(['Film 2', 'Film 4'])
    })

    it('keeps the dismissal when an import fails part-way: the next check still does not offer the deleted film back (BL-084)', async () => {
      const source = filmSource()
      const { api, list } = await builtList(source)
      const deleted = (await api.list(list.id)).items.find((item) => item.title === 'Film 2')!
      await api.deleteItem(list.id, deleted.id)

      // Since 53.5b the import is ONE call of the native command: the item insert, then the forgetting of the dismissal. The process dies
      // after the first of them, so the item was inserted when it died: the dismissal must still be there, because both are undone.
      batchSpy.options = { dieAfterStatements: 1 }
      await expect(api.importItems(list.id, [{ title: 'Film 2', externalRef: 'film:2' }], 'import')).rejects.toBeDefined()
      batchSpy.options = {}
      const found = await api.checkForUpdates(list.id)

      expect(found.dismissedCount).toBe(1)
      expect(found.newItems).toEqual([])
    })

    it('adds an arrival only if the list still lacks it at the moment of adding: not twice (H-062, 72.4k)', async () => {
      const source = filmSource()
      const { api, list } = await builtList(source)
      source.grow('first', [1, 2, 3, 4])
      const { newItems } = await api.checkForUpdates(list.id)

      const both = await Promise.all([api.importItems(list.id, newItems, 'import', true), api.importItems(list.id, newItems, 'import', true)])

      expect(both.map((created) => created.length).sort()).toEqual([0, newItems.length])
      expect((await api.list(list.id)).items.filter((item) => item.title === 'Film 4')).toHaveLength(1)
    })

    it('counts the dismissed films the same when the check is told to ignore them', async () => {
      const source = filmSource()
      const { api, list } = await builtList(source)
      const deleted = (await api.list(list.id)).items.find((item) => item.title === 'Film 2')!
      await api.deleteItem(list.id, deleted.id)

      const everything = await api.checkForUpdates(list.id, true)

      expect(everything.newItems.map((item) => item.title)).toEqual(['Film 2'])
      expect(everything.dismissedCount).toBe(1)
    })

    it('adds a new film with the length another list already looked up, and nothing is left to look up', async () => {
      const source = filmSource()
      const { api, filler, list } = await builtList(source)
      const other = await api.createFromSource({ mediaType: 'movie', externalRef: 'second', title: 'Second' })
      await filler.fill(other.id)
      source.enrich.mockClear()
      source.grow('first', [1, 2, 3, 4])

      const created = await api.importItems(list.id, (await api.checkForUpdates(list.id)).newItems, 'import', true)

      expect(created.map((item) => [item.title, item.timeToConsumeMinutes, item.timeToConsumeIsEstimated])).toEqual([['Film 4', 104, false]])
      expect(source.enrich).not.toHaveBeenCalled()
    })

    it('adds a film nobody has looked up with the estimate, and the runner fills it in afterwards', async () => {
      const source = filmSource()
      const { api, filler, list } = await builtList(source)
      source.grow('first', [1, 2, 3, 5])
      const release = source.hold()

      const created = await api.importItems(list.id, (await api.checkForUpdates(list.id)).newItems, 'import', true)

      expect(created.map((item) => [item.timeToConsumeMinutes, item.timeToConsumeIsEstimated])).toEqual([[DEFAULT_MINUTES, true]])
      await vi.waitFor(() => expect(source.enrich).toHaveBeenCalledExactlyOnceWith(['film:5']))
      release()
      await filler.fill(list.id)

      expect((await api.list(list.id)).items.find((item) => item.title === 'Film 5')).toMatchObject({ timeToConsumeMinutes: 105, timeToConsumeIsEstimated: false })
    })

    it('refuses a source that has grown past the ceiling, naming the list and the count', async () => {
      const source = filmSource()
      const { api, list } = await builtList(source)
      source.grow('first', Array.from({ length: 10_001 }, (_, index) => index + 1))

      await expect(api.checkForUpdates(list.id)).rejects.toMatchObject({
        code: 'list.sourceTooLarge',
        message: expect.stringContaining('First'),
      })
    })
  })

  describe('Reset without the cost (15.11)', () => {
    /** A fetched list whose stored copy was taken before any length was looked up: all three are estimates. */
    async function staleCopy(source: ReturnType<typeof filmSource>) {
      const started = await start(source)
      const database = await started.db.createLocalDb()
      const owner = (await started.user.getLocalCurrentUser(database)).id
      const { repository } = started
      const list = await repository.createList(database, owner, { title: 'First', mediaType: 'movie', source: 'api', externalRef: 'first', arrivedTitle: 'First', arrivedDescription: null, arrivedStatus: null, snapshotFetchedAt: new Date() })
      const rows = [1, 2, 3].map((n) => ({ title: `Film ${n}`, externalRef: `film:${n}`, orderIndex: n - 1, timeToConsumeMinutes: DEFAULT_MINUTES, timeToConsumeIsEstimated: true }))
      for (const row of rows) await repository.createListItem(database, owner, list.id, { title: row.title, externalRef: row.externalRef, timeToConsumeMinutes: DEFAULT_MINUTES, timeToConsumeIsEstimated: true })
      await repository.createListSnapshot(database, list.id, rows)

      return { ...started, database, owner, list }
    }

    const lengths = async (api: Awaited<ReturnType<typeof start>>['api'], listId: string) =>
      (await api.list(listId)).items.filter((item) => ['Film 1', 'Film 2', 'Film 3'].includes(item.title)).map((item) => [item.title, item.timeToConsumeMinutes, item.timeToConsumeIsEstimated])

    it('gives a film another list has looked up its length at once, and the runner fills the rest after', async () => {
      const source = filmSource()
      const { api, filler, list, database } = await staleCopy(source)
      const { recordRuntimes } = await import('../../../server/src/catalog/runtimes.js')
      await recordRuntimes(database, [{ ref: 'film:2', minutes: 102 }, { ref: 'film:3', minutes: 103 }], { now: new Date(), ttlDays: 150 })
      const release = source.hold()

      await api.resetList(list.id)

      // Started by the Reset itself, before anything has opened the list; waiting at the source.
      await vi.waitFor(() => expect(source.enrich).toHaveBeenCalledExactlyOnceWith(['film:1']))
      expect(await lengths(api, list.id)).toEqual([['Film 1', DEFAULT_MINUTES, true], ['Film 2', 102, false], ['Film 3', 103, false]])
      release()
      await filler.fill(list.id)
      expect((await lengths(api, list.id))[0]).toEqual(['Film 1', 101, false])
    })

    it('refuses to reset a list with no stored copy to a source that has grown past the ceiling, naming the list', async () => {
      const source = filmSource()
      const { api, list, database, owner, repository } = await staleCopy(source)
      const { dropSourceCopy } = await import('../../../server/src/catalog/sourceCopy.js')
      await dropSourceCopy(database, (await repository.findList(database, owner, list.id))!)
      source.grow('first', Array.from({ length: 10_001 }, (_, index) => index + 1))

      await expect(api.resetList(list.id)).rejects.toMatchObject({ code: 'list.sourceTooLarge', status: 422, message: expect.stringContaining('First') })
      await expect(api.resetPreview(list.id)).rejects.toMatchObject({ code: 'list.sourceTooLarge' })
    })
  })

  describe('Resets that overlap (BL-103)', () => {
    const yaml = `title: Mine\ncategory: movie\nitems:\n${Array.from({ length: 60 }, (_, n) => `  - { title: "Item ${n}", group: "Volume ${n % 3}" }`).join('\n')}\n`

    afterEach(() => {
      yieldBetweenStatements = false
    })

    it('two Resets at once leave the file’s 60 items once, not twice', async () => {
      const { api } = await start(filmSource())
      const list = await api.createFromFile({ yaml })
      yieldBetweenStatements = true

      await Promise.all([api.resetList(list.id), api.resetList(list.id)])

      yieldBetweenStatements = false
      expect((await api.list(list.id)).items).toHaveLength(60)
    })

    it('a Reset’s cost asked during a Reset is the finished list’s: nothing to remove or restore', async () => {
      const { api } = await start(filmSource())
      const list = await api.createFromFile({ yaml })
      yieldBetweenStatements = true

      const [, preview] = await Promise.all([api.resetList(list.id), api.resetPreview(list.id)])

      expect(preview).toMatchObject({ removed: 0, restored: 0 })
    })
  })

  describe('a list opened while a Reset or Undo runs (28.4)', () => {
    const yaml = `title: Mine\ncategory: movie\nitems:\n${Array.from({ length: 60 }, (_, n) => `  - { title: "Item ${n}", group: "Volume ${n % 3}" }`).join('\n')}\n`

    afterEach(() => {
      yieldBetweenStatements = false
      failOnce = null
    })

    it('waits for the Reset and reads the finished list, never the half-built one', async () => {
      const { api } = await start(filmSource())
      const list = await api.createFromFile({ yaml })
      const first = (await api.list(list.id)).items[0]!
      await api.deleteItem(list.id, first.id)
      yieldBetweenStatements = true

      const reset = api.resetList(list.id)
      const read = api.list(list.id)
      await reset
      const seen = await read

      yieldBetweenStatements = false
      expect(seen.items).toHaveLength(60)
      expect(seen.items.map((entry) => entry.id)).toEqual((await api.list(list.id)).items.map((entry) => entry.id))
    })

    // Since 53.5a a Reset and its Undo are one call of the native `sql_batch` each: all of it or none of it (the old test here made the
    // plugin's insert fail once and watched the Undo be tried again; that path does not exist any more).
    describe('all or nothing (53.5a)', () => {
      afterEach(() => {
        batchSpy.options = {}
      })

      const open = async () => {
        const { api } = await start(filmSource())
        const list = await api.createFromFile({ yaml })
        await api.addItem(list.id, { title: 'By hand', timeToConsumeMinutes: 5 })
        batchSpy.calls = 0
        batchSpy.pluginWrites = 0

        return { api, list }
      }

      it('a Reset is ONE call of the native command and writes nothing through the plugin\u2019s one-statement commands', async () => {
        const { api, list } = await open()

        await api.resetList(list.id)

        expect(batchSpy.calls).toBe(1)
        expect(batchSpy.pluginWrites).toBe(0)
        expect((await api.list(list.id)).items).toHaveLength(60)
      })

      it('importing a file is ONE call of the native command, and one that dies in the middle leaves no list at all', async () => {
        const { api } = await start(filmSource())
        await api.lists() // the first call makes the default local user: not part of the import
        batchSpy.calls = 0
        batchSpy.pluginWrites = 0

        const made = await api.createFromFile({ yaml })

        expect(batchSpy.calls).toBe(1)
        expect(batchSpy.pluginWrites).toBe(0)
        expect((await api.list(made.id)).items).toHaveLength(60)
        await api.deleteList(made.id)

        // The call is three statements (the list, its three groups, its items; no year, so no group to move): the process dies after 1 and after 2.
        for (const dieAfterStatements of [1, 2]) {
          batchSpy.options = { dieAfterStatements }
          await expect(api.createFromFile({ yaml }), `died after ${dieAfterStatements} statements`).rejects.toBeDefined()
          batchSpy.options = {}

          expect(await api.lists(), `died after ${dieAfterStatements} statements`).toEqual([])
        }
      })

      it('sorting, undoing a sort and reordering are each ONE call, and one that dies in the middle leaves the order as it was (53.5c)', async () => {
        // 1,200 items: more than two batches of 500 positions, so each move is several statements.
        const big = `title: Big\ncategory: movie\nitems:\n${Array.from({ length: 1200 }, (_, n) => `  - { title: "Item ${n}", year: ${1950 + ((n * 37) % 70)}, group: "G${n % 6}" }`).join('\n')}\n`
        const { api } = await start(filmSource())
        const list = await api.createFromFile({ yaml: big })
        const order = async () => (await api.list(list.id)).items.map((entry) => [entry.id, entry.orderIndex])
        const before = await order()
        batchSpy.calls = 0
        batchSpy.pluginWrites = 0

        const sorted = await api.sortList(list.id)

        expect(batchSpy.calls).toBe(1)
        expect(batchSpy.pluginWrites).toBe(0)
        const afterSort = await order()
        expect(afterSort).not.toEqual(before)

        batchSpy.options = { dieAfterStatements: 2 }
        await expect(api.restoreOrder(list.id, sorted.restore)).rejects.toBeDefined()
        batchSpy.options = {}
        expect(await order()).toEqual(afterSort)

        batchSpy.calls = 0
        await api.restoreOrder(list.id, sorted.restore)
        expect(batchSpy.calls).toBe(1)
        expect(await order()).toEqual(before)

        // A whole reorder by ids: one call, and the same under a kill.
        const reversed = before.map(([id]) => id as string).reverse()
        batchSpy.options = { dieAfterStatements: 1 }
        await expect(api.reorderItems(list.id, reversed)).rejects.toBeDefined()
        batchSpy.options = {}
        expect(await order()).toEqual(before)
        batchSpy.calls = 0
        await api.reorderItems(list.id, reversed)
        expect(batchSpy.calls).toBe(1)
        expect(await order()).not.toEqual(before)
      })

      it('renaming, deleting and restoring a group, marking done and its Undo, and restoring a deleted list are each ONE call, and one that dies in the middle changes nothing (53.5d)', async () => {
        const big = `title: Big\ncategory: movie\nitems:\n${Array.from({ length: 1200 }, (_, n) => `  - { title: "Item ${n}", year: ${1950 + ((n * 37) % 70)}, group: "G${n % 6}" }`).join('\n')}\n`
        const { api } = await start(filmSource())
        const list = await api.createFromFile({ yaml: big })
        const everything = async () => {
          const detail = await api.list(list.id).catch(() => undefined)
          if (!detail) return 'no such list'

          return JSON.stringify([detail.items.map((entry) => [entry.id, entry.group, entry.orderIndex, entry.consumedAt]), detail.groups.map((group) => [group.id, group.name, group.orderIndex])])
        }
        const before = await everything()
        const one = async (what: string, run: () => Promise<unknown>) => {
          batchSpy.calls = 0
          batchSpy.pluginWrites = 0
          await run()
          expect(batchSpy.calls, `${what}: one call of the native command`).toBe(1)
          expect(batchSpy.pluginWrites, `${what}: no write through the plugin`).toBe(0)
        }
        const killed = async (what: string, run: () => Promise<unknown>, expected: string) => {
          batchSpy.options = { dieAfterStatements: 1 }
          await expect(run(), what).rejects.toBeDefined()
          batchSpy.options = {}
          expect(await everything(), `${what}: nothing changed`).toBe(expected)
        }
        const groups = (await api.list(list.id)).groups
        const target = groups[2]!

        await killed('a rename', () => api.renameGroup(list.id, target.id, 'Renamed'), before)
        await one('a rename', () => api.renameGroup(list.id, target.id, 'Renamed'))
        await api.renameGroup(list.id, target.id, target.name)
        expect(await everything()).toBe(before)

        await killed('a group deletion', () => api.deleteGroup(list.id, target.id, { withItems: true }), before)
        let restore!: Awaited<ReturnType<typeof api.deleteGroup>>
        await one('a group deletion', async () => {
          restore = await api.deleteGroup(list.id, target.id, { withItems: true })
        })
        expect((await api.list(list.id)).items).toHaveLength(1000)
        await killed('the Undo of a group deletion', () => api.restoreGroup(list.id, restore), await everything())
        await one('the Undo of a group deletion', () => api.restoreGroup(list.id, restore))
        expect(await everything()).toBe(before)

        const ids = (await api.list(list.id)).items.map((entry) => entry.id)
        let marked!: Awaited<ReturnType<typeof api.setConsumedMany>>
        await killed('marking done', () => api.setConsumedMany(list.id, ids, true), before)
        await one('marking done', async () => {
          marked = await api.setConsumedMany(list.id, ids, true)
        })
        const done = await everything()
        await killed('the Undo of marking done', () => api.restoreConsumed(list.id, marked.restore), done)
        await one('the Undo of marking done', () => api.restoreConsumed(list.id, marked.restore))
        expect(await everything()).toBe(before)

        const gone = await api.deleteList(list.id)
        await killed('the Undo of deleting a list', () => api.restoreList(gone), 'no such list')
        await one('the Undo of deleting a list', () => api.restoreList(gone))
        expect(await everything()).toBe(before)
      })

      it('a Reset whose process dies in the middle of the call leaves the list exactly as it was', async () => {
        const { api, list } = await open()
        const before = await api.list(list.id)

        // The Reset of this list is six statements: three deletes, the groups, the items, the list's own fields.
        for (const dieAfterStatements of [1, 3, 5]) {
          batchSpy.options = { dieAfterStatements }
          await expect(api.resetList(list.id)).rejects.toBeDefined()
          batchSpy.options = {}

          expect(await api.list(list.id), `died after ${dieAfterStatements} statements`).toEqual(before)
        }
      })

      it('an Undo is one call too, and one that dies in the middle leaves the list as the Reset made it', async () => {
        const { api, list } = await open()
        const messy = await api.list(list.id)
        const reset = await api.resetList(list.id)
        const afterReset = await api.list(list.id)
        batchSpy.calls = 0

        batchSpy.options = { dieAfterStatements: 4 }
        await expect(api.restoreItems(list.id, reset.restore)).rejects.toBeDefined()
        batchSpy.options = {}
        expect(await api.list(list.id)).toEqual(afterReset)

        await api.restoreItems(list.id, reset.restore)

        expect(batchSpy.calls).toBe(2)
        expect((await api.list(list.id)).items.map((entry) => [entry.id, entry.title, entry.orderIndex])).toEqual(
          messy.items.map((entry) => [entry.id, entry.title, entry.orderIndex]),
        )
      })
    })
  })

  describe('marking many items done or not done (H-026, 46.1)', () => {
    const yaml = 'title: Show\ncategory: movie\nitems:\n  - { title: One }\n  - { title: Two }\n  - { title: Three }\n'

    it('changes only the items that differ, hands back what each was, and Undo puts it back', async () => {
      const { api } = await start(filmSource())
      const list = await api.createFromFile({ yaml })
      const [one, two, three] = (await api.list(list.id)).items
      await api.setConsumed(list.id, one!.id, true)
      const doneAt = (await api.list(list.id)).items.find((entry) => entry.id === one!.id)!.consumedAt

      const { restore } = await api.setConsumedMany(list.id, [one!.id, two!.id, three!.id], true)

      expect(restore.items.map((entry) => entry.id).sort()).toEqual([two!.id, three!.id].sort())
      const after = (await api.list(list.id)).items
      expect(after.every((entry) => entry.consumedAt !== null)).toBe(true)
      expect(after.find((entry) => entry.id === one!.id)!.consumedAt).toBe(doneAt)

      await api.restoreConsumed(list.id, restore)

      const undone = (await api.list(list.id)).items
      expect(undone.find((entry) => entry.id === one!.id)!.consumedAt).toBe(doneAt)
      expect(undone.find((entry) => entry.id === two!.id)!.consumedAt).toBeNull()
      expect(undone.find((entry) => entry.id === three!.id)!.consumedAt).toBeNull()
    })

    it('marks items not done and Undo gives each its own done date back', async () => {
      const { api, db, user, repository } = await start(filmSource())
      const list = await api.createFromFile({ yaml })
      const database = await db.createLocalDb()
      const owner = (await user.getLocalCurrentUser(database)).id
      const [one, two, three] = (await api.list(list.id)).items
      await repository.setListItemConsumed(database, owner, list.id, one!.id, true, new Date('2025-03-04T05:06:07.089Z'))
      await repository.setListItemConsumed(database, owner, list.id, two!.id, true, new Date('2026-01-02T03:04:05.006Z'))

      const { restore } = await api.setConsumedMany(list.id, [one!.id, two!.id, three!.id], false)

      expect((await api.list(list.id)).items.every((entry) => entry.consumedAt === null)).toBe(true)
      expect(restore.items).toHaveLength(2)

      await api.restoreConsumed(list.id, restore)

      const items = (await api.list(list.id)).items
      expect(items.find((entry) => entry.id === one!.id)!.consumedAt).toBe('2025-03-04T05:06:07.089Z')
      expect(items.find((entry) => entry.id === two!.id)!.consumedAt).toBe('2026-01-02T03:04:05.006Z')
      expect(items.find((entry) => entry.id === three!.id)!.consumedAt).toBeNull()
    })

    it('says not found for a list that is not there, for both calls', async () => {
      const { api } = await start(filmSource())

      await expect(api.setConsumedMany('nope', [], true)).rejects.toMatchObject({ status: 404 })
      await expect(api.restoreConsumed('nope', { items: [] })).rejects.toMatchObject({ status: 404 })
    })
  })

  describe('what the Reset question reads (BL-104)', () => {
    it('carries only what it counts with: under half of what opening the list carries (the stored file it re-reads is the rest)', async () => {
      const { api } = await start(filmSource())
      const yaml = `title: Long\ncategory: movie\nitems:\n${Array.from({ length: 2_000 }, (_, n) => `  - { title: "Item ${n}: a title of ordinary length", year: ${1960 + (n % 60)}, minutes: ${20 + (n % 90)}, group: "Volume ${n % 20}" }`).join('\n')}\n`
      const list = await api.createFromFile({ yaml })

      bytesSelected = 0
      await api.list(list.id)
      const opening = bytesSelected
      bytesSelected = 0
      const preview = await api.resetPreview(list.id)
      const asking = bytesSelected

      expect(preview).toMatchObject({ removed: 0, restored: 0 })
      expect(asking).toBeLessThan(opening / 2)
    })

    it('still counts what a Reset would remove, restore and clear', async () => {
      const { api } = await start(filmSource())
      const list = await api.createFromFile({ yaml: 'title: Mine\ncategory: movie\nitems:\n  - { title: One }\n  - { title: Two }\n  - { title: Three }\n' })
      const detail = await api.list(list.id)
      await api.deleteItem(list.id, detail.items[0]!.id)
      await api.addItem(list.id, { title: 'By hand', timeToConsumeMinutes: 5 })
      await api.setConsumed(list.id, detail.items[1]!.id, true)
      await api.updateItem(list.id, detail.items[2]!.id, { userNote: 'mine' })

      expect(await api.resetPreview(list.id)).toMatchObject({ removed: 1, restored: 1, doneCleared: 1, notesCleared: 1 })
    })
  })

  describe('which lists can be reset (Checkpoint C)', () => {
    it('says a file list imported before its file was kept cannot be reset, and one with its file can', async () => {
      const { api, db, user, repository } = await start(filmSource())
      const database = await db.createLocalDb()
      const owner = (await user.getLocalCurrentUser(database)).id
      const legacy = await repository.createList(database, owner, { title: 'Star Wars', mediaType: 'movie', source: 'file' })
      const kept = await repository.createList(database, owner, { title: 'Kept', mediaType: 'movie', source: 'file', sourceYaml: 'title: Kept' })
      const fetched = await repository.createList(database, owner, { title: 'Fetched', mediaType: 'movie', source: 'api', externalRef: 'first' })

      expect((await api.list(legacy.id)).canReset).toBe(false)
      expect(Object.fromEntries((await api.lists()).map((entry) => [entry.title, entry.canReset]))).toEqual({ 'Star Wars': false, Kept: true, Fetched: true })
      expect((await api.list(kept.id)).canReset).toBe(true)
      expect((await api.list(fetched.id)).canReset).toBe(true)
    })
  })

  describe('the sample mark (H-018, 33.7)', () => {
    it('is on a list made with it, shows in what the desktop returns, and Keep It clears it through updateList', async () => {
      const { api, db, user, repository } = await start(filmSource())
      const database = await db.createLocalDb()
      const owner = (await user.getLocalCurrentUser(database)).id
      const sample = await repository.createList(database, owner, { title: 'A sample', mediaType: 'movie', isSample: true })
      const plain = await repository.createList(database, owner, { title: 'Mine', mediaType: 'movie' })

      expect((await api.list(sample.id)).isSample).toBe(true)
      expect((await api.list(plain.id)).isSample).toBe(false)
      expect(Object.fromEntries((await api.lists()).map((entry) => [entry.title, entry.isSample]))).toEqual({ 'A sample': true, Mine: false })

      const kept = await api.updateList(sample.id, { isSample: false })

      expect(kept.isSample).toBe(false)
      expect((await api.list(sample.id)).isSample).toBe(false)
    })

    it('comes back with the list when a delete is undone', async () => {
      const { api, db, user, repository } = await start(filmSource())
      const database = await db.createLocalDb()
      const owner = (await user.getLocalCurrentUser(database)).id
      const sample = await repository.createList(database, owner, { title: 'A sample', mediaType: 'movie', isSample: true })

      const restore = await api.deleteList(sample.id)
      await api.restoreList(restore)

      expect((await api.list(sample.id)).isSample).toBe(true)
    })
  })

  describe('opening and listing lists', () => {
    async function builtEarlier(source: ReturnType<typeof filmSource>) {
      const started = await start(source)
      const database = await started.db.createLocalDb()
      const owner = (await started.user.getLocalCurrentUser(database)).id
      const list = await started.repository.createList(database, owner, { title: 'Built earlier', mediaType: 'movie' })
      for (const n of [1, 2, 3]) {
        await started.repository.createListItem(database, owner, list.id, { title: `Film ${n}`, timeToConsumeMinutes: DEFAULT_MINUTES, timeToConsumeIsEstimated: true, externalRef: `film:${n}` })
      }

      return { ...started, list }
    }

    it('gives each imported item its link from the category’s adapter, as the server does (H-002)', async () => {
      const source = filmSource()
      source.adapter.itemUrl = (item, listExternalRef) => (item.externalRef ? `https://example.org/${listExternalRef}/${item.externalRef}` : undefined)
      const started = await start(source)
      const database = await started.db.createLocalDb()
      const owner = (await started.user.getLocalCurrentUser(database)).id
      const list = await started.repository.createList(database, owner, { title: 'Films', mediaType: 'movie', source: 'api', externalRef: 'first' })
      await started.repository.createListItem(database, owner, list.id, { title: 'Imported', timeToConsumeMinutes: 90, externalRef: 'film:1', source: 'import' })
      await started.repository.createListItem(database, owner, list.id, { title: 'By hand', timeToConsumeMinutes: 90, externalRef: 'film:2', source: 'manual' })
      await started.repository.createListItem(database, owner, list.id, { title: 'No ref', timeToConsumeMinutes: 90, source: 'import' })

      expect((await started.api.list(list.id)).items.map((item) => [item.title, item.link])).toEqual([
        ['Imported', { url: 'https://example.org/first/film:1', source: 'Fake' }],
        ['By hand', null],
        ['No ref', null],
      ])
    })

    it('looks up the page slugs a category’s links need in the background, and says the links are coming (H-002, IGDB)', async () => {
      const source = filmSource()
      const slugs = vi.fn(async (refs: string[]) => new Map(refs.map((ref): [string, string | null] => [ref, `slug-${ref.slice(5)}`])))
      source.adapter.slugPrefixes = ['film']
      source.adapter.slugs = slugs
      source.adapter.itemUrl = (item) => (item.slug ? `https://example.org/games/${item.slug}` : undefined)
      const started = await start(source)
      const database = await started.db.createLocalDb()
      const owner = (await started.user.getLocalCurrentUser(database)).id
      const list = await started.repository.createList(database, owner, { title: 'Games', mediaType: 'movie', source: 'api', externalRef: 'first' })
      for (const n of [1, 2]) {
        await started.repository.createListItem(database, owner, list.id, { title: `Game ${n}`, timeToConsumeMinutes: 90, externalRef: `film:${n}`, source: 'import' })
      }

      const first = await started.api.list(list.id)
      expect(first.items.map((item) => [item.link, item.linkPending])).toEqual([[null, true], [null, true]])

      await (await started.local.getLocalSlugFiller()).idle(list.id)

      const second = await started.api.list(list.id)
      expect(second.items.map((item) => [item.link?.url, item.linkPending])).toEqual([
        ['https://example.org/games/slug-1', undefined],
        ['https://example.org/games/slug-2', undefined],
      ])
      expect(slugs).toHaveBeenCalledTimes(1)
    })

    it('adds and edits an item’s year with its unknown digits, and refuses a pair that does not fit, as the server does (H-004, H-005)', async () => {
      const { api, list } = await builtEarlier(filmSource())
      const [first] = (await api.list(list.id)).items

      expect(await api.updateItem(list.id, first!.id, { year: 1990, yearUnk: 1 })).toMatchObject({ year: 1990, yearUnk: 1 })
      expect(await api.addItem(list.id, { title: 'Tape', timeToConsumeMinutes: 30, year: 1900, yearUnk: 2 })).toMatchObject({ year: 1900, yearUnk: 2 })

      await expect(api.updateItem(list.id, first!.id, { year: 1994, yearUnk: 1 })).rejects.toMatchObject({ status: 400, code: 'item.invalidYear' })
      await expect(api.addItem(list.id, { title: 'Bad', timeToConsumeMinutes: 30, year: 3500 })).rejects.toMatchObject({ status: 400, code: 'item.invalidYear' })
      expect((await api.list(list.id)).items.find((item) => item.id === first!.id)).toMatchObject({ year: 1990, yearUnk: 1 })
    })

    it('holds a typed year to 1000-2100 and a typed length to 1-99,999 minutes, as the server does (H-004, H-006)', async () => {
      const { api, list } = await builtEarlier(filmSource())
      const [first] = (await api.list(list.id)).items

      expect(await api.addItem(list.id, { title: 'Old', timeToConsumeMinutes: 99_999, year: 1000 })).toMatchObject({ year: 1000, timeToConsumeMinutes: 99_999 })
      await expect(api.addItem(list.id, { title: 'Early', timeToConsumeMinutes: 30, year: 999 })).rejects.toMatchObject({ status: 400, code: 'item.invalidYear' })
      await expect(api.updateItem(list.id, first!.id, { year: 2101 })).rejects.toMatchObject({ status: 400, code: 'item.invalidYear' })
      await expect(api.addItem(list.id, { title: 'Zero', timeToConsumeMinutes: 0 })).rejects.toMatchObject({ status: 400, code: 'item.invalidMinutes' })
      await expect(api.updateItem(list.id, first!.id, { timeToConsumeMinutes: 100_000 })).rejects.toMatchObject({ status: 400, code: 'item.invalidMinutes' })
    })

    it('keeps an item’s own note as the server does: edited, read with the list, refused over 2,048 characters, and back after a delete is undone (H-003)', async () => {
      const { api, list } = await builtEarlier(filmSource())
      const [first] = (await api.list(list.id)).items
      expect(first!.userNote ?? null).toBeNull()

      expect(await api.updateItem(list.id, first!.id, { userNote: '  Watch the director’s cut  ' })).toMatchObject({ userNote: 'Watch the director’s cut' })
      expect((await api.list(list.id)).items.find((item) => item.id === first!.id)).toMatchObject({ userNote: 'Watch the director’s cut' })
      await expect(api.updateItem(list.id, first!.id, { userNote: 'x'.repeat(2049) })).rejects.toMatchObject({ status: 400, code: 'item.noteTooLong' })

      const restore = await api.deleteItem(list.id, first!.id)
      await api.restoreItem(list.id, restore)
      expect((await api.list(list.id)).items.find((item) => item.id === first!.id)).toMatchObject({ userNote: 'Watch the director’s cut' })

      await api.updateItem(list.id, first!.id, { userNote: null })
      expect((await api.list(list.id)).items.find((item) => item.id === first!.id)!.userNote ?? null).toBeNull()
    })

    it('shows how many lengths each list is still waiting for', async () => {
      const { api, list } = await builtEarlier(filmSource())

      expect((await api.lists()).find((entry) => entry.id === list.id)?.stats.runtimesPending).toBe(3)
    })

    it('opening a list with lengths still to look up starts the lookup, and the answer shows what was waiting', async () => {
      const source = filmSource()
      const { api, list, filler } = await builtEarlier(source)
      const release = source.hold()

      const opened = await api.list(list.id)
      expect(opened.stats.runtimesPending).toBe(3)
      // Each row says whether its length is still coming, so the screen can show "-" and not the estimate (15.7).
      expect(opened.items.map((item) => item.runtimePending)).toEqual([true, true, true])

      await vi.waitFor(() => expect(source.enrich).toHaveBeenCalled())
      release()
      await filler.fill(list.id)
      expect((await api.list(list.id)).stats.runtimesPending).toBe(0)
      expect((await api.list(list.id)).items.map((item) => item.runtimePending)).toEqual([false, false, false])
    })

    it('does not start anything for a list with nothing waiting', async () => {
      const source = filmSource()
      const { api, list, filler, db, repository } = await builtEarlier(source)
      const database = await db.createLocalDb()
      const items = (await repository.findListItems(database, list.userId, list.id))!
      for (const item of items) await repository.updateListItem(database, list.userId, list.id, item.id, { timeToConsumeMinutes: 60, timeToConsumeIsEstimated: false })

      await api.list(list.id)
      await filler.fill(list.id)

      expect(source.enrich).not.toHaveBeenCalled()
    })

    it('follows the registry when a key is saved in Settings: nothing is asked while the source cannot answer, and the lookup starts once it can', async () => {
      const source = filmSource({ available: false })
      const { api, list, filler } = await builtEarlier(source)

      expect((await api.list(list.id)).stats.runtimesPending).toBe(0)
      await filler.fill(list.id)
      expect(source.enrich).not.toHaveBeenCalled()

      // The key is saved: Settings rebuilds the registry, with an adapter that can now answer.
      const keyed = filmSource()
      registryHolder.current = [movieType(keyed.adapter)]

      expect((await api.list(list.id)).stats.runtimesPending).toBe(3)
      await filler.fill(list.id)
      expect(keyed.enrich.mock.calls.flat().flat().sort()).toEqual(['film:1', 'film:2', 'film:3'])
    })
  })

  describe('at launch', () => {
    it('picks up the lists that were left unfinished when the app was last open', async () => {
      const source = filmSource()
      registryHolder.current = [movieType(source.adapter)]
      const { local, db, user, repository } = await freshModules()
      const database = await db.createLocalDb()
      const owner = (await user.getLocalCurrentUser(database)).id
      const list = await repository.createList(database, owner, { title: 'Left unfinished', mediaType: 'movie' })
      await repository.createListItem(database, owner, list.id, { title: 'Film 1', timeToConsumeMinutes: DEFAULT_MINUTES, timeToConsumeIsEstimated: true, externalRef: 'film:1' })

      await local.startLocalRuntimeFill()

      const items = (await repository.findListItems(database, owner, list.id))!
      expect(items.map((item) => [item.timeToConsumeMinutes, item.timeToConsumeIsEstimated])).toEqual([[101, false]])
    })

    it('can be started more than once without a second run', async () => {
      const source = filmSource()
      registryHolder.current = [movieType(source.adapter)]
      const { local } = await freshModules()

      await Promise.all([local.startLocalRuntimeFill(), local.startLocalRuntimeFill()])

      expect(await local.getLocalRuntimeFiller()).toBe(await local.getLocalRuntimeFiller())
    })
  })

  describe('the same source builds the same list on the desktop and on the server', () => {
    let server: TestApp

    afterEach(async () => {
      await server?.cleanup()
    })

    it('with the same items, groups, order and lengths, before and after the lengths are looked up', async () => {
      const desktopSource = filmSource()
      const serverSource = filmSource()
      const { api, filler } = await start(desktopSource)
      server = createTestApp({
        mediaTypes: createMediaTypeRegistry([movieType(serverSource.adapter)]),
        runtimeFill: { sleep: async () => undefined, limiterFor: () => undefined },
      })
      const hold = [desktopSource.hold(), serverSource.hold()]

      const onDesktop = await api.createFromSource({ mediaType: 'movie', externalRef: 'first', title: 'Same' })
      const onServer = (await server.app.inject({ method: 'POST', url: '/api/lists/from-source', payload: { mediaType: 'movie', externalRef: 'first', title: 'Same' } })).json()
      const read = async (listId: string) => (await server.app.inject({ method: 'GET', url: `/api/lists/${listId}` })).json()

      expect(summary((await api.list(onDesktop.id)).items)).toEqual(summary((await read(onServer.id)).items))
      expect(onDesktop.stats).toMatchObject({ totalItems: onServer.stats.totalItems, runtimesPending: onServer.stats.runtimesPending, timeRemainingMinutes: onServer.stats.timeRemainingMinutes })

      for (const release of hold) release()
      await filler.fill(onDesktop.id)
      await server.app.runtimeFiller.fill(onServer.id)

      expect(summary((await api.list(onDesktop.id)).items)).toEqual(summary((await read(onServer.id)).items))
      expect((await api.list(onDesktop.id)).groups.map((group) => [group.name, group.orderIndex])).toEqual((await read(onServer.id)).groups.map((group: { name: string; orderIndex: number }) => [group.name, group.orderIndex]))
    })
  })
})

/**
 * A hostile list file is refused whole on the desktop too, before anything is made (security review, Phase 19, SR-019): the
 * desktop runs the same parser as the server, with no request limit of its own.
 */
describe('the desktop refuses a hostile list file before anything is made', () => {
  beforeEach(() => {
    sqlite = new BetterSqlite3(':memory:')
  })

  afterEach(() => {
    sqlite.close()
    registryHolder.current = []
  })

  const file = (item: string) => `title: T\ncategory: movie\nitems:\n  - title: A\n${item}\n`

  it.each([
    ['minutes of .nan', file('    minutes: .nan'), /"minutes" must be a whole number/],
    ['minutes of .inf', file('    minutes: .inf'), /"minutes" must be a whole number/],
    ['negative minutes', file('    minutes: -5'), /"minutes" must be a whole number/],
    ['a year of 1e308', file('    year: 1e308'), /"year" must be a whole number/],
    ['200,000 items', `title: T\ncategory: movie\nitems:\n${'  - title: i\n'.repeat(200_000)}`, /200000 items/],
    ['a file over 16 MiB', `title: T\ncategory: movie\nitems:\n  - title: A\n#${'x'.repeat(16 * 1024 * 1024)}`, /over 16 MiB/],
    ['a right-to-left override', file('    group: "Safe\\u202Etxt.exe"'), /direction-changing/],
    ['a NUL in the notes', file('    notes: "a\\u0000b"'), /control character/],
  ])('answers 400 for %s and creates no list', async (_name, yaml, expected) => {
    registryHolder.current = [movieType(filmSource().adapter)]
    const { local } = await freshModules()
    const api = local.createLocalApi()

    await expect(api.createFromFile({ yaml })).rejects.toMatchObject({ status: 400, code: 'list.fileInvalid', message: expect.stringMatching(expected) })
    expect(await api.lists()).toEqual([])
  })

  it('builds a list of exactly 50,000 items, as the server does, and keeps them all in order (25.0a)', async () => {
    registryHolder.current = [movieType(filmSource().adapter)]
    const { local } = await freshModules()
    const api = local.createLocalApi()
    const rows = Array.from({ length: 50_000 }, (_, n) => `  - { title: "Issue ${n}", year: ${1960 + (n % 60)}, minutes: ${20 + (n % 90)}, group: "Volume ${Math.floor(n / 500)}" }`).join('\n')

    const made = await api.createFromFile({ yaml: `title: Huge\ncategory: movie\nitems:\n${rows}\n` })

    const list = await api.list(made.id)
    expect(list.items).toHaveLength(50_000)
    expect(list.items[0]!.title).toBe('Issue 0')
    expect(list.items[49_999]!.title).toBe('Issue 49999')
    expect(list.groups).toHaveLength(100)
    await expect(api.createFromFile({ yaml: `title: Huge\ncategory: movie\nitems:\n${rows}\n  - title: one too many\n` })).rejects.toMatchObject({
      status: 400,
      code: 'list.fileInvalid',
      message: expect.stringMatching(/50001 items/),
    })
  }, 180_000)

  it('still creates an ordinary list', async () => {
    registryHolder.current = [movieType(filmSource().adapter)]
    const { local } = await freshModules()
    const api = local.createLocalApi()

    expect((await api.createFromFile({ yaml: file('    minutes: 99999\n    year: 1605') })).title).toBe('T')
  })
})

/**
 * H-020, 36.2: the desktop's `library()` gives the same answer as the server's `GET /library` for the same index and the same lists
 * (`server/src/ingestion/routes.test.ts` holds the other half).
 */
describe('the whole library for the browser, on the desktop (H-020, 36.2)', () => {
  const MANIFEST_URL = 'https://raw.githubusercontent.com/gerharar/listulator/main/lists/index.json'
  const MANIFEST = [
    { path: 'lists/movie/a.yaml', title: 'A film list', category: 'movie', description: 'Every film.', status: 'complete', itemCount: 23, totalMinutes: 3_000, minutesEstimated: true },
    { path: 'lists/movie/b.yaml', title: 'Another', category: 'movie', itemCount: 3 },
    { path: 'lists/mma/ufc.yaml', title: 'All UFC Events', category: 'mma', itemCount: 757 },
  ]

  function mockManifest(body: unknown = MANIFEST, status = 200) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url !== MANIFEST_URL) throw new Error(`unexpected fetch: ${url}`)
        return new Response(JSON.stringify(body), { status })
      }),
    )
  }

  beforeEach(() => {
    sqlite = new BetterSqlite3(':memory:')
    registryHolder.current = [movieType(filmSource().adapter)]
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    sqlite.close()
  })

  it('lists every library list of a category the app knows, with the time the index gave', async () => {
    mockManifest()
    const { local } = await freshModules()

    expect(await local.createLocalApi().library()).toEqual({
      reachable: true,
      entries: [
        { externalRef: 'canonical:lists/movie/a.yaml', title: 'A film list', category: 'movie', status: 'complete', itemCount: 23, totalMinutes: 3_000, minutesEstimated: true, tracked: false },
        { externalRef: 'canonical:lists/movie/b.yaml', title: 'Another', category: 'movie', itemCount: 3, tracked: false },
      ],
    })
  })

  it('keeps a canonical list the person already tracks, flagged, identified by its ref', async () => {
    mockManifest()
    const { local, db, user, repository } = await freshModules()
    const database = await db.createLocalDb()
    const owner = (await user.getLocalCurrentUser(database)).id
    const mine = await repository.createList(database, owner, { title: 'Renamed by me', mediaType: 'movie', source: 'canonical', externalRef: 'canonical:lists/movie/a.yaml' })

    const { entries } = await local.createLocalApi().library()

    expect(entries.map((entry) => [entry.externalRef, entry.tracked, entry.trackedListId])).toEqual([
      ['canonical:lists/movie/a.yaml', true, mine.id],
      ['canonical:lists/movie/b.yaml', false, undefined],
    ])
  })

  it('says the library could not be reached, rather than that there is nothing', async () => {
    mockManifest('404: Not Found', 404)
    const { local } = await freshModules()

    expect(await local.createLocalApi().library()).toEqual({ entries: [], reachable: false })
  })
})

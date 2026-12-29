import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createList as createStoredList, findList, findListSnapshot } from '../catalog/repository.js'
import { users } from '../db/schema.js'
import { createTestApp, type TestApp } from '../testing/harness.js'
import { IngestionError } from './http.js'
import { createMediaTypeRegistry, DEFAULT_MEDIA_TYPES, type SearchAdapter } from './mediaTypes.js'

describe('GET /api/media-types', () => {
  let harness: TestApp

  beforeEach(() => {
    harness = createTestApp()
  })

  afterEach(async () => {
    await harness.cleanup()
  })

  it('exposes every category so the UI can show buckets for unused ones', async () => {
    const response = await harness.app.inject({ method: 'GET', url: '/api/media-types' })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toHaveLength(DEFAULT_MEDIA_TYPES.length)
    expect(response.json()[0]).toEqual({
      key: 'movie',
      label: 'Movies',
      sortOrder: 10,
      defaultDurationMinutes: 120,
      searchAvailable: false,
      previewable: false,
      sourceName: 'TMDB',
      keySource: 'tmdb',
      sourceCopyMaxDays: 180,
    })
  })

  it('declares each category\u2019s facet convention and only where the owner asked for one', async () => {
    const response = await harness.app.inject({ method: 'GET', url: '/api/media-types' })
    const byKey = new Map(
      response
        .json()
        .map((entry: { key: string; facets?: unknown }) => [entry.key, entry.facets]),
    )

    for (const key of ['movie', 'tv', 'documentary', 'wrestling', 'mma', 'comic', 'youtube']) {
      expect(byKey.get(key), key).toBeUndefined()
    }
    expect(byKey.get('game')).toEqual([{ key: 'platform', label: 'Platform' }])
    expect(byKey.get('book')).toEqual([{ key: 'language', label: 'Language', noValue: ['Unknown'] }])
    expect(byKey.get('music')).toEqual([
      {
        key: 'type',
        label: 'Type',
        keepOrder: true,
        prevails: 'Compilation',
        values: [
          'Album',
          { tag: 'Mini', label: 'Mini', aliases: ['EP', 'Single'] },
          { tag: 'Compilation', label: 'Compilation', short: 'Comp', aliases: ['Comp'] },
        ],
      },
      { key: 'extra', label: 'Recording', flag: true, values: ['Live'], restLabel: 'Studio' },
    ])
    expect(byKey.get('animation')).toEqual([{ key: 'type', label: 'Type', values: ['Movie', 'TV'] }])
    // Mega's mediums are the other categories, by the key a list file writes; the label is for people.
    expect(byKey.get('mega')).toEqual([
      {
        key: 'type',
        label: 'Medium',
        values: [
          { tag: 'movie', label: 'Movie' },
          { tag: 'tv', label: 'TV' },
          { tag: 'animation', label: 'Animation' },
          { tag: 'documentary', label: 'Documentary' },
          { tag: 'wrestling', label: 'Wrestling' },
          { tag: 'mma', label: 'MMA' },
          { tag: 'game', label: 'Game' },
          { tag: 'comic', label: 'Comic' },
          { tag: 'book', label: 'Book' },
          { tag: 'music', label: 'Music' },
          { tag: 'youtube', label: 'YouTube' },
        ],
      },
    ])
  })

  it('gives an entry without a convention no facets, whatever its key', async () => {
    const custom = createTestApp({
      mediaTypes: createMediaTypeRegistry([
        { key: 'podcast', label: 'Podcasts', sortOrder: 110, defaultDurationMinutes: 55 },
      ]),
    })
    const response = await custom.app.inject({ method: 'GET', url: '/api/media-types' })
    await custom.cleanup()

    expect(response.json()[0]).not.toHaveProperty('facets')
  })

  it('names the real source of every searchable category and omits it for the rest', async () => {
    const withoutSource = createTestApp({
      mediaTypes: createMediaTypeRegistry([
        ...DEFAULT_MEDIA_TYPES,
        { key: 'podcast', label: 'Podcasts', sortOrder: 110, defaultDurationMinutes: 55 },
      ]),
    })
    const response = await withoutSource.app.inject({ method: 'GET', url: '/api/media-types' })
    const entries: { key: string; sourceName?: string; searchScope?: string }[] = response.json()
    const byKey = new Map(entries.map((entry) => [entry.key, entry.sourceName]))
    const scope = new Map(entries.map((entry) => [entry.key, entry.searchScope]))
    await withoutSource.cleanup()

    // The registry wins over the design handoff's table: wrestling and MMA
    // have a real Wikipedia adapter, so they are not "by hand".
    expect(byKey.get('wrestling')).toBe('Wikipedia')
    expect(byKey.get('mma')).toBe('Wikipedia')
    expect(byKey.get('music')).toBe('MusicBrainz')
    expect(byKey.get('podcast')).toBeUndefined()
    // Mega searches curated lists only (F9): no upstream name, the client names the library.
    expect(byKey.get('mega')).toBeUndefined()
    expect(scope.get('mega')).toBe('library')
    expect(
      [...byKey.entries()].filter(([key]) => key !== 'podcast' && !byKey.get(key) && !scope.get(key)),
    ).toEqual([])
  })

  it('marks a category previewable exactly when its search source is available', async () => {
    const response = await harness.app.inject({ method: 'GET', url: '/api/media-types' })
    const entries: { searchAvailable: boolean; previewable: boolean }[] = response.json()

    expect(entries.every((entry) => entry.previewable === entry.searchAvailable)).toBe(true)
    expect(entries.some((entry) => entry.previewable)).toBe(true)
  })

  it('reports which categories can be searched and which cannot', async () => {
    const response = await harness.app.inject({ method: 'GET', url: '/api/media-types' })
    const byKey = new Map(
      response
        .json()
        .map((mediaType: { key: string; searchAvailable: boolean }) => [
          mediaType.key,
          mediaType.searchAvailable,
        ]),
    )

    // MusicBrainz needs no credentials, so music is searchable out of the box.
    expect(byKey.get('music')).toBe(true)
    // Movies and games depend on credentials, so these reflect the
    // environment rather than a fixed answer.
    expect(typeof byKey.get('movie')).toBe('boolean')
    expect(typeof byKey.get('game')).toBe('boolean')
    // Open Library and Wikipedia need no credentials either. Wrestling and MMA
    // were expected to stay manual-only — neither has a usable API — until
    // Wikipedia's maintained event tables turned out to cover them.
    expect(byKey.get('book')).toBe(true)
    expect(byKey.get('wrestling')).toBe(true)
    expect(byKey.get('mma')).toBe(true)
    // TV and animation depend on the same TMDB credentials as movies.
    expect(typeof byKey.get('tv')).toBe('boolean')
    expect(typeof byKey.get('animation')).toBe('boolean')
  })
})

describe('POST /api/lists/:listId/items/import', () => {
  let harness: TestApp

  beforeEach(() => {
    harness = createTestApp()
  })

  afterEach(async () => {
    await harness.cleanup()
  })

  async function createList(mediaType = 'comic') {
    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/lists',
      payload: { title: 'Fantastic Four', mediaType },
    })

    return response.json()
  }

  async function importItems(listId: string, items: unknown[], source?: 'manual' | 'import') {
    return harness.app.inject({
      method: 'POST',
      url: `/api/lists/${listId}/items/import`,
      payload: { items, ...(source ? { source } : {}) },
    })
  }

  it('makes groups for the labels it is given, in the order they first appear (Add by hand)', async () => {
    const list = await createList()

    await importItems(
      list.id,
      [
        { title: 'a', group: 'Early' },
        { title: 'b', group: 'Late' },
        { title: 'c', group: 'Early' },
      ],
      'manual',
    )

    const detail = await harness.app.inject({ method: 'GET', url: `/api/lists/${list.id}` })
    expect(detail.json().groups.map((g: { name: string }) => g.name)).toEqual(['Early', 'Late'])
    // Adding c to Early kept the group together.
    expect(detail.json().items.map((item: { title: string }) => item.title)).toEqual(['a', 'c', 'b'])
  })

  it('seeds the group order from the earliest year, like every other import', async () => {
    const list = await createList()

    await importItems(list.id, [
      { title: 'later', year: 2010, group: 'Late' },
      { title: 'earlier', year: 1999, group: 'Early' },
    ])

    const detail = await harness.app.inject({ method: 'GET', url: `/api/lists/${list.id}` })
    expect(detail.json().groups.map((g: { name: string }) => g.name)).toEqual(['Early', 'Late'])
  })

  it('adds items in order, in one request', async () => {
    const list = await createList()

    const response = await importItems(list.id, [
      { title: 'Issue #1' },
      { title: 'Issue #2' },
      { title: 'Issue #3' },
    ])

    expect(response.statusCode).toBe(201)
    expect(response.json().map((item: { orderIndex: number }) => item.orderIndex)).toEqual([
      0, 1, 2,
    ])

    const read = await harness.app.inject({ method: 'GET', url: `/api/lists/${list.id}` })
    expect(read.json().items.map((item: { title: string }) => item.title)).toEqual([
      'Issue #1',
      'Issue #2',
      'Issue #3',
    ])
  })

  it("fills a missing duration from the category's default, marked estimated", async () => {
    const list = await createList('comic')

    const response = await importItems(list.id, [{ title: 'Issue #1' }])

    // Comics default to ~15 min per standard issue (SPEC.md §5).
    expect(response.json()[0]).toMatchObject({
      timeToConsumeMinutes: 15,
      timeToConsumeIsEstimated: true,
    })
  })

  it('uses a different default for a different category', async () => {
    const list = await createList('game')

    const response = await importItems(list.id, [{ title: 'Assassin’s Creed' }])

    expect(response.json()[0]).toMatchObject({
      timeToConsumeMinutes: 600,
      timeToConsumeIsEstimated: true,
    })
  })

  it('counts an item the source estimated better than the category default, still marked estimated', async () => {
    const list = await createList('game')

    const response = await importItems(list.id, [
      { title: 'A DLC', estimatedMinutes: 240 },
      { title: 'Timed', timeToConsumeMinutes: 90, estimatedMinutes: 240 },
      { title: 'No idea' },
    ])

    expect(response.json().map((item: { title: string; timeToConsumeMinutes: number; timeToConsumeIsEstimated: boolean }) => [item.title, item.timeToConsumeMinutes, item.timeToConsumeIsEstimated])).toEqual([
      ['A DLC', 240, true],
      ['Timed', 90, false],
      ['No idea', 600, true],
    ])
  })

  it('defaults new items to import-sourced when the caller says nothing', async () => {
    const list = await createList()

    const response = await importItems(list.id, [{ title: 'Issue #1' }])

    expect(response.json()[0]).toMatchObject({ source: 'import' })
  })

  it("marks a batch manual when the caller says so — this endpoint also backs manual list-creation's item textarea", async () => {
    const list = await createList()

    const response = await importItems(list.id, [{ title: 'Issue #1' }], 'manual')

    expect(response.json()[0]).toMatchObject({ source: 'manual' })
  })

  it('keeps a supplied duration and marks it as known, not estimated', async () => {
    const list = await createList('movie')

    const response = await importItems(list.id, [
      { title: 'Police Story', timeToConsumeMinutes: 100 },
    ])

    expect(response.json()[0]).toMatchObject({
      timeToConsumeMinutes: 100,
      timeToConsumeIsEstimated: false,
    })
  })

  it('appends to a list that already has items', async () => {
    const list = await createList()
    await importItems(list.id, [{ title: 'Issue #1' }])

    const response = await importItems(list.id, [{ title: 'Issue #2' }])

    expect(response.json()[0].orderIndex).toBe(1)
  })

  it('carries tags through the import endpoint, defaulting to null when omitted', async () => {
    const list = await createList('music')

    const response = await importItems(list.id, [
      { title: 'Global Evisceration', tags: ['Album', 'Live'] },
      { title: 'Eaten Back to Life' },
    ])

    expect(response.json()).toMatchObject([
      { title: 'Global Evisceration', tags: ['Album', 'Live'] },
      { title: 'Eaten Back to Life', tags: null },
    ])
  })

  it('takes a game released on every platform in the table, and Undo puts all its tags back', async () => {
    // IGDB lists a long-lived game on 25+ platforms; refusing its tags would refuse the whole import.
    const tags = Array.from({ length: 28 }, (_, i) => `P${i + 1}`)
    const list = await createList('game')

    const imported = await importItems(list.id, [{ title: 'Everywhere', tags }])
    expect(imported.statusCode).toBe(201)
    expect(imported.json()[0].tags).toEqual(tags)

    const itemId = imported.json()[0].id
    const deleted = await harness.app.inject({ method: 'DELETE', url: `/api/lists/${list.id}/items/${itemId}` })
    const restored = await harness.app.inject({
      method: 'POST',
      url: `/api/lists/${list.id}/items/restore`,
      payload: deleted.json().restore,
    })

    expect(restored.statusCode).toBe(200)
    expect(restored.json().tags).toEqual(tags)
  })

  it('leaves new items with whatever group they arrived with — no toggle to re-derive it anymore', async () => {
    const list = await createList('music')

    const response = await importItems(list.id, [
      { title: 'Eaten Back to Life', group: 'Deluxe Reissues' },
    ])

    expect(response.json()[0]).toMatchObject({ group: 'Deluxe Reissues' })
  })

  it('feeds the derived stats, so imported items count toward completion', async () => {
    const list = await createList('comic')
    await importItems(list.id, [{ title: 'Issue #1' }, { title: 'Issue #2' }])

    const read = await harness.app.inject({ method: 'GET', url: `/api/lists/${list.id}` })

    expect(read.json().stats).toMatchObject({
      totalItems: 2,
      completionPercent: 0,
      timeRemainingMinutes: 30,
    })
  })

  it('404s for a list that does not exist', async () => {
    const response = await importItems('nope', [{ title: 'Orphan' }])

    expect(response.statusCode).toBe(404)
  })

  it('rejects malformed imports', async () => {
    const list = await createList()

    expect((await importItems(list.id, [])).statusCode).toBe(400)
    expect((await importItems(list.id, [{ title: '' }])).statusCode).toBe(400)
    expect((await importItems(list.id, [{ notATitle: 'x' }])).statusCode).toBe(400)
    expect(
      (await importItems(list.id, [{ title: 'x', timeToConsumeMinutes: -1 }])).statusCode,
    ).toBe(400)
  })

  it('takes a list longer than 1000 items, up to 10,000', async () => {
    // The old cap was an unexplained scaffold value; long real lists exist.
    const list = await createList()
    const items = (count: number) =>
      Array.from({ length: count }, (_, index) => ({ title: `Item ${index + 1}` }))

    const long = await importItems(list.id, items(10_000))

    expect(long.statusCode).toBe(201)
    expect(long.json()).toHaveLength(10_000)
    expect((await importItems(list.id, items(10_001))).statusCode).toBe(400)
  }, 30_000)
})

describe('registry extensibility', () => {
  /**
   * The point of the registry is that adding a category is one entry — no
   * migration, no changes to `catalog` or `suggestions` (SPEC.md §5). This
   * proves it by adding one that exists nowhere in the source tree and driving
   * a full list lifecycle through it.
   */
  it('supports a category that the shipped code has never heard of', async () => {
    const harness = createTestApp({
      mediaTypes: createMediaTypeRegistry([
        ...DEFAULT_MEDIA_TYPES,
        { key: 'podcast', label: 'Podcasts', sortOrder: 100, defaultDurationMinutes: 55 },
      ]),
    })

    const exposed = await harness.app.inject({ method: 'GET', url: '/api/media-types' })
    expect(exposed.json().at(-1)).toMatchObject({ key: 'podcast', label: 'Podcasts' })

    const list = await harness.app.inject({
      method: 'POST',
      url: '/api/lists',
      payload: { title: 'Hardcore History', mediaType: 'podcast' },
    })
    expect(list.statusCode).toBe(201)

    const imported = await harness.app.inject({
      method: 'POST',
      url: `/api/lists/${list.json().id}/items/import`,
      payload: { items: [{ title: 'Blueprint for Armageddon I' }] },
    })
    // Picked up the new category's default duration with no other change.
    expect(imported.json()[0]).toMatchObject({
      timeToConsumeMinutes: 55,
      timeToConsumeIsEstimated: true,
    })

    const read = await harness.app.inject({ method: 'GET', url: `/api/lists/${list.json().id}` })
    expect(read.json().stats).toMatchObject({ totalItems: 1, timeRemainingMinutes: 55 })

    await harness.cleanup()
  })

  it('still rejects that category when it is not registered', async () => {
    const harness = createTestApp()

    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/lists',
      payload: { title: 'Hardcore History', mediaType: 'podcast' },
    })

    expect(response.statusCode).toBe(400)

    await harness.cleanup()
  })
})

describe('search and import from a source', () => {
  let harness: TestApp

  /** A stand-in adapter, so these tests never touch the network. */
  function fakeAdapter(overrides: Partial<SearchAdapter> = {}): SearchAdapter {
    return {
      isAvailable: () => true,
      search: async () => [
        { externalRef: 'ref-1', title: 'Cannibal Corpse', detail: 'Group · US' },
      ],
      expand: async () => ({ items: [
        { title: 'Eaten Back to Life', externalRef: 'rg-1' },
        { title: 'The Bleeding', externalRef: 'rg-2', timeToConsumeMinutes: 47 },
      ] }),
      ...overrides,
    }
  }

  function withAdapter(adapter: SearchAdapter | undefined) {
    return createTestApp({
      mediaTypes: createMediaTypeRegistry([
        {
          key: 'music',
          label: 'Music',
          sortOrder: 10,
          defaultDurationMinutes: 45,
          ...(adapter ? { adapter } : {}),
        },
        // No adapter at all — wrestling and MMA are really like this.
        { key: 'wrestling', label: 'Wrestling', sortOrder: 20, defaultDurationMinutes: 150 },
      ]),
    })
  }

  // Searching also asks the community library on GitHub. Without a stub these
  // tests reached the real network, and only passed because a failure there
  // used to be swallowed (task 10.12 made an unreachable library visible).
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[]', { status: 200 })))
  })

  afterEach(async () => {
    await harness?.cleanup()
    vi.unstubAllGlobals()
  })

  it('finds sources that could become a whole list', async () => {
    harness = withAdapter(fakeAdapter())

    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/music/search?q=cannibal',
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().sources).toEqual([
      { externalRef: 'ref-1', title: 'Cannibal Corpse', detail: 'Group · US' },
    ])
  })

  it("forwards the book-only language options to the adapter's search, for any category", async () => {
    // The route doesn't know or care which category actually reads these —
    // only Open Library's book adapter does, but the GUI is the only thing
    // that ever sends them, so the route just passes them through.
    const search = vi.fn(async () => [{ externalRef: 'ref-1', title: 'Cannibal Corpse' }])
    harness = withAdapter(fakeAdapter({ search }))

    await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/music/search?q=cannibal&language=eng&includeUnknown=true',
    })

    expect(search).toHaveBeenCalledWith('cannibal', { language: 'eng', includeUnknown: true })
  })

  it('omits the language option and reports includeUnknown false when neither is sent', async () => {
    const search = vi.fn(async () => [{ externalRef: 'ref-1', title: 'Cannibal Corpse' }])
    harness = withAdapter(fakeAdapter({ search }))

    await harness.app.inject({ method: 'GET', url: '/api/media-types/music/search?q=cannibal' })

    expect(search).toHaveBeenCalledWith('cannibal', { includeUnknown: false })
  })

  describe('a page of results at a time ("Show more")', () => {
    const search = (query: string) => harness.app.inject({ method: 'GET', url: `/api/media-types/music/search?${query}` })

    it('carries whether there are more matches, and how many, beside the sources', async () => {
      const searchPage = vi.fn(async () => ({
        sources: [{ externalRef: 'volume:1', title: 'Batman (1940)', itemCount: 716 }],
        hasMore: true as const,
        total: 52,
        totalIsLowerBound: true as const,
      }))
      harness = withAdapter(fakeAdapter({ searchPage }))

      const response = await search('q=batman')

      expect(response.statusCode).toBe(200)
      expect(response.json()).toEqual({
        sources: [{ externalRef: 'volume:1', title: 'Batman (1940)', itemCount: 716 }],
        hasMore: true,
        total: 52,
        totalIsLowerBound: true,
      })
      expect(searchPage).toHaveBeenCalledWith('batman', { includeUnknown: false })
    })

    it('asks the adapter for the page named, and the adapter alone', async () => {
      const searchPage = vi.fn(async () => ({ sources: [{ externalRef: 'volume:21', title: 'Batman (1961)' }], total: 21 }))
      harness = withAdapter(fakeAdapter({ searchPage }))

      const response = await search('q=batman&page=2')

      expect(searchPage).toHaveBeenCalledWith('batman', { includeUnknown: false, page: 2 })
      expect(response.json()).toEqual({ sources: [{ externalRef: 'volume:21', title: 'Batman (1961)' }], total: 21 })
    })

    it('has nothing on a later page for an adapter that does not page', async () => {
      harness = withAdapter(fakeAdapter())

      expect((await search('q=cannibal&page=2')).json()).toEqual({ sources: [] })
    })

    it('refuses a page that is not a whole number from 1', async () => {
      harness = withAdapter(fakeAdapter())

      for (const page of ['0', '-1', 'two', '1.5', '1000']) {
        expect((await search(`q=cannibal&page=${page}`)).statusCode).toBe(400)
      }
    })
  })

  it('leaves no half-made list behind when filling it fails, and the failure reaches the user (15.9b)', async () => {
    // An item with no title cannot be stored (NOT NULL), so the insert of the items fails. (A length that is not a number used
    // to be the unstorable thing here; since SR-019 it is never written at all, so it cannot fail an insert.)
    harness = withAdapter(
      fakeAdapter({
        expand: async () => ({
          items: [{ title: 'Fine', timeToConsumeMinutes: 45 }, { title: null as unknown as string }],
        }),
      }),
    )

    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/lists/from-source',
      payload: { mediaType: 'music', externalRef: 'ref-1', title: 'Cannibal Corpse' },
    })

    expect(response.statusCode).toBeGreaterThanOrEqual(500)
    expect((await harness.app.inject({ method: 'GET', url: '/api/lists' })).json()).toEqual([])
  })

  it('builds a list from a source with an estimate of its own for an item that has no length', async () => {
    harness = withAdapter(
      fakeAdapter({
        expand: async () => ({
          items: [
            { title: 'Pack', estimatedMinutes: 90 },
            { title: 'Known', timeToConsumeMinutes: 47, estimatedMinutes: 90 },
            { title: 'Nothing' },
          ],
        }),
      }),
    )

    const created = await harness.app.inject({
      method: 'POST',
      url: '/api/lists/from-source',
      payload: { mediaType: 'music', externalRef: 'ref-1', title: 'Cannibal Corpse' },
    })
    const read = await harness.app.inject({ method: 'GET', url: `/api/lists/${created.json().id}` })

    expect(read.json().items.map((item: { title: string; timeToConsumeMinutes: number; timeToConsumeIsEstimated: boolean }) => [item.title, item.timeToConsumeMinutes, item.timeToConsumeIsEstimated])).toEqual([
      ['Pack', 90, true],
      ['Known', 47, false],
      ['Nothing', 45, true],
    ])
  })

  it('builds a list from a chosen source, in one step', async () => {
    harness = withAdapter(fakeAdapter())

    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/lists/from-source',
      payload: { mediaType: 'music', externalRef: 'ref-1', title: 'Cannibal Corpse' },
    })

    expect(response.statusCode).toBe(201)
    expect(response.json()).toMatchObject({
      title: 'Cannibal Corpse',
      mediaType: 'music',
      source: 'api',
      externalRef: 'ref-1',
      stats: { totalItems: 2 },
    })

    const items = (
      await harness.app.inject({ method: 'GET', url: `/api/lists/${response.json().id}` })
    ).json().items

    // A duration the source knew is kept as fact; the rest fall back to the
    // category default and are marked estimated.
    expect(items).toMatchObject([
      {
        title: 'Eaten Back to Life',
        timeToConsumeMinutes: 45,
        timeToConsumeIsEstimated: true,
        source: 'import',
      },
      {
        title: 'The Bleeding',
        timeToConsumeMinutes: 47,
        timeToConsumeIsEstimated: false,
        source: 'import',
      },
    ])
  })

  it("carries a candidate's tags onto the created item", async () => {
    const expand = vi.fn(async () => ({ items: [
      { title: 'Global Evisceration', externalRef: 'rg-1', tags: ['Album', 'Live'] },
      { title: 'Eaten Back to Life', externalRef: 'rg-2' },
    ] }))
    harness = withAdapter(fakeAdapter({ expand }))

    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/lists/from-source',
      payload: { mediaType: 'music', externalRef: 'ref-1', title: 'Cannibal Corpse' },
    })

    const items = (
      await harness.app.inject({ method: 'GET', url: `/api/lists/${response.json().id}` })
    ).json().items

    expect(items).toMatchObject([
      { title: 'Global Evisceration', tags: ['Album', 'Live'] },
      { title: 'Eaten Back to Life', tags: null },
    ])
  })

  it('writes an arrived-state snapshot equal to the imported items, plus arrived_* fields (D4)', async () => {
    const expand = vi.fn(async () => ({ items: [
      { title: 'Global Evisceration', externalRef: 'rg-1', tags: ['Album', 'Live'] },
      { title: 'Eaten Back to Life', externalRef: 'rg-2' },
    ] }))
    harness = withAdapter(fakeAdapter({ expand }))

    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/lists/from-source',
      payload: { mediaType: 'music', externalRef: 'ref-1', title: 'Cannibal Corpse' },
    })
    const listId = response.json().id

    const userId = harness.db.select().from(users).get()!.id
    const items = (
      await harness.app.inject({ method: 'GET', url: `/api/lists/${listId}` })
    ).json().items
    const snapshot = await findListSnapshot(harness.db, userId, listId)

    expect(snapshot).toMatchObject(
      items.map((item: { title: string; externalRef: string | null; tags: string[] | null }) => ({
        title: item.title,
        externalRef: item.externalRef,
        tags: item.tags,
      })),
    )

    const list = await findList(harness.db, userId, listId)
    expect(list).toMatchObject({
      arrivedTitle: 'Cannibal Corpse',
      arrivedDescription: null,
      arrivedStatus: null,
    })
    // The copy's age starts when it arrives (task 12.1).
    expect(list!.snapshotFetchedAt).toBeInstanceOf(Date)
    expect(Date.now() - list!.snapshotFetchedAt!.getTime()).toBeLessThan(60_000)
  })

  it('leaves the snapshot and arrived_* fields untouched by a later refresh', async () => {
    const expand = vi.fn(async () => ({ items: [{ title: 'Global Evisceration', externalRef: 'rg-1' }] }))
    harness = withAdapter(fakeAdapter({ expand }))

    const created = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/lists/from-source',
        payload: { mediaType: 'music', externalRef: 'ref-1', title: 'Cannibal Corpse' },
      })
    ).json()

    const userId = harness.db.select().from(users).get()!.id
    const snapshotBefore = await findListSnapshot(harness.db, userId, created.id)
    const listBefore = await findList(harness.db, userId, created.id)

    // The next refresh finds a second item upstream.
    expand.mockResolvedValue({ items: [
      { title: 'Global Evisceration', externalRef: 'rg-1' },
      { title: 'Eaten Back to Life', externalRef: 'rg-2' },
    ] })
    await harness.app.inject({ method: 'POST', url: `/api/lists/${created.id}/refresh` })

    expect(await findListSnapshot(harness.db, userId, created.id)).toEqual(snapshotBefore)
    expect(await findList(harness.db, userId, created.id)).toMatchObject({
      arrivedTitle: listBefore!.arrivedTitle,
      arrivedDescription: listBefore!.arrivedDescription,
      arrivedStatus: listBefore!.arrivedStatus,
    })
  })

  it("sets the list's status from the adapter, and mirrors it into arrived_status (BL-013, D4)", async () => {
    const expand = vi.fn(async () => ({
      items: [{ title: 'Pilot', externalRef: 'ep-1' }],
      status: 'ongoing' as const,
    }))
    harness = withAdapter(fakeAdapter({ expand }))

    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/lists/from-source',
      payload: { mediaType: 'music', externalRef: 'ref-1', title: 'Some Show' },
    })

    expect(response.json().status).toBe('ongoing')

    const userId = harness.db.select().from(users).get()!.id
    // arrived_status is what 10.18's Reset restores; leaving it null while
    // status is set would break that later without any error.
    expect(await findList(harness.db, userId, response.json().id)).toMatchObject({
      status: 'ongoing',
      arrivedStatus: 'ongoing',
    })
  })

  it('leaves status null when the adapter reports none, never inventing one', async () => {
    harness = withAdapter(fakeAdapter())

    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/lists/from-source',
      payload: { mediaType: 'music', externalRef: 'ref-1', title: 'Cannibal Corpse' },
    })

    expect(response.json().status).toBeNull()
  })

  it("never overwrites a status the user set by hand, whatever a later refresh finds upstream", async () => {
    const expand = vi.fn(async () => ({
      items: [{ title: 'Pilot', externalRef: 'ep-1' }],
      status: 'ongoing' as const,
    }))
    harness = withAdapter(fakeAdapter({ expand }))

    const created = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/lists/from-source',
        payload: { mediaType: 'music', externalRef: 'ref-1', title: 'Some Show' },
      })
    ).json()

    await harness.app.inject({
      method: 'PATCH',
      url: `/api/lists/${created.id}`,
      payload: { status: 'complete' },
    })

    // Upstream still says ongoing, and now has a second item.
    expand.mockResolvedValue({
      items: [
        { title: 'Pilot', externalRef: 'ep-1' },
        { title: 'Episode 2', externalRef: 'ep-2' },
      ],
      status: 'ongoing',
    })
    const refreshed = await harness.app.inject({
      method: 'POST',
      url: `/api/lists/${created.id}/refresh`,
    })

    expect(refreshed.statusCode).toBe(200)
    const read = await harness.app.inject({ method: 'GET', url: `/api/lists/${created.id}` })
    expect(read.json().status).toBe('complete')
  })

  describe('GET /media-types/:key/expansion (per-result count and status, task 10.12)', () => {
    const expansion = (query: string) =>
      harness.app.inject({ method: 'GET', url: `/api/media-types/music/expansion?${query}` })

    it("returns the source's item count and status without creating anything", async () => {
      harness = withAdapter(
        fakeAdapter({
          expand: async () => ({
            items: [{ title: 'A' }, { title: 'B' }, { title: 'C' }],
            status: 'complete' as const,
          }),
        }),
      )

      const response = await expansion('externalRef=ref-1')

      expect(response.statusCode).toBe(200)
      expect(response.json()).toEqual({ itemCount: 3, status: 'complete' })
      expect((await harness.app.inject({ method: 'GET', url: '/api/lists' })).json()).toEqual([])
    })

    it('returns the items themselves only when asked (task 10.15, Preview)', async () => {
      const items = [
        { title: 'A', year: 2001, timeToConsumeMinutes: 30, group: 'Season 1' },
        { title: 'B' },
      ]
      harness = withAdapter(fakeAdapter({ expand: async () => ({ items, status: 'ongoing' as const }) }))

      // Counts are asked for on every result, so the plain call stays small.
      expect((await expansion('externalRef=ref-1')).json()).not.toHaveProperty('items')

      const preview = await expansion('externalRef=ref-1&items=true')
      expect(preview.statusCode).toBe(200)
      expect(preview.json()).toEqual({ itemCount: 2, status: 'ongoing', items })
      expect((await harness.app.inject({ method: 'GET', url: '/api/lists' })).json()).toEqual([])
    })

    it('counts by the adapter’s cheap count when only the number is wanted, and lists when the items are', async () => {
      const count = vi.fn(async () => 6184)
      const expand = vi.fn(async () => ({ items: [{ title: 'A' }, { title: 'B' }] }))
      harness = withAdapter(fakeAdapter({ expand, count }))

      expect((await expansion('externalRef=ref-1')).json()).toEqual({ itemCount: 6184 })
      expect(count).toHaveBeenCalledExactlyOnceWith('ref-1')
      expect(expand).not.toHaveBeenCalled()

      expect((await expansion('externalRef=ref-1&items=true')).json()).toMatchObject({ itemCount: 2 })
      expect(expand).toHaveBeenCalledTimes(1)
    })

    it('refuses a counted source above the ceiling with the same error a listing gives', async () => {
      harness = withAdapter(fakeAdapter({ count: async () => 10_001 }))

      const response = await expansion('externalRef=ref-1')

      expect(response.statusCode).toBe(422)
      expect(response.json()).toEqual({ code: 'list.sourceTooLarge', params: { count: 10_001, max: 10_000 } })
    })

    it('omits status when the adapter reports none', async () => {
      harness = withAdapter(fakeAdapter())

      expect((await expansion('externalRef=ref-1')).json()).toEqual({ itemCount: 2 })
    })

    it('expands with the same ref an import would, so the count matches what Add list produces', async () => {
      const expand = vi.fn(async () => ({ items: [{ title: 'A' }] }))
      harness = withAdapter(fakeAdapter({ expand }))

      await expansion('externalRef=author:OL1A&language=eng&includeUnknown=true')
      await expansion('externalRef=artist-1&includeEp=true&includeSingle=false&includeLive=true')

      expect(expand).toHaveBeenNthCalledWith(1, 'author:OL1A:eng:unknown')
      expect(expand).toHaveBeenNthCalledWith(2, 'artist-1:ep,live')
    })

    describe('sharing one upstream fetch (task 10.15)', () => {
      const fromSource = (payload: Record<string, unknown> = {}) =>
        harness.app.inject({
          method: 'POST',
          url: '/api/lists/from-source',
          payload: { mediaType: 'music', externalRef: 'artist-1', title: 'Artist', ...payload },
        })

      it('expands a source once for a count and a Preview', async () => {
        const expand = vi.fn(async () => ({ items: [{ title: 'A' }] }))
        harness = withAdapter(fakeAdapter({ expand }))

        await expansion('externalRef=artist-1')
        await expansion('externalRef=artist-1&items=true')

        expect(expand).toHaveBeenCalledTimes(1)
      })

      it('keeps sources and options apart', async () => {
        const expand = vi.fn(async () => ({ items: [{ title: 'A' }] }))
        harness = withAdapter(fakeAdapter({ expand }))

        await expansion('externalRef=artist-1')
        await expansion('externalRef=artist-2')
        await expansion('externalRef=artist-1&includeLive=true')

        expect(expand).toHaveBeenCalledTimes(3)
      })

      it('lets Add list reuse what the count and Preview fetched', async () => {
        const expand = vi.fn(async () => ({ items: [{ title: 'A' }, { title: 'B' }] }))
        harness = withAdapter(fakeAdapter({ expand }))

        await expansion('externalRef=artist-1&items=true')
        const created = await fromSource()

        expect(created.statusCode).toBe(201)
        expect(expand).toHaveBeenCalledTimes(1)
        const list = await harness.app.inject({
          method: 'GET',
          url: `/api/lists/${created.json().id}`,
        })
        expect(list.json().items.map((item: { title: string }) => item.title)).toEqual(['A', 'B'])
      })

      it('seeds the groups from a source, oldest first', async () => {
      harness = withAdapter(
        fakeAdapter({
          expand: async () => ({
            items: [
              { title: 'later', year: 2010, group: 'Season 2' },
              { title: 'earlier', year: 1999, group: 'Season 1' },
            ],
          }),
        }),
      )

      const created = (await fromSource()).json()

      const detail = await harness.app.inject({ method: 'GET', url: `/api/lists/${created.id}` })
      expect(detail.json().groups.map((g: { name: string }) => g.name)).toEqual(['Season 1', 'Season 2'])
    })

    it('forgets the source once a list has been made from it', async () => {
        // A second add of the same source should see upstream as it is now.
        const expand = vi.fn(async () => ({ items: [{ title: 'A' }] }))
        harness = withAdapter(fakeAdapter({ expand }))

        await fromSource()
        await fromSource()

        expect(expand).toHaveBeenCalledTimes(2)
      })

      it('does not remember a failed expansion', async () => {
        const expand = vi
          .fn()
          .mockRejectedValueOnce(new IngestionError('MusicBrainz is busy'))
          .mockResolvedValueOnce({ items: [{ title: 'A' }] })
        harness = withAdapter(fakeAdapter({ expand }))

        expect((await expansion('externalRef=artist-1')).statusCode).toBe(502)
        expect((await expansion('externalRef=artist-1')).statusCode).toBe(200)
      })

      it('never serves a refresh from it: refresh exists to see upstream now', async () => {
        const expand = vi.fn(async () => ({ items: [{ title: 'A' }] }))
        harness = withAdapter(fakeAdapter({ expand }))
        const created = (await fromSource()).json()
        expand.mockClear()

        await expansion('externalRef=artist-1')
        await harness.app.inject({ method: 'POST', url: `/api/lists/${created.id}/refresh` })

        // One for the (uncached-after-eviction) count, one for the refresh itself.
        expect(expand).toHaveBeenCalledTimes(2)
      })
    })

    it('says search is unavailable when the category has no usable adapter', async () => {
      harness = withAdapter(fakeAdapter({ isAvailable: () => false }))

      const response = await expansion('externalRef=ref-1')

      expect(response.statusCode).toBe(409)
      expect(response.json().code).toBe('search.unavailable')
    })

    it('404s for a category that does not exist', async () => {
      harness = withAdapter(fakeAdapter())

      const response = await harness.app.inject({
        method: 'GET',
        url: '/api/media-types/nope/expansion?externalRef=ref-1',
      })

      expect(response.statusCode).toBe(404)
    })

    it('requires an externalRef', async () => {
      harness = withAdapter(fakeAdapter())

      expect((await expansion('')).statusCode).toBe(400)
    })

    it('reports an upstream failure as a 502, like every other ingestion route', async () => {
      harness = withAdapter(
        fakeAdapter({
          expand: async () => {
            throw new IngestionError('MusicBrainz is rate-limiting us. Try again in a moment.')
          },
        }),
      )

      expect((await expansion('externalRef=ref-1')).statusCode).toBe(502)
    })
  })

  describe('when the community library cannot be reached', () => {
    const MANIFEST_URL = 'https://raw.githubusercontent.com/gerharar/listulator/main/lists/index.json'

    function stubLibrary(reachable: boolean, manifest: unknown[] = []) {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) =>
          reachable && url === MANIFEST_URL
            ? new Response(JSON.stringify(manifest), { status: 200 })
            : new Response('404: Not Found', { status: 404 }),
        ),
      )
    }

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    const search = () =>
      harness.app.inject({ method: 'GET', url: '/api/media-types/music/search?q=cannibal' })

    it("still returns the adapter's results, and says the curated ones could not be searched", async () => {
      stubLibrary(false)
      harness = withAdapter(fakeAdapter())

      const response = await search()

      expect(response.statusCode).toBe(200)
      expect(response.json().sources).toHaveLength(1)
      expect(response.json().libraryUnreachable).toBe(true)
    })

    it('says nothing about the library when it was reachable', async () => {
      stubLibrary(true)
      harness = withAdapter(fakeAdapter())

      expect(await search().then((response) => response.json())).not.toHaveProperty('libraryUnreachable')
    })

    it('with no usable adapter either, names both problems rather than blaming the key alone', async () => {
      stubLibrary(false)
      harness = withAdapter(fakeAdapter({ isAvailable: () => false }))

      const response = await search()

      expect(response.statusCode).toBe(409)
      expect(response.json().code).toBe('search.unavailableOffline')
    })

    it('with no usable adapter but a reachable library that has no match, blames the key alone', async () => {
      stubLibrary(true)
      harness = withAdapter(fakeAdapter({ isAvailable: () => false }))

      const response = await search()

      expect(response.statusCode).toBe(409)
      expect(response.json().code).toBe('search.unavailable')
    })
  })

  it('folds a language filter into the stored ref, so a later refresh replays it', async () => {
    // Book-search-language filtering: the client sends `language` alongside
    // the chosen source, generically for any category (the GUI only ever
    // sends it for books, but the route doesn't need to know that). Uses a
    // book-shaped two-segment ref (`author:<key>`, Open Library's real
    // format) — a one-segment ref wouldn't exercise the same split/rejoin
    // openLibrary.ts's own `expand()` does.
    const expand = vi.fn(async () => ({ items: [{ title: 'Eaten Back to Life', externalRef: 'rg-1' }] }))
    harness = withAdapter(fakeAdapter({ expand }))

    const created = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/lists/from-source',
        payload: {
          mediaType: 'music',
          externalRef: 'author:OL1A',
          title: 'Cannibal Corpse',
          language: 'eng',
        },
      })
    ).json()

    expect(created.externalRef).toBe('author:OL1A:eng')
    expect(expand).toHaveBeenCalledWith('author:OL1A:eng')

    await harness.app.inject({ method: 'POST', url: `/api/lists/${created.id}/refresh` })

    // Refresh just replays list.externalRef through the same expand() —
    // no special-casing needed for this to keep respecting the filter.
    expect(expand).toHaveBeenLastCalledWith('author:OL1A:eng')
  })

  it('appends the "include unknown" flag to the stored ref when set', async () => {
    const expand = vi.fn(async () => ({ items: [{ title: 'Eaten Back to Life', externalRef: 'rg-1' }] }))
    harness = withAdapter(fakeAdapter({ expand }))

    const created = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/lists/from-source',
        payload: {
          mediaType: 'music',
          externalRef: 'author:OL1A',
          title: 'Cannibal Corpse',
          language: 'eng',
          includeUnknown: true,
        },
      })
    ).json()

    expect(created.externalRef).toBe('author:OL1A:eng:unknown')
    expect(expand).toHaveBeenCalledWith('author:OL1A:eng:unknown')
  })

  it('leaves the stored ref unsuffixed when the language is "all"', async () => {
    const expand = vi.fn(async () => ({ items: [{ title: 'Eaten Back to Life', externalRef: 'rg-1' }] }))
    harness = withAdapter(fakeAdapter({ expand }))

    const created = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/lists/from-source',
        payload: {
          mediaType: 'music',
          externalRef: 'author:OL1A',
          title: 'Cannibal Corpse',
          language: 'all',
        },
      })
    ).json()

    expect(created.externalRef).toBe('author:OL1A')
    expect(expand).toHaveBeenCalledWith('author:OL1A')
  })

  it('folds the music discography-type toggles into the stored ref, EPs and singles on by default', async () => {
    const expand = vi.fn(async () => ({ items: [{ title: 'Eaten Back to Life', externalRef: 'rg-1' }] }))
    harness = withAdapter(fakeAdapter({ expand }))

    const created = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/lists/from-source',
        payload: {
          mediaType: 'music',
          externalRef: 'artist-1',
          title: 'Cannibal Corpse',
          includeEp: true,
          includeSingle: true,
          includeLive: false,
          includeCompilation: false,
        },
      })
    ).json()

    expect(created.externalRef).toBe('artist-1:ep,single')
    expect(expand).toHaveBeenCalledWith('artist-1:ep,single')

    await harness.app.inject({ method: 'POST', url: `/api/lists/${created.id}/refresh` })

    // Same replay guarantee as the language filter: refresh just resends
    // list.externalRef, so the chosen toggles keep applying automatically.
    expect(expand).toHaveBeenLastCalledWith('artist-1:ep,single')
  })

  it('turns off the discography-type defaults when the GUI explicitly says so', async () => {
    const expand = vi.fn(async () => ({ items: [{ title: 'Eaten Back to Life', externalRef: 'rg-1' }] }))
    harness = withAdapter(fakeAdapter({ expand }))

    const created = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/lists/from-source',
        payload: {
          mediaType: 'music',
          externalRef: 'artist-1',
          title: 'Cannibal Corpse',
          includeEp: false,
          includeSingle: false,
          includeLive: true,
          includeCompilation: true,
        },
      })
    ).json()

    expect(created.externalRef).toBe('artist-1:live,compilation')
    expect(expand).toHaveBeenCalledWith('artist-1:live,compilation')
  })

  it('leaves the stored ref unsuffixed when no discography-type toggle is sent at all', async () => {
    // Every other category's from-source calls never send these fields —
    // this is what keeps them on the pre-feature bare-ref path.
    const expand = vi.fn(async () => ({ items: [{ title: 'Eaten Back to Life', externalRef: 'rg-1' }] }))
    harness = withAdapter(fakeAdapter({ expand }))

    const created = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/lists/from-source',
        payload: { mediaType: 'music', externalRef: 'artist-1', title: 'Cannibal Corpse' },
      })
    ).json()

    expect(created.externalRef).toBe('artist-1')
    expect(expand).toHaveBeenCalledWith('artist-1')
  })

  it('says search is unavailable for a category with no adapter, and points at manual entry', async () => {
    harness = withAdapter(fakeAdapter())

    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/wrestling/search?q=wrestlemania',
    })

    expect(response.statusCode).toBe(409)
    // The code and its values, not a sentence — the wording lives in the web
    // locale, and asserting on it here would put it back in two places.
    expect(response.json()).toEqual({
      code: 'search.unavailable',
      params: { category: 'Wrestling' },
    })
  })

  it('treats a configured-but-unusable adapter the same way', async () => {
    // What a missing API key looks like: the adapter exists, it just cannot run.
    harness = withAdapter(fakeAdapter({ isAvailable: () => false }))

    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/music/search?q=x',
    })

    expect(response.statusCode).toBe(409)
  })

  it('reports an upstream failure as upstream, not as a bug here', async () => {
    harness = withAdapter(
      fakeAdapter({
        search: async () => {
          throw new IngestionError('MusicBrainz is rate-limiting us. Try again in a moment.')
        },
      }),
    )

    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/music/search?q=x',
    })

    expect(response.statusCode).toBe(502)
    expect(response.json().message).toMatch(/rate-limiting/)
  })

  it('does not leave an empty list behind when a source expands to nothing', async () => {
    harness = withAdapter(fakeAdapter({ expand: async () => ({ items: [] }) }))

    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/lists/from-source',
      payload: { mediaType: 'music', externalRef: 'ref-1', title: 'Nothing' },
    })

    expect(response.statusCode).toBe(422)
    expect((await harness.app.inject({ method: 'GET', url: '/api/lists' })).json()).toEqual([])
  })

  it('rejects an empty query rather than searching for nothing', async () => {
    harness = withAdapter(fakeAdapter())

    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/music/search?q=%20%20',
    })

    expect(response.statusCode).toBe(400)
  })

  it('404s for a category that does not exist', async () => {
    harness = withAdapter(fakeAdapter())

    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/nonsense/search?q=x',
    })

    expect(response.statusCode).toBe(404)
  })
})

describe('creating a list from a custom-list file', () => {
  let harness: TestApp

  beforeEach(() => {
    harness = createTestApp()
  })

  afterEach(async () => {
    await harness.cleanup()
  })

  function fromFile(yaml: string) {
    return harness.app.inject({ method: 'POST', url: '/api/lists/from-file', payload: { yaml } })
  }

  it('creates a real list with correct items, durations, and years', async () => {
    const yaml = `
title: Rocky Films
category: movie
items:
  - { title: Rocky, year: 1976, minutes: 120 }
  - { title: Rocky II, year: 1979 }
`
    const response = await fromFile(yaml)

    expect(response.statusCode).toBe(201)
    expect(response.json()).toMatchObject({
      title: 'Rocky Films',
      mediaType: 'movie',
      source: 'file',
      externalRef: null,
      stats: { totalItems: 2 },
    })

    const items = (
      await harness.app.inject({ method: 'GET', url: `/api/lists/${response.json().id}` })
    ).json().items

    // A duration the file gave is kept as fact; an omitted one falls back to
    // the category default and is marked estimated, same rule as every
    // other ingestion path.
    expect(items).toMatchObject([
      {
        title: 'Rocky',
        year: 1976,
        timeToConsumeMinutes: 120,
        timeToConsumeIsEstimated: false,
        source: 'import',
      },
      {
        title: 'Rocky II',
        year: 1979,
        timeToConsumeMinutes: 120,
        timeToConsumeIsEstimated: true,
        source: 'import',
      },
    ])
  })

  it('preserves a group label per item', async () => {
    const yaml = 'title: X\ncategory: tv\nitems:\n  - { title: Pilot, group: Season 1 }\n'
    const response = await fromFile(yaml)

    const items = (
      await harness.app.inject({ method: 'GET', url: `/api/lists/${response.json().id}` })
    ).json().items

    expect(items).toMatchObject([{ title: 'Pilot', group: 'Season 1' }])
  })

  it('preserves tags per item', async () => {
    const yaml =
      'title: X\ncategory: music\nitems:\n  - { title: Global Evisceration, tags: [Album, Live] }\n'
    const response = await fromFile(yaml)

    const items = (
      await harness.app.inject({ method: 'GET', url: `/api/lists/${response.json().id}` })
    ).json().items

    expect(items).toMatchObject([{ title: 'Global Evisceration', tags: ['Album', 'Live'] }])
  })

  it('preserves per-item notes, null when omitted', async () => {
    const yaml =
      'title: X\ncategory: game\nitems:\n' +
      '  - { title: A Game (PS3), notes: "Extra missions on this platform." }\n' +
      '  - { title: A Game (X360) }\n'
    const response = await fromFile(yaml)

    const items = (
      await harness.app.inject({ method: 'GET', url: `/api/lists/${response.json().id}` })
    ).json().items

    expect(items).toMatchObject([
      { title: 'A Game (PS3)', notes: 'Extra missions on this platform.' },
      { title: 'A Game (X360)', notes: null },
    ])
  })

  it('refuses an item whose notes are over 2048 characters', async () => {
    const yaml = `title: X\ncategory: movie\nitems:\n  - { title: Y, notes: "${'a'.repeat(2049)}" }\n`
    const response = await fromFile(yaml)

    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({
      code: 'list.fileItemNotesTooLong',
      params: { index: 1, max: 2048 },
    })
  })

  it('preserves a top-level description and status, both null when omitted', async () => {
    const withBoth = await fromFile(
      'title: X\ndescription: A long-running procedural.\nstatus: ongoing\ncategory: tv\nitems:\n  - { title: A }\n',
    )
    expect(withBoth.json()).toMatchObject({
      description: 'A long-running procedural.',
      status: 'ongoing',
    })

    const withNeither = await fromFile('title: Y\ncategory: tv\nitems:\n  - { title: A }\n')
    expect(withNeither.json()).toMatchObject({ description: null, status: null })
  })

  it('stores the exact input text as source_yaml (D4), for Reset to re-parse later', async () => {
    const yaml =
      'title: X\ndescription: A blurb.\ncategory: tv\nstatus: ongoing\nitems:\n  - { title: A }\n'
    const response = await fromFile(yaml)

    const userId = harness.db.select().from(users).get()!.id
    const list = await findList(harness.db, userId, response.json().id)

    expect(list?.sourceYaml).toBe(yaml)
  })

  it('makes a group row for every group in the file, oldest first (D3)', async () => {
    const response = await fromFile(`
title: Show
category: tv
items:
  - { title: Late, year: 2010, group: Season 2 }
  - { title: Early, year: 1999, group: Season 1 }
  - { title: Loose }
`)

    const detail = await harness.app.inject({ method: 'GET', url: `/api/lists/${response.json().id}` })
    expect(detail.json().groups.map((g: { name: string }) => g.name)).toEqual(['Season 1', 'Season 2'])
  })

  it('refuses a file with no items, rather than making an empty list', async () => {
    const response = await fromFile('title: X\ncategory: tv\nitems: []\n')

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ code: 'list.fileNoItems' })
  })

  it('refuses a file of more items than one list may hold, naming both numbers (the ceiling is 50,000 since 2026-10-15; a file AT it is built in listCap.test.ts)', async () => {
    // The old 200,000-character cap refused files a real list can reach; the ceiling is the item count, and the parser
    // applies it to every file (SR-019). It was 10,000 until the owner's real lists of about 32,000 items.
    const rows = (count: number) => Array.from({ length: count }, (_, index) => `  - { title: "Item ${index}" }`).join('\n')

    const over = await fromFile(`title: Bigger\ncategory: movie\nitems:\n${rows(50_001)}\n`)

    expect(over.statusCode).toBe(400)
    expect(over.json().params.detail).toMatch(/50001 items.*at most 50000/)
    // A list a little over the OLD ceiling now imports.
    expect((await fromFile(`title: Big\ncategory: movie\nitems:\n${rows(12_000)}\n`)).statusCode).toBe(201)
  }, 60_000)

  it('rejects an unknown category with the same code the search-based path uses', async () => {
    const response = await fromFile(
      'title: X\ncategory: not-a-category\nitems:\n  - { title: X }\n',
    )

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({
      code: 'list.unknownCategory',
      params: { key: 'not-a-category' },
    })
  })

  it('rejects a missing title with a specific code, not a partial list', async () => {
    const response = await fromFile('category: movie\nitems:\n  - { title: X }\n')

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ code: 'list.fileMissingTitle' })

    expect((await harness.app.inject({ method: 'GET', url: '/api/lists' })).json()).toEqual([])
  })

  it('rejects an item missing a title, naming its position, creating nothing', async () => {
    const response = await fromFile(
      'title: X\ncategory: movie\nitems:\n  - { title: First }\n  - { year: 2000 }\n',
    )

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ code: 'list.fileItemMissingTitle', params: { index: 2 } })

    // Not a partial import: the whole file is rejected before any list exists.
    expect((await harness.app.inject({ method: 'GET', url: '/api/lists' })).json()).toEqual([])
  })

  it('rejects unparseable YAML', async () => {
    const response = await fromFile('title: [unclosed')

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ code: 'list.fileSyntax', params: { line: 1 } })
  })
})

describe('scanning the local drop folder for custom-list files', () => {
  let harness: TestApp
  let dropDir: string

  beforeEach(() => {
    dropDir = mkdtempSync(join(tmpdir(), 'listulator-drop-route-'))
    harness = createTestApp({ listsDropDir: dropDir })
  })

  afterEach(async () => {
    await harness.cleanup()
    rmSync(dropDir, { recursive: true, force: true })
  })

  function drop(fileName: string, contents: string): void {
    writeFileSync(join(dropDir, fileName), contents)
  }

  function scan() {
    return harness.app.inject({ method: 'POST', url: '/api/lists/scan-folder' })
  }

  it('imports a valid dropped file exactly as the upload path would', async () => {
    drop(
      'good.yaml',
      'title: Rocky Films\ncategory: movie\nitems:\n  - { title: Rocky, year: 1976 }\n',
    )

    const response = await scan()

    expect(response.statusCode).toBe(201)
    expect(response.json().created).toEqual([
      { fileName: 'good.yaml', id: expect.any(String), title: 'Rocky Films' },
    ])
    expect(response.json().failed).toEqual([])

    const list = (await harness.app.inject({ method: 'GET', url: '/api/lists' })).json()[0]
    expect(list).toMatchObject({ title: 'Rocky Films', mediaType: 'movie', source: 'file' })
    expect(existsSync(join(dropDir, 'admitted', 'good.yaml'))).toBe(true)
  })

  it('stores the dropped file\'s exact text as source_yaml (D4), same as the upload path', async () => {
    const yaml = 'title: Rocky Films\ncategory: movie\nitems:\n  - { title: Rocky, year: 1976 }\n'
    drop('good.yaml', yaml)

    const response = await scan()

    const userId = harness.db.select().from(users).get()!.id
    const list = await findList(harness.db, userId, response.json().created[0].id)
    expect(list?.sourceYaml).toBe(yaml)
  })

  it('reports an invalid dropped file, not silently skipping or half-importing it', async () => {
    drop('bad.yaml', 'category: movie\nitems:\n  - { title: X }\n')

    const response = await scan()

    expect(response.statusCode).toBe(200)
    expect(response.json().created).toEqual([])
    expect(response.json().failed).toEqual([
      { fileName: 'bad.yaml', code: 'list.fileMissingTitle' },
    ])
    expect((await harness.app.inject({ method: 'GET', url: '/api/lists' })).json()).toEqual([])
    expect(existsSync(join(dropDir, 'refused_entry', 'bad.yaml'))).toBe(true)
  })

  it('imports the good files and reports the bad one in a single mixed scan', async () => {
    drop('good.yaml', 'title: Good\ncategory: movie\nitems:\n  - { title: X }\n')
    drop('bad.yaml', 'title: [unclosed')

    const response = await scan()

    expect(response.statusCode).toBe(201)
    expect(response.json().created).toEqual([
      { fileName: 'good.yaml', id: expect.any(String), title: 'Good' },
    ])
    expect(response.json().failed).toEqual([
      { fileName: 'bad.yaml', code: 'list.fileSyntax', params: { line: 1 } },
    ])
  })

  it('does nothing on an empty or missing folder', async () => {
    const response = await scan()

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ created: [], failed: [] })
  })

  it('a repeated scan does not re-import an already-admitted file', async () => {
    drop('good.yaml', 'title: X\ncategory: movie\nitems:\n  - { title: A }\n')
    await scan()

    const second = await scan()

    expect(second.json()).toEqual({ created: [], failed: [] })
    expect((await harness.app.inject({ method: 'GET', url: '/api/lists' })).json()).toHaveLength(1)
  })
})

describe('checking a list for updates', () => {
  let harness: TestApp

  /** Expands to a franchise that grows by one entry when `extra` is set. */
  function adapterYielding(titles: { title: string; externalRef?: string }[]): SearchAdapter {
    return {
      isAvailable: () => true,
      search: async () => [{ externalRef: 'franchise:1', title: 'A franchise' }],
      expand: async () => ({ items: titles }),
    }
  }

  function appWith(adapter: SearchAdapter | undefined) {
    return createTestApp({
      mediaTypes: createMediaTypeRegistry([
        {
          key: 'game',
          label: 'Games',
          sortOrder: 10,
          defaultDurationMinutes: 600,
          ...(adapter ? { adapter } : {}),
        },
      ]),
    })
  }

  async function buildList(app: TestApp) {
    const response = await app.app.inject({
      method: 'POST',
      url: '/api/lists/from-source',
      payload: { mediaType: 'game', externalRef: 'franchise:1', title: 'A franchise' },
    })

    return response.json()
  }

  afterEach(async () => {
    await harness?.cleanup()
  })

  it('reports nothing when the source has not moved', async () => {
    const items = [
      { title: 'One', externalRef: 'game:1' },
      { title: 'Two', externalRef: 'game:2' },
    ]
    harness = appWith(adapterYielding(items))
    const list = await buildList(harness)

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/lists/${list.id}/refresh`,
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ newItems: [], upstreamCount: 2, existingCount: 2 })
  })

  it('reports only what is genuinely new', async () => {
    let upstream = [{ title: 'One', externalRef: 'game:1' }]
    const adapter: SearchAdapter = {
      isAvailable: () => true,
      search: async () => [],
      expand: async () => ({ items: upstream }),
    }

    harness = appWith(adapter)
    const list = await buildList(harness)

    // The franchise gains a game.
    upstream = [
      { title: 'One', externalRef: 'game:1' },
      { title: 'Two', externalRef: 'game:2' },
    ]

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/lists/${list.id}/refresh`,
    })

    expect(response.json().newItems).toEqual([{ title: 'Two', externalRef: 'game:2' }])
  })

  it('tags only the items an update adds: what the list already holds is left as it is', async () => {
    // The list was imported before the importer wrote tags; production lists are assumed tagged.
    let upstream: { title: string; externalRef: string; tags?: string[] }[] = [
      { title: 'One', externalRef: 'game:1' },
    ]
    const adapter: SearchAdapter = {
      isAvailable: () => true,
      search: async () => [],
      expand: async () => ({ items: upstream }),
    }

    harness = appWith(adapter)
    const list = await buildList(harness)

    upstream = [
      { title: 'One', externalRef: 'game:1', tags: ['PS3'] },
      { title: 'Two', externalRef: 'game:2', tags: ['PS3', 'PC'] },
    ]
    const { newItems } = (
      await harness.app.inject({ method: 'POST', url: `/api/lists/${list.id}/refresh` })
    ).json()
    expect(newItems).toEqual([{ title: 'Two', externalRef: 'game:2', tags: ['PS3', 'PC'] }])

    await harness.app.inject({
      method: 'POST',
      url: `/api/lists/${list.id}/items/import`,
      payload: { items: newItems, source: 'import', arrived: true },
    })
    const items = (await harness.app.inject({ method: 'GET', url: `/api/lists/${list.id}` })).json().items
    const byTitle = new Map(items.map((entry: { title: string; tags: string[] | null }) => [entry.title, entry.tags]))

    expect(byTitle.get('One')).toBeNull()
    expect(byTitle.get('Two')).toEqual(['PS3', 'PC'])
  })

  it('adds an arrival only if the list still lacks it at the moment of adding: not twice, and not one deleted meanwhile (H-062, 72.4k)', async () => {
    const adapter: SearchAdapter = { isAvailable: () => true, search: async () => [], expand: async () => ({ items: [{ title: 'One', externalRef: 'game:1' }] }) }
    harness = appWith(adapter)
    const list = await buildList(harness)
    const arrive = async (items: object[]) =>
      (await harness.app.inject({ method: 'POST', url: `/api/lists/${list.id}/items/import`, payload: { items, source: 'import', arrived: true } })).json()
    const titles = async () =>
      (await harness.app.inject({ method: 'GET', url: `/api/lists/${list.id}` })).json().items.map((entry: { title: string }) => entry.title)
    const two = [{ title: 'Two', externalRef: 'game:2' }]

    // Two checks that both found it: it goes in once.
    const both = await Promise.all([arrive(two), arrive(two)])
    expect(both.map((created) => created.length).sort()).toEqual([0, 1])
    expect(await titles()).toEqual(['One', 'Two'])

    // Deleted between the finding and the adding: it stays deleted.
    const [, second] = (await harness.app.inject({ method: 'GET', url: `/api/lists/${list.id}` })).json().items
    await harness.app.inject({ method: 'DELETE', url: `/api/lists/${list.id}/items/${second.id}` })
    expect(await arrive(two)).toEqual([])
    expect(await titles()).toEqual(['One'])

    // Adding it by hand is the reader changing their mind, and still works.
    await harness.app.inject({ method: 'POST', url: `/api/lists/${list.id}/items/import`, payload: { items: two, source: 'import' } })
    expect(await titles()).toEqual(['One', 'Two'])
  })

  it('matches on upstream id, so a rename is not mistaken for a new item', async () => {
    let upstream = [{ title: 'Working Title', externalRef: 'game:1' }]
    const adapter: SearchAdapter = {
      isAvailable: () => true,
      search: async () => [],
      expand: async () => ({ items: upstream }),
    }

    harness = appWith(adapter)
    const list = await buildList(harness)

    upstream = [{ title: 'Final Title', externalRef: 'game:1' }]

    expect(
      (await harness.app.inject({ method: 'POST', url: `/api/lists/${list.id}/refresh` })).json()
        .newItems,
    ).toEqual([])
  })

  it('falls back to matching on title for sources with no id', async () => {
    // Wikipedia events and Open Library works carry no stable id.
    let upstream = [{ title: 'WrestleMania (1985)' }]
    const adapter: SearchAdapter = {
      isAvailable: () => true,
      search: async () => [],
      expand: async () => ({ items: upstream }),
    }

    harness = appWith(adapter)
    const list = await buildList(harness)

    upstream = [{ title: 'wrestlemania (1985)  ' }, { title: 'SummerSlam (1988)' }]

    expect(
      (await harness.app.inject({ method: 'POST', url: `/api/lists/${list.id}/refresh` })).json()
        .newItems,
    ).toEqual([{ title: 'SummerSlam (1988)' }])
  })

  it('changes nothing by itself', async () => {
    // Applying automatically would put back everything the user pruned, which
    // makes pruning pointless. The caller decides what to add.
    let upstream = [{ title: 'One', externalRef: 'game:1' }]
    const adapter: SearchAdapter = {
      isAvailable: () => true,
      search: async () => [],
      expand: async () => ({ items: upstream }),
    }

    harness = appWith(adapter)
    const list = await buildList(harness)

    upstream = [
      { title: 'One', externalRef: 'game:1' },
      { title: 'Two', externalRef: 'game:2' },
    ]

    await harness.app.inject({ method: 'POST', url: `/api/lists/${list.id}/refresh` })

    const after = await harness.app.inject({ method: 'GET', url: `/api/lists/${list.id}` })
    expect(after.json().items).toHaveLength(1)
  })

  it('does not offer back an item the user deleted', async () => {
    // The promise that makes imperfect import filtering acceptable: prune what
    // you do not want and it stays pruned. Without this every rescan hands
    // back the entries you already removed.
    const upstream = [
      { title: 'The Show', externalRef: 'movie:1' },
      { title: 'Behind the Scenes', externalRef: 'movie:2' },
    ]

    harness = appWith(adapterYielding(upstream))
    const list = await buildList(harness)

    const items = (await harness.app.inject({ method: 'GET', url: `/api/lists/${list.id}` })).json()
      .items
    const unwanted = items.find((item: { title: string }) => item.title === 'Behind the Scenes')

    await harness.app.inject({
      method: 'DELETE',
      url: `/api/lists/${list.id}/items/${unwanted.id}`,
    })

    const refreshed = (
      await harness.app.inject({ method: 'POST', url: `/api/lists/${list.id}/refresh` })
    ).json()

    expect(refreshed.newItems).toEqual([])
    expect(refreshed.dismissedCount).toBe(1)
  })

  it('offers deleted items back when asked to', async () => {
    // The undo for deleting something by accident, and the way out when a
    // shared title suppressed more than it should have.
    const upstream = [{ title: 'Deleted By Mistake', externalRef: 'movie:1' }]

    harness = appWith(adapterYielding(upstream))
    const list = await buildList(harness)

    const items = (await harness.app.inject({ method: 'GET', url: `/api/lists/${list.id}` })).json()
      .items

    await harness.app.inject({
      method: 'DELETE',
      url: `/api/lists/${list.id}/items/${items[0].id}`,
    })

    const refreshed = (
      await harness.app.inject({
        method: 'POST',
        url: `/api/lists/${list.id}/refresh`,
        payload: { includeDismissed: true },
      })
    ).json()

    expect(refreshed.newItems).toEqual(upstream)
  })

  it('forgets a dismissal once the item is added back', async () => {
    // Otherwise restoring something would work once, and the next ordinary
    // rescan would hide it again.
    const upstream = [{ title: 'Restored', externalRef: 'movie:1' }]

    harness = appWith(adapterYielding(upstream))
    const list = await buildList(harness)

    const items = (await harness.app.inject({ method: 'GET', url: `/api/lists/${list.id}` })).json()
      .items

    await harness.app.inject({
      method: 'DELETE',
      url: `/api/lists/${list.id}/items/${items[0].id}`,
    })
    await harness.app.inject({
      method: 'POST',
      url: `/api/lists/${list.id}/items/import`,
      payload: { items: upstream },
    })

    // Back in the list, and no longer on the dismissed record.
    const refreshed = (
      await harness.app.inject({ method: 'POST', url: `/api/lists/${list.id}/refresh` })
    ).json()

    expect(refreshed.dismissedCount).toBe(0)
    expect(refreshed.newItems).toEqual([])
  })

  it('keeps the dismissal when the import fails: the next check still does not offer the deleted item back (BL-084)', async () => {
    const upstream = [{ title: 'Restored', externalRef: 'movie:1' }]

    harness = appWith(adapterYielding(upstream))
    const list = await buildList(harness)
    const items = (await harness.app.inject({ method: 'GET', url: `/api/lists/${list.id}` })).json().items
    await harness.app.inject({ method: 'DELETE', url: `/api/lists/${list.id}/items/${items[0].id}` })
    // The bulk insert throws for this title, as a database error half-way would.
    harness.db.run(sql.raw(`CREATE TRIGGER refuse_restored BEFORE INSERT ON list_items WHEN NEW.title = 'Restored' BEGIN SELECT RAISE(ABORT, 'refused'); END`))

    const failed = await harness.app.inject({ method: 'POST', url: `/api/lists/${list.id}/items/import`, payload: { items: upstream } })
    const refreshed = (await harness.app.inject({ method: 'POST', url: `/api/lists/${list.id}/refresh` })).json()

    expect(failed.statusCode).toBe(500)
    expect(refreshed.dismissedCount).toBe(1)
    expect(refreshed.newItems).toEqual([])
  })

  it('counts the dismissed items the same when the check is told to ignore them', async () => {
    const upstream = [{ title: 'Deleted By Mistake', externalRef: 'movie:1' }]

    harness = appWith(adapterYielding(upstream))
    const list = await buildList(harness)
    const items = (await harness.app.inject({ method: 'GET', url: `/api/lists/${list.id}` })).json().items
    await harness.app.inject({ method: 'DELETE', url: `/api/lists/${list.id}/items/${items[0].id}` })

    const refreshed = (await harness.app.inject({ method: 'POST', url: `/api/lists/${list.id}/refresh`, payload: { includeDismissed: true } })).json()

    expect(refreshed.newItems).toEqual(upstream)
    expect(refreshed.dismissedCount).toBe(1)
  })

  it('dismisses by title where the source has no id', async () => {
    const upstream = [{ title: 'UFC 1' }, { title: 'UFC 2' }]

    harness = appWith(adapterYielding(upstream))
    const list = await buildList(harness)

    const items = (await harness.app.inject({ method: 'GET', url: `/api/lists/${list.id}` })).json()
      .items
    const first = items.find((item: { title: string }) => item.title === 'UFC 1')

    await harness.app.inject({
      method: 'DELETE',
      url: `/api/lists/${list.id}/items/${first.id}`,
    })

    expect(
      (await harness.app.inject({ method: 'POST', url: `/api/lists/${list.id}/refresh` })).json()
        .newItems,
    ).toEqual([])
  })

  it('refuses a list that was made by hand', async () => {
    harness = appWith(adapterYielding([]))
    const manual = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/lists',
        payload: { title: 'By hand', mediaType: 'game' },
      })
    ).json()

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/lists/${manual.id}/refresh`,
    })

    expect(response.statusCode).toBe(409)
    expect(response.json()).toEqual({ code: 'refresh.handMadeList' })
  })

  it('404s for a list that does not exist', async () => {
    harness = appWith(adapterYielding([]))

    expect(
      (await harness.app.inject({ method: 'POST', url: '/api/lists/nope/refresh' })).statusCode,
    ).toBe(404)
  })
})

describe('canonical lists surfaced through search (task 7.4)', () => {
  let harness: TestApp

  const MANIFEST_URL =
    'https://raw.githubusercontent.com/gerharar/listulator/main/lists/index.json'
  const MCU_URL = 'https://raw.githubusercontent.com/gerharar/listulator/main/lists/mega/mcu.yaml'
  const MCU_YAML =
    'title: Marvel Cinematic Universe\ncategory: mega\nitems:\n  - { title: Iron Man, year: 2008 }\n'

  const MANIFEST = [
    { path: 'lists/mega/mcu.yaml', title: 'Marvel Cinematic Universe', category: 'mega' },
    { path: 'lists/book/lotr.yaml', title: 'The Lord of the Rings', category: 'book' },
  ]

  function mockGitHub(routes: Record<string, { body: string; status?: number }>) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const route = routes[url]
        if (!route) throw new Error(`unexpected fetch: ${url}`)
        return new Response(route.body, { status: route.status ?? 200 })
      }),
    )
  }

  /** `book` has a real always-available adapter (Open Library); `wrestling` here has none. */
  function appWithRegistry() {
    return createTestApp({
      mediaTypes: createMediaTypeRegistry([
        {
          key: 'mega',
          label: 'Mega',
          sortOrder: 10,
          defaultDurationMinutes: 120,
          // No adapter at all — proves a canonical match alone is enough.
        },
        {
          key: 'book',
          label: 'Books',
          sortOrder: 20,
          defaultDurationMinutes: 240,
          adapter: {
            isAvailable: () => true,
            search: async () => [{ externalRef: 'ol:OL1A', title: 'A Real Author' }],
            expand: async () => ({ items: [{ title: 'A Real Book' }] }),
          },
        },
      ]),
    })
  }

  beforeEach(() => {
    harness = appWithRegistry()
  })

  afterEach(async () => {
    await harness.cleanup()
    vi.unstubAllGlobals()
  })

  it('matches a canonical list title within the same category', async () => {
    mockGitHub({ [MANIFEST_URL]: { body: JSON.stringify(MANIFEST) } })

    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/mega/search?q=marvel',
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().sources).toEqual([
      {
        externalRef: 'canonical:lists/mega/mcu.yaml',
        title: 'Marvel Cinematic Universe',
        detail: 'Canonical list',
      },
    ])
  })

  it('is case-insensitive and matches a substring, not just an exact title', async () => {
    mockGitHub({ [MANIFEST_URL]: { body: JSON.stringify(MANIFEST) } })

    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/mega/search?q=MARVEL',
    })

    expect(response.json().sources).toHaveLength(1)
  })

  it('never matches a canonical list from a different category', async () => {
    mockGitHub({ [MANIFEST_URL]: { body: JSON.stringify(MANIFEST) } })

    // "lord" matches the LOTR manifest entry's title, but that entry is
    // category "book" — searching "book" (which has a real adapter) must not
    // pick it up.
    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/book/search?q=marvel',
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().sources).toEqual([{ externalRef: 'ol:OL1A', title: 'A Real Author' }])
  })

  it('works for a category with no adapter at all, where search would otherwise be unavailable', async () => {
    mockGitHub({ [MANIFEST_URL]: { body: JSON.stringify(MANIFEST) } })

    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/mega/search?q=marvel',
    })

    expect(response.statusCode).toBe(200)
  })

  it('still reports search.unavailable when neither the adapter nor a canonical match exists', async () => {
    mockGitHub({ [MANIFEST_URL]: { body: JSON.stringify(MANIFEST) } })

    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/mega/search?q=nothing-real',
    })

    expect(response.statusCode).toBe(409)
    expect(response.json()).toEqual({ code: 'search.unavailable', params: { category: 'Mega' } })
  })

  it("merges canonical matches alongside a real, available adapter's own results", async () => {
    mockGitHub({ [MANIFEST_URL]: { body: JSON.stringify(MANIFEST) } })

    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/book/search?q=lord',
    })

    expect(response.json().sources).toEqual([
      {
        externalRef: 'canonical:lists/book/lotr.yaml',
        title: 'The Lord of the Rings',
        detail: 'Canonical list',
      },
      { externalRef: 'ol:OL1A', title: 'A Real Author' },
    ])
  })

  it("degrades to the adapter's own results alone when the canonical repo is unreachable", async () => {
    mockGitHub({ [MANIFEST_URL]: { body: '404: Not Found', status: 404 } })

    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/book/search?q=lord',
    })

    expect(response.statusCode).toBe(200)
    expect(response.json().sources).toEqual([{ externalRef: 'ol:OL1A', title: 'A Real Author' }])
  })

  it('builds a list from a chosen canonical search result, recording a canonical: externalRef', async () => {
    mockGitHub({ [MCU_URL]: { body: MCU_YAML } })

    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/lists/from-source',
      payload: {
        mediaType: 'mega',
        externalRef: 'canonical:lists/mega/mcu.yaml',
        title: 'Marvel Cinematic Universe',
      },
    })

    expect(response.statusCode).toBe(201)
    expect(response.json()).toMatchObject({
      title: 'Marvel Cinematic Universe',
      mediaType: 'mega',
      source: 'canonical',
      externalRef: 'canonical:lists/mega/mcu.yaml',
    })

    const items = (
      await harness.app.inject({ method: 'GET', url: `/api/lists/${response.json().id}` })
    ).json().items
    expect(items).toMatchObject([{ title: 'Iron Man', year: 2008, source: 'import' }])
  })

  it('rejects a path-traversal attempt before any fetch happens', async () => {
    mockGitHub({}) // any call at all fails the test

    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/lists/from-source',
      payload: {
        mediaType: 'mega',
        externalRef: 'canonical:../../other-repo/main/x.yaml',
        title: 'X',
      },
    })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ code: 'list.fileInvalid' })
  })

  it('reports a parse error in the canonical file with a specific code, building nothing', async () => {
    mockGitHub({ [MCU_URL]: { body: 'title: X\ncategory: not-real\nitems: []\n' } })

    const response = await harness.app.inject({
      method: 'POST',
      url: '/api/lists/from-source',
      payload: { mediaType: 'mega', externalRef: 'canonical:lists/mega/mcu.yaml', title: 'X' },
    })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ code: 'list.unknownCategory', params: { key: 'not-real' } })
    expect((await harness.app.inject({ method: 'GET', url: '/api/lists' })).json()).toEqual([])
  })
})

describe('refresh support for synced canonical lists (task 7.5)', () => {
  let harness: TestApp

  const MCU_URL = 'https://raw.githubusercontent.com/gerharar/listulator/main/lists/mega/mcu.yaml'

  function mockGitHub(routes: Record<string, { body: string; status?: number }>) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const route = routes[url]
        if (!route) throw new Error(`unexpected fetch: ${url}`)
        return new Response(route.body, { status: route.status ?? 200 })
      }),
    )
  }

  async function syncMcu(bodyYaml: string) {
    mockGitHub({ [MCU_URL]: { body: bodyYaml } })

    const created = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/lists/from-source',
        payload: {
          mediaType: 'mega',
          externalRef: 'canonical:lists/mega/mcu.yaml',
          title: 'Marvel Cinematic Universe',
        },
      })
    ).json()

    return created
  }

  beforeEach(() => {
    harness = createTestApp({
      mediaTypes: createMediaTypeRegistry([
        // No adapter at all — proves refresh works from the canonical
        // externalRef alone, the same as search did in task 7.4.
        { key: 'mega', label: 'Mega', sortOrder: 10, defaultDurationMinutes: 120 },
      ]),
    })
  })

  afterEach(async () => {
    await harness.cleanup()
    vi.unstubAllGlobals()
  })

  it("counts a canonical result's items and reports the file's own status, without importing it", async () => {
    mockGitHub({
      [MCU_URL]: {
        body: 'title: MCU\ncategory: mega\nstatus: ongoing\nitems:\n  - { title: Iron Man }\n  - { title: Thor }\n',
      },
    })

    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/mega/expansion?externalRef=canonical:lists/mega/mcu.yaml',
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ itemCount: 2, status: 'ongoing' })
    expect((await harness.app.inject({ method: 'GET', url: '/api/lists' })).json()).toEqual([])
  })

  it('rejects a canonical path that is not a safe repo path', async () => {
    const response = await harness.app.inject({
      method: 'GET',
      url: '/api/media-types/mega/expansion?externalRef=canonical:../../etc/passwd',
    })

    expect(response.statusCode).toBe(400)
  })

  it('offers a new item that appeared upstream since import', async () => {
    const created = await syncMcu(
      'title: Marvel Cinematic Universe\ncategory: mega\nitems:\n  - { title: Iron Man, year: 2008 }\n',
    )

    mockGitHub({
      [MCU_URL]: {
        body:
          'title: Marvel Cinematic Universe\ncategory: mega\nitems:\n' +
          '  - { title: Iron Man, year: 2008 }\n' +
          '  - { title: The Incredible Hulk, year: 2008 }\n',
      },
    })

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/lists/${created.id}/refresh`,
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      newItems: [{ title: 'The Incredible Hulk', year: 2008 }],
      upstreamCount: 2,
      existingCount: 1,
    })
  })

  it('does not re-offer an item already imported, matched on title', async () => {
    const created = await syncMcu(
      'title: Marvel Cinematic Universe\ncategory: mega\nitems:\n  - { title: Iron Man, year: 2008 }\n',
    )

    mockGitHub({
      [MCU_URL]: {
        body: 'title: Marvel Cinematic Universe\ncategory: mega\nitems:\n  - { title: Iron Man, year: 2008 }\n',
      },
    })

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/lists/${created.id}/refresh`,
    })

    expect(response.json().newItems).toEqual([])
  })

  it('reports a parse error in the re-fetched file with a specific code, changing nothing', async () => {
    const created = await syncMcu(
      'title: Marvel Cinematic Universe\ncategory: mega\nitems:\n  - { title: Iron Man, year: 2008 }\n',
    )

    mockGitHub({ [MCU_URL]: { body: 'title: X\ncategory: not-real\nitems: []\n' } })

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/lists/${created.id}/refresh`,
    })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ code: 'list.unknownCategory', params: { key: 'not-real' } })
  })

  it('surfaces a 502 rather than degrading silently when the canonical repo is unreachable', async () => {
    const created = await syncMcu(
      'title: Marvel Cinematic Universe\ncategory: mega\nitems:\n  - { title: Iron Man, year: 2008 }\n',
    )

    mockGitHub({ [MCU_URL]: { body: '404: Not Found', status: 404 } })

    const response = await harness.app.inject({
      method: 'POST',
      url: `/api/lists/${created.id}/refresh`,
    })

    expect(response.statusCode).toBe(502)
  })
})

describe('GET /api/library/untracked (task 10.29)', () => {
  let harness: TestApp

  const MANIFEST_URL =
    'https://raw.githubusercontent.com/gerharar/listulator/main/lists/index.json'
  const MANIFEST = [
    { path: 'lists/mega/mcu.yaml', title: 'MCU', category: 'mega', description: 'Every film.', status: 'complete', itemCount: 23 },
    { path: 'lists/book/lotr.yaml', title: 'The Lord of the Rings', category: 'book', itemCount: 3 },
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
    harness = createTestApp({
      // No mma category: a library entry the app cannot add is never offered.
      mediaTypes: createMediaTypeRegistry([
        { key: 'mega', label: 'Mega', sortOrder: 10, defaultDurationMinutes: 120 },
        { key: 'book', label: 'Books', sortOrder: 20, defaultDurationMinutes: 240 },
      ]),
    })
  })

  afterEach(async () => {
    await harness.cleanup()
    vi.unstubAllGlobals()
  })

  const get = () => harness.app.inject({ method: 'GET', url: '/api/library/untracked' })

  it('offers every library list the app can add, with what the picker shows', async () => {
    mockManifest()

    const body = (await get()).json()

    expect(body.reachable).toBe(true)
    expect(body.entries).toEqual([
      {
        externalRef: 'canonical:lists/mega/mcu.yaml',
        title: 'MCU',
        category: 'mega',
        description: 'Every film.',
        status: 'complete',
        itemCount: 23,
      },
      { externalRef: 'canonical:lists/book/lotr.yaml', title: 'The Lord of the Rings', category: 'book', itemCount: 3 },
    ])
  })

  it('never offers a canonical list the user already tracks, identified by its ref', async () => {
    mockManifest()
    await harness.app.ready()
    const userId = harness.db.select().from(users).get()!.id
    await createStoredList(harness.db, userId, {
      title: 'Renamed by the user',
      mediaType: 'mega',
      source: 'canonical',
      externalRef: 'canonical:lists/mega/mcu.yaml',
    })

    const refs = (await get()).json().entries.map((entry: { externalRef: string }) => entry.externalRef)

    expect(refs).toEqual(['canonical:lists/book/lotr.yaml'])
  })

  it('says the library could not be reached, rather than that there is nothing', async () => {
    mockManifest('404: Not Found', 404)

    expect((await get()).json()).toEqual({ entries: [], reachable: false })
  })

  it('offers an entry from an older index that has no item count', async () => {
    mockManifest([{ path: 'lists/book/lotr.yaml', title: 'LOTR', category: 'book' }])

    expect((await get()).json().entries).toEqual([
      { externalRef: 'canonical:lists/book/lotr.yaml', title: 'LOTR', category: 'book' },
    ])
  })
})


describe('GET /api/library (H-020, 36.2)', () => {
  let harness: TestApp

  const MANIFEST_URL = 'https://raw.githubusercontent.com/gerharar/listulator/main/lists/index.json'
  const MANIFEST = [
    { path: 'lists/mega/mcu.yaml', title: 'MCU', category: 'mega', description: 'Every film.', status: 'complete', itemCount: 23, totalMinutes: 3_000, minutesEstimated: true },
    { path: 'lists/book/lotr.yaml', title: 'The Lord of the Rings', category: 'book', itemCount: 3 },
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
    harness = createTestApp({
      // No mma category: a library entry the app cannot add is never listed.
      mediaTypes: createMediaTypeRegistry([
        { key: 'mega', label: 'Mega', sortOrder: 10, defaultDurationMinutes: 120 },
        { key: 'book', label: 'Books', sortOrder: 20, defaultDurationMinutes: 240 },
      ]),
    })
  })

  afterEach(async () => {
    await harness.cleanup()
    vi.unstubAllGlobals()
  })

  const get = () => harness.app.inject({ method: 'GET', url: '/api/library' })

  it('lists every library list the app can add, with the time the index gave', async () => {
    mockManifest()

    const body = (await get()).json()

    expect(body.reachable).toBe(true)
    expect(body.entries).toEqual([
      {
        externalRef: 'canonical:lists/mega/mcu.yaml',
        title: 'MCU',
        category: 'mega',
        status: 'complete',
        itemCount: 23,
        totalMinutes: 3_000,
        minutesEstimated: true,
        tracked: false,
      },
      { externalRef: 'canonical:lists/book/lotr.yaml', title: 'The Lord of the Rings', category: 'book', itemCount: 3, tracked: false },
    ])
  })

  it('keeps a canonical list the user already tracks, flagged, identified by its ref', async () => {
    mockManifest()
    await harness.app.ready()
    const userId = harness.db.select().from(users).get()!.id
    const mine = await createStoredList(harness.db, userId, {
      title: 'Renamed by the user',
      mediaType: 'mega',
      source: 'canonical',
      externalRef: 'canonical:lists/mega/mcu.yaml',
    })

    const entries = (await get()).json().entries as { externalRef: string; tracked: boolean; trackedListId?: string }[]

    expect(entries.map((entry) => [entry.externalRef, entry.tracked, entry.trackedListId])).toEqual([
      ['canonical:lists/mega/mcu.yaml', true, mine.id],
      ['canonical:lists/book/lotr.yaml', false, undefined],
    ])
  })

  it('says the library could not be reached, rather than that there is nothing', async () => {
    mockManifest('404: Not Found', 404)

    expect((await get()).json()).toEqual({ entries: [], reachable: false })
  })
})

/**
 * A hostile list file is refused whole and nothing is made (security review, Phase 19, SR-019). `minutes: .nan` used to end as a
 * 500 carrying the database's own error; `.inf` and negative numbers were stored and broke the list's totals.
 */
describe('a hostile list file is refused before anything is made', () => {
  let harness: TestApp

  beforeEach(() => {
    harness = createTestApp()
  })

  afterEach(async () => {
    await harness.cleanup()
  })

  const fromFile = (yaml: string) => harness.app.inject({ method: 'POST', url: '/api/lists/from-file', payload: { yaml } })
  const file = (item: string) => `title: T\ncategory: movie\nitems:\n  - title: A\n${item}\n`

  it.each([
    ['minutes of .nan (it was a 500)', file('    minutes: .nan'), /"minutes" must be a whole number/],
    ['minutes of .inf', file('    minutes: .inf'), /"minutes" must be a whole number/],
    ['negative minutes', file('    minutes: -5'), /"minutes" must be a whole number/],
    ['minutes of 1e308', file('    minutes: 1e308'), /"minutes" must be a whole number/],
    ['a year of 1e308', file('    year: 1e308'), /"year" must be a whole number/],
    ['200,000 items', `title: T\ncategory: movie\nitems:\n${'  - title: i\n'.repeat(200_000)}`, /200000 items/],
    ['a 5 MB title', file('').replace('title: A', `title: ${'x'.repeat(5_000_000)}`), /over 4 MiB|over 255 characters/],
    ['a right-to-left override', file('    group: "Safe\\u202Etxt.exe"'), /direction-changing/],
    ['a NUL in the notes', file('    notes: "a\\u0000b"'), /control character/],
  ])('answers 400 for %s, with the field named, and creates no list', async (_name, yaml, expected) => {
    const response = await fromFile(yaml)

    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({ code: 'list.fileInvalid' })
    expect(response.json().params.detail).toMatch(expected)
    expect((await harness.app.inject({ method: 'GET', url: '/api/lists' })).json()).toEqual([])
  })

  it('still creates an ordinary list', async () => {
    expect((await fromFile(file('    minutes: 99999\n    year: 1605'))).statusCode).toBe(201)
  })
})

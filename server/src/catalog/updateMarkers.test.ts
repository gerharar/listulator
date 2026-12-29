import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp, type TestApp } from '../testing/harness.js'

/** Update markers (10.17): what arrived with the last sync, and Mark all seen. */
describe('update markers', () => {
  let harness: TestApp

  beforeEach(() => {
    harness = createTestApp()
  })

  afterEach(async () => {
    await harness.cleanup()
  })

  const send = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
    harness.app.inject({ method, url: `/api${url}`, ...(payload ? { payload: payload as object } : {}) })

  const makeList = async (title = 'Show') =>
    (await send('POST', '/lists', { title, mediaType: 'tv' })).json()

  const importItems = (listId: string, titles: string[], extra: object = {}) =>
    send('POST', `/lists/${listId}/items/import`, {
      items: titles.map((title) => ({ title })),
      ...extra,
    })

  const detail = async (listId: string) => (await send('GET', `/lists/${listId}`)).json()

  it('flags items brought in by a refresh, and only those', async () => {
    const list = await makeList()
    await importItems(list.id, ['Old one'])
    await importItems(list.id, ['New one', 'New two'], { arrived: true })

    const { items, stats } = await detail(list.id)

    expect(items.map((i: { title: string; isNew: boolean }) => [i.title, i.isNew])).toEqual([
      ['Old one', false],
      ['New one', true],
      ['New two', true],
    ])
    expect(stats.newItems).toBe(2)
  })

  it('does not flag hand-added items or ordinary imports', async () => {
    const list = await makeList()
    await send('POST', `/lists/${list.id}/items`, { title: 'By hand', timeToConsumeMinutes: 30 })
    await importItems(list.id, ['Imported'])

    const { items, stats } = await detail(list.id)

    expect(items.every((i: { isNew: boolean }) => i.isNew === false)).toBe(true)
    expect(stats.newItems).toBe(0)
  })

  it('reports each list its own new count in the overview', async () => {
    const a = await makeList('A')
    const b = await makeList('B')
    await importItems(a.id, ['x', 'y', 'z'], { arrived: true })
    await importItems(b.id, ['q'])

    const overview: { id: string; stats: { newItems: number } }[] = (await send('GET', '/lists')).json()

    expect(overview.find((l) => l.id === a.id)?.stats.newItems).toBe(3)
    expect(overview.find((l) => l.id === b.id)?.stats.newItems).toBe(0)
  })

  describe('seen on screen (H-062): only the items named', () => {
    const seen = (listId: string, itemIds: string[]) => send('POST', `/lists/${listId}/seen`, { itemIds })
    const newOnes = async (listId: string) =>
      (await detail(listId)).items.filter((i: { isNew: boolean }) => i.isNew).map((i: { title: string }) => i.title)

    it('clears the markers of the named items and says how many it cleared', async () => {
      const list = await makeList()
      const created = (await importItems(list.id, ['x', 'y', 'z'], { arrived: true })).json()

      const response = await seen(list.id, [created[0].id, created[2].id])

      expect(response.statusCode).toBe(200)
      expect(response.json()).toEqual({ cleared: 2 })
      expect(await newOnes(list.id)).toEqual(['y'])
      expect((await seen(list.id, [created[0].id])).json()).toEqual({ cleared: 0 })
    })

    it('leaves another list’s items alone, whatever ids are sent', async () => {
      const a = await makeList('A')
      const b = await makeList('B')
      const [other] = (await importItems(b.id, ['y'], { arrived: true })).json()

      expect((await seen(a.id, [other.id])).json()).toEqual({ cleared: 0 })
      expect(await newOnes(b.id)).toEqual(['y'])
    })

    it('needs the ids, and is 404 for a list that does not exist', async () => {
      const list = await makeList()

      expect((await send('POST', `/lists/${list.id}/seen`)).statusCode).toBe(400)
      expect((await seen('nope', ['x'])).statusCode).toBe(404)
    })

    it('a tick clears the marker at once, one item or many, and undoing the tick does not bring it back', async () => {
      const list = await makeList()
      const created = (await importItems(list.id, ['x', 'y', 'z'], { arrived: true })).json()

      await send('PUT', `/lists/${list.id}/items/${created[0].id}/consumed`, { consumed: true })
      await send('PUT', `/lists/${list.id}/consumed`, { itemIds: [created[1].id], consumed: true })
      expect(await newOnes(list.id)).toEqual(['z'])

      await send('PUT', `/lists/${list.id}/items/${created[0].id}/consumed`, { consumed: false })
      await send('PUT', `/lists/${list.id}/consumed`, { itemIds: [created[1].id], consumed: false })
      expect(await newOnes(list.id)).toEqual(['z'])
    })
  })

  it('brings the marker back when a removed new item is restored', async () => {
    const list = await makeList()
    const [created] = (await importItems(list.id, ['x'], { arrived: true })).json()

    const deleted = await send('DELETE', `/lists/${list.id}/items/${created.id}`)
    await send('POST', `/lists/${list.id}/items/restore`, deleted.json().restore)

    expect((await detail(list.id)).items[0].isNew).toBe(true)
  })
})

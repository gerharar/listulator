// @vitest-environment jsdom
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { copy } from '../../locale/index.js'
import type { ListItem, MediaListDetail } from '../../lib/api.js'
import type { NewItemInput } from './AddItemForm.js'
import { useItemActions } from './useItemActions.js'

const { showToast, announce, setConsumed, addItem, deleteItem, restoreItem, saveAddTags, store } = vi.hoisted(() => ({
  showToast: vi.fn(),
  announce: vi.fn(),
  setConsumed: vi.fn(),
  addItem: vi.fn(),
  deleteItem: vi.fn(),
  restoreItem: vi.fn(),
  saveAddTags: vi.fn(),
  store: { tag: 'store' },
}))

vi.mock('../../lib/api.js', () => ({ api: { setConsumed, addItem, deleteItem, restoreItem } }))
vi.mock('../../lib/preferences/store.js', () => ({ getPreferencesStore: () => store }))
vi.mock('./collapse.js', () => ({ saveAddTags }))
vi.mock('../../components/quantum/Toast/Toast.js', () => ({ useToast: () => ({ showToast, hideToast: vi.fn() }) }))
vi.mock('../../components/quantum/LiveRegion/LiveRegion.js', () => ({ useLiveRegion: () => ({ announce }) }))

const actions = copy.quantum.list.itemActions

function item(id: string, extra: Partial<ListItem> = {}): ListItem {
  return { id, title: `Title ${id}`, group: null, consumedAt: null, ...extra } as unknown as ListItem
}

/** The hook as ListView uses it (BL-070 slice 2), over real item state so the tests read what is left on screen. */
function setup(initial: ListItem[], { fresh = initial }: { fresh?: ListItem[] } = {}) {
  const setError = vi.fn()
  const setPopover = vi.fn()
  const refresh = vi.fn(async () => ({ items: fresh }) as unknown as MediaListDetail)
  const openGroup = vi.fn()
  const reveal = vi.fn()
  const view = renderHook(() => {
    const [items, setItems] = useState<ListItem[]>(initial)
    const handlers = useItemActions({ listId: 'L1', items, setItems, setError, setPopover, refresh, openGroup, reveal, defaultMinutes: 30 })

    return { items, ...handlers }
  })

  return { ...view, setError, setPopover, refresh, openGroup, reveal }
}

beforeEach(() => {
  for (const mock of [showToast, announce, setConsumed, addItem, deleteItem, restoreItem, saveAddTags]) mock.mockReset()
})

describe('toggleItem', () => {
  it('marks an open item done at once and saves it', async () => {
    const { result, setError } = setup([item('a'), item('b')])
    setConsumed.mockResolvedValueOnce(undefined)
    await act(() => result.current.toggleItem(result.current.items[0]!))

    expect(setConsumed).toHaveBeenCalledWith('L1', 'a', true)
    expect(result.current.items[0]!.consumedAt).toEqual(expect.any(String))
    expect(result.current.items[1]!.consumedAt).toBeNull()
    expect(setError).toHaveBeenCalledWith(null)
  })

  it('marks a done item not done', async () => {
    const { result } = setup([item('a', { consumedAt: '2026-01-01T00:00:00.000Z' })])
    setConsumed.mockResolvedValueOnce(undefined)
    await act(() => result.current.toggleItem(result.current.items[0]!))

    expect(setConsumed).toHaveBeenCalledWith('L1', 'a', false)
    expect(result.current.items[0]!.consumedAt).toBeNull()
  })

  it('a failed save puts back this item only and says so, leaving rows that changed since alone', async () => {
    const { result, setError } = setup([item('a'), item('b')])
    let fail: (cause: Error) => void = () => undefined
    setConsumed.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
    let run: Promise<void> = Promise.resolve()
    act(() => {
      run = result.current.toggleItem(result.current.items[0]!)
    })
    expect(result.current.items[0]!.consumedAt).not.toBeNull()

    // Another row ticked while the save was out: the rollback must not undo it.
    setConsumed.mockResolvedValueOnce(undefined)
    await act(() => result.current.toggleItem(result.current.items[1]!))
    await act(async () => {
      fail(new Error('offline'))
      await run
    })

    expect(result.current.items[0]!.consumedAt).toBeNull()
    expect(result.current.items[1]!.consumedAt).not.toBeNull()
    expect(setError).toHaveBeenLastCalledWith(copy.quantum.list.saveFailed)
  })
})

describe('addItem', () => {
  it('saves the typed minutes as known, the group as given, and announces it', async () => {
    const placed = item('new', { group: 'Season 2' })
    const { result, refresh, openGroup, reveal } = setup([], { fresh: [placed] })
    addItem.mockResolvedValueOnce({ id: 'new' })
    await act(() => result.current.addItem({ title: 'Pilot', minutes: 45, group: 'Season 2' } as NewItemInput))

    expect(addItem).toHaveBeenCalledWith('L1', { title: 'Pilot', timeToConsumeMinutes: 45, timeToConsumeIsEstimated: false, group: 'Season 2' })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(openGroup).toHaveBeenCalledWith('Season 2')
    expect(reveal).toHaveBeenCalledWith('new')
    expect(announce).toHaveBeenCalledWith(actions.added('Pilot', 'Season 2'))
  })

  it('without minutes it uses the category default, flagged as an estimate; no group is null', async () => {
    const { result, openGroup } = setup([], { fresh: [item('new')] })
    addItem.mockResolvedValueOnce({ id: 'new' })
    await act(() => result.current.addItem({ title: 'Pilot', minutes: null, group: '' } as NewItemInput))

    expect(addItem).toHaveBeenCalledWith('L1', { title: 'Pilot', timeToConsumeMinutes: 30, timeToConsumeIsEstimated: true, group: null })
    expect(openGroup).not.toHaveBeenCalled()
    expect(announce).toHaveBeenCalledWith(actions.added('Pilot', null))
  })

  it('sends the year, and the tags, which the next item then starts with', async () => {
    const { result } = setup([], { fresh: [item('new')] })
    addItem.mockResolvedValueOnce({ id: 'new' })
    await act(() =>
      result.current.addItem({ title: 'Pilot', minutes: 45, group: '', year: { year: 1999, yearUnk: 1 }, tags: ['xbox'] } as NewItemInput),
    )

    expect(addItem).toHaveBeenCalledWith('L1', expect.objectContaining({ year: 1999, yearUnk: 1, tags: ['xbox'] }))
    expect(saveAddTags).toHaveBeenCalledWith(store, 'L1', ['xbox'])
  })

  it('a refused add rejects, so the form can say why, and reveals nothing', async () => {
    const { result, reveal, refresh } = setup([])
    addItem.mockRejectedValueOnce(new Error('too long'))

    await expect(act(() => result.current.addItem({ title: 'Pilot', minutes: 45, group: '' } as NewItemInput))).rejects.toThrow('too long')
    expect(refresh).not.toHaveBeenCalled()
    expect(reveal).not.toHaveBeenCalled()
  })
})

describe('removeItem', () => {
  it('takes the row out at once, closes its popover, and offers Undo in a toast', async () => {
    const { result, setError, setPopover } = setup([item('a'), item('b'), item('c')])
    deleteItem.mockResolvedValueOnce({ restore: 'token' })
    await act(() => result.current.removeItem(result.current.items[1]!))

    expect(deleteItem).toHaveBeenCalledWith('L1', 'b')
    expect(result.current.items.map((entry) => entry.id)).toEqual(['a', 'c'])
    expect(setError).toHaveBeenCalledWith(null)
    expect(setPopover).toHaveBeenCalledWith(null)
    expect(showToast).toHaveBeenCalledWith({ text: actions.removed('Title b'), actionLabel: actions.undo, onAction: expect.any(Function) })
  })

  it('a refused delete puts the row back where it was and says which one', async () => {
    const { result, setError } = setup([item('a'), item('b'), item('c')])
    deleteItem.mockRejectedValueOnce(new Error('offline'))
    await act(() => result.current.removeItem(result.current.items[1]!))

    expect(result.current.items.map((entry) => entry.id)).toEqual(['a', 'b', 'c'])
    expect(setError).toHaveBeenLastCalledWith(actions.removeFailed('Title b'))
    expect(showToast).not.toHaveBeenCalled()
  })

  it('Undo restores it on the server, reads the list again, opens its group, reveals it and announces it', async () => {
    const gone = item('b', { group: 'Season 1' })
    const { result, refresh, openGroup, reveal } = setup([item('a'), gone], { fresh: [item('a'), gone] })
    deleteItem.mockResolvedValueOnce({ restore: 'token' })
    await act(() => result.current.removeItem(gone))
    restoreItem.mockResolvedValueOnce(undefined)
    await act(async () => {
      showToast.mock.calls[0]![0].onAction()
      await vi.waitFor(() => expect(announce).toHaveBeenCalled())
    })

    expect(restoreItem).toHaveBeenCalledWith('L1', { restore: 'token' })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(openGroup).toHaveBeenCalledWith('Season 1')
    expect(reveal).toHaveBeenCalledWith('b')
    expect(announce).toHaveBeenCalledWith(actions.restored('Title b'))
  })

  it('a failed Undo says so and reveals nothing', async () => {
    const { result, setError, reveal } = setup([item('a'), item('b')])
    deleteItem.mockResolvedValueOnce({ restore: 'token' })
    await act(() => result.current.removeItem(result.current.items[1]!))
    restoreItem.mockRejectedValueOnce(new Error('gone'))
    await act(async () => {
      showToast.mock.calls[0]![0].onAction()
      await vi.waitFor(() => expect(setError).toHaveBeenLastCalledWith(actions.undoFailed))
    })

    expect(reveal).not.toHaveBeenCalled()
  })
})

// @vitest-environment jsdom
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { copy } from '../../locale/index.js'
import type { ListGroup, ListItem, MediaListDetail } from '../../lib/api.js'
import { useGroupActions } from './useGroupActions.js'

const mocks = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(
      message: string,
      readonly status: number,
      readonly code?: string,
    ) {
      super(message)
    }
  }

  return {
    ApiError,
    showToast: vi.fn(),
    announce: vi.fn(),
    saved: new Map<string, string>(),
    api: {
      setConsumedMany: vi.fn(),
      restoreConsumed: vi.fn(),
      createGroup: vi.fn(),
      deleteGroup: vi.fn(),
      restoreGroup: vi.fn(),
      renameGroup: vi.fn(),
    },
  }
})
const { ApiError, showToast, announce, saved, api } = mocks

vi.mock('../../lib/api.js', () => ({ ApiError: mocks.ApiError, api: mocks.api }))
vi.mock('../../lib/preferences/store.js', () => ({
  getPreferencesStore: () => ({
    get: async (key: string) => mocks.saved.get(key),
    set: async (key: string, value: string) => void mocks.saved.set(key, value),
  }),
  listPreferenceKey: (listId: string, key: string) => `list:${listId}:${key}`,
}))
vi.mock('../../components/quantum/Toast/Toast.js', () => ({ useToast: () => ({ showToast: mocks.showToast, hideToast: vi.fn() }) }))
vi.mock('../../components/quantum/LiveRegion/LiveRegion.js', () => ({ useLiveRegion: () => ({ announce: mocks.announce }) }))

const actions = copy.quantum.list.itemActions
const DONE = '2026-01-01T00:00:00.000Z'

function item(id: string, group: string | null, consumedAt: string | null = null): ListItem {
  return { id, title: `Title ${id}`, group, consumedAt } as unknown as ListItem
}

function group(id: string, name: string): ListGroup {
  return { id, name } as unknown as ListGroup
}

interface Start {
  items?: ListItem[]
  groups?: ListGroup[]
  collapsed?: string[]
  textFolds?: [string, boolean][]
  filtering?: boolean
}

/** The hook as ListView uses it (BL-070 slice 3), over real item, group and fold state so the tests read what is left on screen. */
function setup({ items = [], groups = [], collapsed = [], textFolds = [], filtering = false }: Start = {}) {
  const setError = vi.fn()
  const setGroupDelete = vi.fn()
  const refresh = vi.fn(async () => ({}) as unknown as MediaListDetail)
  const reveal = vi.fn()
  const pulse = vi.fn()
  if (collapsed.length > 0) saved.set('list:L1:collapsed', JSON.stringify(collapsed))
  const view = renderHook(() => {
    const [currentItems, setItems] = useState<ListItem[]>(items)
    const [currentGroups, setGroups] = useState<ListGroup[]>(groups)
    const [folded, setCollapsed] = useState<ReadonlySet<string>>(new Set(collapsed))
    const [folds, setTextFolds] = useState<ReadonlyMap<string, boolean>>(new Map(textFolds))
    const handlers = useGroupActions({
      listId: 'L1',
      items: currentItems,
      groups: currentGroups,
      setItems,
      setGroups,
      setError,
      setGroupDelete,
      refresh,
      reveal,
      pulse,
      filtering,
      setCollapsed,
      setTextFolds,
    })

    return { items: currentItems, groups: currentGroups, collapsed: folded, setCollapsed, textFolds: folds, ...handlers }
  })

  return { ...view, setError, setGroupDelete, refresh, reveal, pulse }
}

const ids = (rows: readonly { id: string }[]) => rows.map((row) => row.id)
/** The folds as saved, in any order. */
const savedFolds = () => (JSON.parse(saved.get('list:L1:collapsed') ?? '[]') as string[]).sort()

beforeEach(() => {
  for (const mock of [showToast, announce, ...Object.values(api)]) mock.mockReset()
  saved.clear()
})

describe('setShownDone (the box on a group head)', () => {
  const start = () => ({ items: [item('a', 'G'), item('b', 'G', DONE), item('c', 'G')] })

  it('marks the shown items that are not done, all at once, and saves every shown id', async () => {
    const { result, setError } = setup(start())
    api.setConsumedMany.mockResolvedValueOnce({ restore: { items: [{ id: 'a', consumedAt: null }, { id: 'c', consumedAt: null }] } })
    await act(() => result.current.setShownDone(result.current.items, true))

    expect(api.setConsumedMany).toHaveBeenCalledWith('L1', ['a', 'b', 'c'], true)
    expect(result.current.items.map((entry) => entry.consumedAt !== null)).toEqual([true, true, true])
    expect(result.current.items[1]!.consumedAt).toBe(DONE)
    expect(setError).toHaveBeenCalledWith(null)
  })

  it('says how many the server changed, with its Undo', async () => {
    const { result } = setup({ ...start(), filtering: true })
    api.setConsumedMany.mockResolvedValueOnce({ restore: { items: [{ id: 'a', consumedAt: null }, { id: 'c', consumedAt: null }] } })
    await act(() => result.current.setShownDone(result.current.items, true))

    expect(showToast).toHaveBeenCalledWith({ text: actions.groupMarkedDone(2, true), actionLabel: actions.undo, onAction: expect.any(Function) })
  })

  it('marking not done counts and words it the other way round', async () => {
    const { result } = setup(start())
    api.setConsumedMany.mockResolvedValueOnce({ restore: { items: [{ id: 'b', consumedAt: DONE }] } })
    await act(() => result.current.setShownDone(result.current.items, false))

    expect(result.current.items.map((entry) => entry.consumedAt)).toEqual([null, null, null])
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ text: actions.groupMarkedNotDone(1, false) }))
  })

  it('does nothing, and asks nothing of the server, when every shown item is already so', async () => {
    const { result } = setup({ items: [item('b', 'G', DONE)] })
    await act(() => result.current.setShownDone(result.current.items, true))

    expect(api.setConsumedMany).not.toHaveBeenCalled()
    expect(showToast).not.toHaveBeenCalled()
  })

  it('says nothing when the server changed nothing', async () => {
    const { result } = setup(start())
    api.setConsumedMany.mockResolvedValueOnce({ restore: { items: [] } })
    await act(() => result.current.setShownDone(result.current.items, true))

    expect(showToast).not.toHaveBeenCalled()
  })

  it('Undo puts each item back as it was, its done date included, and says so', async () => {
    const { result } = setup(start())
    api.setConsumedMany.mockResolvedValueOnce({ restore: { items: [{ id: 'a', consumedAt: null }, { id: 'c', consumedAt: null }] } })
    await act(() => result.current.setShownDone(result.current.items, true))
    api.restoreConsumed.mockResolvedValueOnce(undefined)
    await act(async () => {
      showToast.mock.calls[0]![0].onAction()
      await vi.waitFor(() => expect(showToast).toHaveBeenCalledTimes(2))
    })

    expect(api.restoreConsumed).toHaveBeenCalledWith('L1', { items: [{ id: 'a', consumedAt: null }, { id: 'c', consumedAt: null }] })
    expect(result.current.items.map((entry) => entry.consumedAt)).toEqual([null, DONE, null])
    expect(showToast).toHaveBeenLastCalledWith({ text: actions.groupMarkUndone(2) })
  })

  it('a failed save puts back only what it changed, says so, and reads the list again', async () => {
    const { result, setError, refresh } = setup(start())
    api.setConsumedMany.mockRejectedValueOnce(new Error('offline'))
    await act(() => result.current.setShownDone(result.current.items, true))

    expect(result.current.items.map((entry) => entry.consumedAt)).toEqual([null, DONE, null])
    expect(setError).toHaveBeenLastCalledWith(copy.quantum.list.saveFailed)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('if that read fails too, the rows put back stay and nothing throws', async () => {
    const { result, refresh } = setup(start())
    api.setConsumedMany.mockRejectedValueOnce(new Error('offline'))
    refresh.mockRejectedValueOnce(new Error('offline'))
    await act(() => result.current.setShownDone(result.current.items, true))

    expect(result.current.items.map((entry) => entry.consumedAt)).toEqual([null, DONE, null])
  })

  it('a failed Undo says so', async () => {
    const { result, setError } = setup(start())
    api.setConsumedMany.mockResolvedValueOnce({ restore: { items: [{ id: 'a', consumedAt: null }] } })
    await act(() => result.current.setShownDone(result.current.items, true))
    api.restoreConsumed.mockRejectedValueOnce(new Error('gone'))
    await act(async () => {
      showToast.mock.calls[0]![0].onAction()
      await vi.waitFor(() => expect(setError).toHaveBeenLastCalledWith(actions.undoFailed))
    })
  })
})

describe('createGroup', () => {
  it('adds an empty group, reads the list again, reveals it and names it in the live region', async () => {
    const { result, refresh, reveal } = setup()
    api.createGroup.mockResolvedValueOnce({ id: 'g9', name: 'Specials' })
    await act(() => result.current.createGroup('Specials'))

    expect(api.createGroup).toHaveBeenCalledWith('L1', 'Specials')
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(reveal).toHaveBeenCalledWith('g9')
    expect(announce).toHaveBeenCalledWith(actions.groupCreated('Specials'))
  })

  it('a refused create rejects, so the band can say why', async () => {
    const { result, reveal } = setup()
    api.createGroup.mockRejectedValueOnce(new Error('taken'))

    await expect(act(() => result.current.createGroup('Specials'))).rejects.toThrow('taken')
    expect(reveal).not.toHaveBeenCalled()
  })
})

describe('removeGroup (an empty one)', () => {
  const start = () => ({ groups: [group('g1', 'One'), group('g2', 'Two'), group('g3', 'Three')] })

  it('takes the group out at once and offers Undo', async () => {
    const { result, setError } = setup(start())
    api.deleteGroup.mockResolvedValueOnce({ restore: 'token' })
    await act(() => result.current.removeGroup(result.current.groups[1]!))

    expect(api.deleteGroup).toHaveBeenCalledWith('L1', 'g2')
    expect(ids(result.current.groups)).toEqual(['g1', 'g3'])
    expect(setError).toHaveBeenCalledWith(null)
    expect(showToast).toHaveBeenCalledWith({ text: actions.groupRemoved('Two'), actionLabel: actions.undo, onAction: expect.any(Function) })
  })

  it('a refused delete puts the group back where it was and says which', async () => {
    const { result, setError } = setup(start())
    api.deleteGroup.mockRejectedValueOnce(new Error('offline'))
    await act(() => result.current.removeGroup(result.current.groups[1]!))

    expect(ids(result.current.groups)).toEqual(['g1', 'g2', 'g3'])
    expect(setError).toHaveBeenLastCalledWith(actions.groupRemoveFailed('Two'))
    expect(showToast).not.toHaveBeenCalled()
  })

  it('Undo restores it, reads the list again, reveals it and announces it', async () => {
    const { result, refresh, reveal } = setup(start())
    api.deleteGroup.mockResolvedValueOnce({ restore: 'token' })
    await act(() => result.current.removeGroup(result.current.groups[1]!))
    api.restoreGroup.mockResolvedValueOnce(undefined)
    await act(async () => {
      showToast.mock.calls[0]![0].onAction()
      await vi.waitFor(() => expect(announce).toHaveBeenCalled())
    })

    expect(api.restoreGroup).toHaveBeenCalledWith('L1', { restore: 'token' })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(reveal).toHaveBeenCalledWith('g2')
    expect(announce).toHaveBeenCalledWith(actions.groupRestored('Two'))
  })

  it('a failed Undo says so and reveals nothing', async () => {
    const { result, setError, reveal } = setup(start())
    api.deleteGroup.mockResolvedValueOnce({ restore: 'token' })
    await act(() => result.current.removeGroup(result.current.groups[1]!))
    api.restoreGroup.mockRejectedValueOnce(new Error('gone'))
    await act(async () => {
      showToast.mock.calls[0]![0].onAction()
      await vi.waitFor(() => expect(setError).toHaveBeenLastCalledWith(actions.undoFailed))
    })

    expect(reveal).not.toHaveBeenCalled()
  })
})

describe('removeGroupWithItems', () => {
  const start = () => ({
    groups: [group('g1', 'One'), group('g2', 'Two')],
    items: [item('a', 'One'), item('b', 'Two'), item('c', 'Two'), item('d', null)],
  })

  it('closes the confirmation, and the group and its items go at once, with Undo and the count', async () => {
    const { result, setGroupDelete, setError } = setup(start())
    api.deleteGroup.mockResolvedValueOnce({ restore: 'token' })
    await act(() => result.current.removeGroupWithItems(result.current.groups[1]!))

    expect(api.deleteGroup).toHaveBeenCalledWith('L1', 'g2', { withItems: true })
    expect(setGroupDelete).toHaveBeenCalledWith(null)
    expect(setError).toHaveBeenCalledWith(null)
    expect(ids(result.current.groups)).toEqual(['g1'])
    expect(ids(result.current.items)).toEqual(['a', 'd'])
    expect(showToast).toHaveBeenCalledWith({
      text: actions.groupRemovedWithItems('Two', 2),
      actionLabel: actions.undo,
      onAction: expect.any(Function),
    })
  })

  it('a refused delete brings the group and its items back where they were', async () => {
    const { result, setError } = setup(start())
    api.deleteGroup.mockRejectedValueOnce(new Error('offline'))
    await act(() => result.current.removeGroupWithItems(result.current.groups[0]!))

    expect(ids(result.current.groups)).toEqual(['g1', 'g2'])
    expect(ids(result.current.items)).toEqual(['a', 'b', 'c', 'd'])
    expect(setError).toHaveBeenLastCalledWith(actions.groupRemoveFailed('One'))
  })

  it('Undo brings all of it back through the same restore as an empty group', async () => {
    const { result, reveal } = setup(start())
    api.deleteGroup.mockResolvedValueOnce({ restore: 'token' })
    await act(() => result.current.removeGroupWithItems(result.current.groups[1]!))
    api.restoreGroup.mockResolvedValueOnce(undefined)
    await act(async () => {
      showToast.mock.calls[0]![0].onAction()
      await vi.waitFor(() => expect(announce).toHaveBeenCalled())
    })

    expect(api.restoreGroup).toHaveBeenCalledWith('L1', { restore: 'token' })
    expect(reveal).toHaveBeenCalledWith('g2')
  })
})

describe('renameGroup', () => {
  const start = () => ({ groups: [group('g1', 'Old')], items: [item('a', 'Old')] })

  it('renames, reads the list again, washes the group and offers Undo naming both', async () => {
    const { result, refresh, pulse, setError } = setup(start())
    api.renameGroup.mockResolvedValueOnce({ name: 'New' })
    await act(() => result.current.renameGroup(result.current.groups[0]!, 'New'))

    expect(api.renameGroup).toHaveBeenCalledWith('L1', 'g1', 'New')
    expect(setError).toHaveBeenCalledWith(null)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(pulse).toHaveBeenCalledWith('g1')
    expect(showToast).toHaveBeenCalledWith({ text: actions.groupRenamed('Old', 'New'), actionLabel: actions.undo, onAction: expect.any(Function) })
  })

  it('a folded group stays folded under its new name, and the saved folds say so', async () => {
    const { result } = setup({ ...start(), collapsed: ['Old', 'Other'], textFolds: [['Old', true]] })
    api.renameGroup.mockResolvedValueOnce({ name: 'New' })
    await act(() => result.current.renameGroup(result.current.groups[0]!, 'New'))

    expect([...result.current.collapsed].sort()).toEqual(['New', 'Other'])
    expect([...result.current.textFolds]).toEqual([['New', true]])
    expect(savedFolds()).toEqual(['New', 'Other'])
  })

  it('an open group leaves the saved folds alone', async () => {
    const { result } = setup({ ...start(), collapsed: ['Other'] })
    api.renameGroup.mockResolvedValueOnce({ name: 'New' })
    await act(() => result.current.renameGroup(result.current.groups[0]!, 'New'))

    expect([...result.current.collapsed]).toEqual(['Other'])
    expect(savedFolds()).toEqual(['Other'])
  })

  async function renameThenUndo(result: ReturnType<typeof setup>['result']) {
    api.renameGroup.mockResolvedValueOnce({ name: 'New' })
    await act(() => result.current.renameGroup(result.current.groups[0]!, 'New'))
    api.renameGroup.mockResolvedValueOnce({ name: 'Old' })
    await act(async () => {
      showToast.mock.calls[0]![0].onAction()
      await vi.waitFor(() => expect(announce).toHaveBeenCalled())
    })
  }

  it('Undo names it back, washes it, announces it, and carries the typed-text fold back', async () => {
    const { result, pulse } = setup({ ...start(), textFolds: [['Old', true]] })
    await renameThenUndo(result)

    expect(api.renameGroup).toHaveBeenLastCalledWith('L1', 'g1', 'Old')
    expect([...result.current.textFolds]).toEqual([['Old', true]])
    expect(pulse).toHaveBeenCalledTimes(2)
    expect(announce).toHaveBeenCalledWith(actions.groupRenamed('New', 'Old'))
  })

  // The toast's Undo is the handler of the render that made it, so what it reads about folds must be the latest, not that render's (BL-259).
  it('Undo carries a remembered fold back too, and saves it (BL-259)', async () => {
    const { result } = setup({ ...start(), collapsed: ['Old'] })
    await renameThenUndo(result)

    expect([...result.current.collapsed]).toEqual(['Old'])
    expect(savedFolds()).toEqual(['Old'])
  })

  it('Undo keeps a fold the reader made after the rename', async () => {
    const { result } = setup({ ...start(), collapsed: ['Old'] })
    api.renameGroup.mockResolvedValueOnce({ name: 'New' })
    await act(() => result.current.renameGroup(result.current.groups[0]!, 'New'))
    act(() => result.current.setCollapsed(new Set(['New', 'Later'])))
    saved.set('list:L1:collapsed', JSON.stringify(['New', 'Later']))
    api.renameGroup.mockResolvedValueOnce({ name: 'Old' })
    await act(async () => {
      showToast.mock.calls[0]![0].onAction()
      await vi.waitFor(() => expect(announce).toHaveBeenCalled())
    })

    expect([...result.current.collapsed].sort()).toEqual(['Later', 'Old'])
    expect(savedFolds()).toEqual(['Later', 'Old'])
  })

  it('a refusal shows the error’s own message and rejects, so the editor stays open', async () => {
    const { result, setError } = setup(start())
    api.renameGroup.mockRejectedValueOnce(new Error('too long'))

    await expect(act(() => result.current.renameGroup(result.current.groups[0]!, 'New'))).rejects.toThrow('too long')
    expect(setError).toHaveBeenLastCalledWith('too long')
    expect(showToast).not.toHaveBeenCalled()
  })

  it('a name another group has is left for the editor to say, and still rejects', async () => {
    const { result, setError } = setup(start())
    api.renameGroup.mockRejectedValueOnce(new ApiError('taken', 409, 'group.nameTaken'))

    await expect(act(() => result.current.renameGroup(result.current.groups[0]!, 'New'))).rejects.toThrow('taken')
    expect(setError).toHaveBeenCalledTimes(1)
    expect(setError).toHaveBeenCalledWith(null)
  })

  it('something that is not an Error shows the plain sentence', async () => {
    const { result, setError } = setup(start())
    api.renameGroup.mockRejectedValueOnce('nope')

    await expect(act(() => result.current.renameGroup(result.current.groups[0]!, 'New'))).rejects.toBe('nope')
    expect(setError).toHaveBeenLastCalledWith(actions.groupRenameFailed('Old'))
  })

  it('a failed Undo says so', async () => {
    const { result, setError } = setup(start())
    api.renameGroup.mockResolvedValueOnce({ name: 'New' })
    await act(() => result.current.renameGroup(result.current.groups[0]!, 'New'))
    api.renameGroup.mockRejectedValueOnce(new Error('gone'))
    await act(async () => {
      showToast.mock.calls[0]![0].onAction()
      await vi.waitFor(() => expect(setError).toHaveBeenLastCalledWith(actions.undoFailed))
    })
  })
})

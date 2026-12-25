// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { copy } from '../../locale/index.js'
import { exportFileName } from '../../lib/exportList.js'
import type { ListItem, MediaListDetail } from '../../lib/api.js'
import type { ListFields } from './listActions.js'
import type { MoreMode } from './ListMorePopover.js'
import { useListActions } from './useListActions.js'

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  hideToast: vi.fn(),
  announce: vi.fn(),
  release: vi.fn(),
  hold: vi.fn(),
  downloadText: vi.fn(),
  notifyListsChanged: vi.fn(),
  api: {
    updateList: vi.fn(),
    sortList: vi.fn(),
    resetOrder: vi.fn(),
    restoreOrder: vi.fn(),
    resetPreview: vi.fn(),
    resetList: vi.fn(),
    restoreItems: vi.fn(),
    deleteList: vi.fn(),
    restoreList: vi.fn(),
  },
}))
const { showToast, hideToast, announce, release, hold, downloadText, notifyListsChanged, api } = mocks

vi.mock('../../lib/api.js', () => ({ api: mocks.api }))
vi.mock('../../lib/downloadText.js', () => ({ downloadText: mocks.downloadText }))
vi.mock('../../lib/listsChanged.js', () => ({ notifyListsChanged: mocks.notifyListsChanged }))
vi.mock('../../components/quantum/Toast/Toast.js', () => ({ useToast: () => ({ showToast: mocks.showToast, hideToast: mocks.hideToast }) }))
vi.mock('../../components/quantum/LiveRegion/LiveRegion.js', () => ({ useLiveRegion: () => ({ announce: mocks.announce }) }))
vi.mock('../../components/quantum/layerStack/LayerStackContext.js', () => ({ useNavigationHold: () => mocks.hold }))

const actions = copy.quantum.list.itemActions
const editText = copy.quantum.list.editPopover
const moreText = copy.quantum.list.moreMenu
const orderText = copy.quantum.list.orderMenu
const sampleText = copy.quantum.list.sample

type More = { anchor: HTMLElement; mode: MoreMode } | null
const anchor = document.createElement('button')
const menu: More = { anchor, mode: 'menu' }

const loaded = { id: 'L1', title: 'My list', description: 'About it', status: null, isSample: false, items: [], groups: [] } as unknown as MediaListDetail

interface Start {
  more?: More
  items?: ListItem[]
  followUp?: boolean
}

/** The hook as ListView uses it (BL-070 slice 4), over real list fields and menu state so the tests read what the screen would show. */
function setup({ more = null, items = [] }: Start = {}) {
  const setError = vi.fn()
  const setEditingList = vi.fn()
  const setIsSample = vi.fn()
  const onLeave = vi.fn()
  const checkForUpdates = vi.fn(async () => undefined)
  const refresh = vi.fn(async () => ({ ...loaded, title: 'Fresh title', description: 'Fresh', status: 'ongoing' }) as unknown as MediaListDetail)
  const view = renderHook(() => {
    const [meta, setMeta] = useState<ListFields>({ title: loaded.title, description: loaded.description, status: null })
    const [openMore, setMore] = useState<More>(more)
    const handlers = useListActions({
      listId: 'L1',
      loaded,
      meta,
      setMeta,
      items,
      groups: [],
      setError,
      setEditingList,
      more: openMore,
      setMore,
      setIsSample,
      refresh,
      checkForUpdates,
      onLeave,
    })

    return { meta, more: openMore, ...handlers }
  })

  return { ...view, setError, setEditingList, setIsSample, onLeave, checkForUpdates, refresh }
}

/** Presses the Undo of the nth toast shown. */
async function pressUndo(call: number, until: () => void) {
  await act(async () => {
    showToast.mock.calls[call]![0].onAction()
    await vi.waitFor(until)
  })
}

beforeEach(() => {
  for (const mock of [showToast, hideToast, announce, release, hold, downloadText, notifyListsChanged, ...Object.values(api)]) mock.mockReset()
  hold.mockReturnValue({ release })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('saveListEdit', () => {
  it('shows the change at once, closes the editor, saves it, and names a single change', async () => {
    const { result, setEditingList, setError } = setup()
    api.updateList.mockResolvedValueOnce(undefined)
    await act(() => result.current.saveListEdit({ title: 'New name' }, 'save'))

    expect(api.updateList).toHaveBeenCalledWith('L1', { title: 'New name' })
    expect(result.current.meta.title).toBe('New name')
    expect(setEditingList).toHaveBeenCalledWith(null)
    expect(setError).toHaveBeenCalledWith(null)
    expect(showToast).toHaveBeenCalledWith({ text: editText.renamed('New name') })
  })

  it.each([
    ['a new description', { description: 'x' }, editText.descriptionUpdated],
    ['status set', { status: 'complete' as const }, editText.statusMarked('complete')],
    ['status cleared', { status: null }, editText.statusCleared],
    ['several fields', { title: 'A', description: 'B' }, editText.listSaved],
  ])('says what changed: %s', async (_name, patch, text) => {
    const { result } = setup()
    api.updateList.mockResolvedValueOnce(undefined)
    await act(() => result.current.saveListEdit(patch, 'save'))

    expect(showToast).toHaveBeenCalledWith({ text })
  })

  it('a save from the button offers no Undo; the click-away, the safety net, does, and it puts the fields back', async () => {
    const { result } = setup()
    api.updateList.mockResolvedValue(undefined)
    await act(() => result.current.saveListEdit({ title: 'New name' }, 'clickaway'))
    expect(showToast).toHaveBeenCalledWith({ text: editText.renamed('New name'), actionLabel: actions.undo, onAction: expect.any(Function) })

    await pressUndo(0, () => expect(announce).toHaveBeenCalled())
    expect(api.updateList).toHaveBeenLastCalledWith('L1', { title: 'My list' })
    expect(result.current.meta.title).toBe('My list')
    expect(announce).toHaveBeenCalledWith(editText.reverted('My list'))
  })

  it('a refused save puts the fields back, says so, and shows no toast', async () => {
    const { result, setError } = setup()
    api.updateList.mockRejectedValueOnce(new Error('offline'))
    await act(() => result.current.saveListEdit({ title: 'New name' }, 'save'))

    expect(result.current.meta.title).toBe('My list')
    expect(setError).toHaveBeenLastCalledWith(editText.saveFailed)
    expect(showToast).not.toHaveBeenCalled()
  })

  it('a failed Undo says so', async () => {
    const { result, setError } = setup()
    api.updateList.mockResolvedValueOnce(undefined)
    await act(() => result.current.saveListEdit({ title: 'New name' }, 'clickaway'))
    api.updateList.mockRejectedValueOnce(new Error('gone'))
    await pressUndo(0, () => expect(setError).toHaveBeenLastCalledWith(editText.undoFailed))

    expect(result.current.meta.title).toBe('New name')
  })
})

describe('sortNow', () => {
  it('closes the menu, sorts, reads the list again, and offers Undo', async () => {
    const { result, setError, refresh } = setup({ more: menu })
    api.sortList.mockResolvedValueOnce({ restore: 'positions' })
    await act(() => result.current.sortNow('Sorted by date'))

    expect(result.current.more).toBeNull()
    expect(setError).toHaveBeenCalledWith(null)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(showToast).toHaveBeenCalledWith({ text: 'Sorted by date', actionLabel: actions.undo, onAction: expect.any(Function) })
  })

  it('a failed sort says so', async () => {
    const { result, setError } = setup({ more: menu })
    api.sortList.mockRejectedValueOnce(new Error('offline'))
    await act(() => result.current.sortNow('Sorted by date'))

    expect(setError).toHaveBeenLastCalledWith(orderText.sortFailed)
    expect(showToast).not.toHaveBeenCalled()
  })
})

describe('resetOrder, and the busy run it goes through (H-012)', () => {
  it('holds the list with a toast that stays, runs, then lets go and offers Undo', async () => {
    const { result, refresh } = setup({ more: menu })
    let finish: (value: unknown) => void = () => undefined
    api.resetOrder.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    let run: Promise<void> = Promise.resolve()
    act(() => {
      run = result.current.resetOrder()
    })

    await waitFor(() => expect(result.current.busy).toBe(true))
    expect(result.current.busyKind).toBe('order')
    expect(hold).toHaveBeenCalledWith({ kind: 'order', listName: 'My list' })
    expect(showToast).toHaveBeenCalledWith({ text: orderText.restoringOrder, sticky: true })
    expect(release).not.toHaveBeenCalled()

    await act(async () => {
      finish({ restore: 'positions' })
      await run
    })
    expect(result.current.busy).toBe(false)
    expect(release).toHaveBeenCalledTimes(1)
    expect(hideToast).toHaveBeenCalledTimes(1)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(showToast).toHaveBeenLastCalledWith({ text: orderText.orderRestored, actionLabel: actions.undo, onAction: expect.any(Function) })
  })

  it('refuses a second run while one goes on', async () => {
    const { result } = setup({ more: menu })
    let finish: (value: unknown) => void = () => undefined
    api.resetOrder.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    let first: Promise<void> = Promise.resolve()
    act(() => {
      first = result.current.resetOrder()
    })
    await waitFor(() => expect(result.current.busy).toBe(true))
    await act(() => result.current.resetOrder())

    expect(api.resetOrder).toHaveBeenCalledTimes(1)
    expect(hold).toHaveBeenCalledTimes(1)

    await act(async () => {
      finish({ restore: 'positions' })
      await first
    })
  })

  it('a failure shows the error’s own message, or the plain sentence, and still lets go', async () => {
    const { result, setError } = setup({ more: menu })
    api.resetOrder.mockRejectedValueOnce(new Error('source is down'))
    await act(() => result.current.resetOrder())
    expect(setError).toHaveBeenLastCalledWith('source is down')
    expect(result.current.busy).toBe(false)
    expect(release).toHaveBeenCalledTimes(1)

    api.resetOrder.mockRejectedValueOnce('nope')
    await act(() => result.current.resetOrder())
    expect(setError).toHaveBeenLastCalledWith(orderText.resetFailed)
  })

  it('Undo is a run of its own, restores the positions, reads the list again and says so', async () => {
    const { result, refresh } = setup({ more: menu })
    api.resetOrder.mockResolvedValueOnce({ restore: 'positions' })
    await act(() => result.current.resetOrder())
    api.restoreOrder.mockResolvedValueOnce(undefined)
    await pressUndo(1, () => expect(showToast).toHaveBeenLastCalledWith({ text: orderText.orderUndone }))

    expect(hold).toHaveBeenLastCalledWith({ kind: 'undo', listName: 'My list' })
    expect(api.restoreOrder).toHaveBeenCalledWith('L1', 'positions')
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('a failed Undo says so', async () => {
    const { result, setError } = setup({ more: menu })
    api.resetOrder.mockResolvedValueOnce({ restore: 'positions' })
    await act(() => result.current.resetOrder())
    api.restoreOrder.mockRejectedValueOnce(new Error('gone'))
    await pressUndo(1, () => expect(setError).toHaveBeenLastCalledWith(orderText.undoFailed))
  })
})

describe('openReset and its cost', () => {
  it('does nothing when the menu is not open', () => {
    const { result } = setup()
    act(() => result.current.openReset())

    expect(api.resetPreview).not.toHaveBeenCalled()
    expect(result.current.more).toBeNull()
  })

  it('swaps in the Reset question, loading, then ready with what the server says', async () => {
    const { result } = setup({ more: menu })
    let answer: (data: unknown) => void = () => undefined
    api.resetPreview.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    act(() => result.current.openReset())

    expect(result.current.more?.mode).toBe('reset')
    expect(result.current.preview).toEqual({ state: 'loading' })
    await act(async () => answer({ removed: 3 }))
    expect(result.current.preview).toEqual({ state: 'ready', data: { removed: 3 } })
  })

  it('a failed look says why, or gives the plain sentence', async () => {
    const { result } = setup({ more: menu })
    api.resetPreview.mockRejectedValueOnce(new Error('no source'))
    await act(async () => result.current.openReset())
    await waitFor(() => expect(result.current.preview).toEqual({ state: 'failed', message: 'no source' }))

    api.resetPreview.mockRejectedValueOnce('nope')
    await act(async () => result.current.openReset())
    await waitFor(() => expect(result.current.preview).toEqual({ state: 'failed', message: orderText.resetFailed }))
  })

  it('only the latest look counts: a slow earlier answer is ignored', async () => {
    const { result } = setup({ more: menu })
    let slow: (data: unknown) => void = () => undefined
    api.resetPreview.mockReturnValueOnce(new Promise((resolve) => (slow = resolve)))
    act(() => result.current.openReset())
    api.resetPreview.mockResolvedValueOnce({ removed: 9 })
    await act(async () => result.current.openReset())
    await waitFor(() => expect(result.current.preview).toEqual({ state: 'ready', data: { removed: 9 } }))

    await act(async () => slow({ removed: 1 }))
    expect(result.current.preview).toEqual({ state: 'ready', data: { removed: 9 } })
  })
})

describe('resetEverything', () => {
  it('does nothing when the menu is not open', async () => {
    const { result } = setup()
    await act(() => result.current.resetEverything())

    expect(api.resetList).not.toHaveBeenCalled()
  })

  it('closes the menu, runs, takes the fresh name, description and status, and offers Undo', async () => {
    const { result, setError } = setup({ more: menu })
    api.resetList.mockResolvedValueOnce({ restore: 'items', followUpCheck: false })
    await act(() => result.current.resetEverything())

    expect(result.current.more).toBeNull()
    expect(setError).toHaveBeenCalledWith(null)
    expect(hold).toHaveBeenCalledWith({ kind: 'reset', listName: 'My list' })
    expect(showToast).toHaveBeenCalledWith({ text: orderText.resetting, sticky: true })
    expect(result.current.meta).toEqual({ title: 'Fresh title', description: 'Fresh', status: 'ongoing' })
    expect(showToast).toHaveBeenLastCalledWith({ text: orderText.resetDone, actionLabel: actions.undo, onAction: expect.any(Function) })
  })

  it('an API list is checked against its source straight away, and quietly', async () => {
    const { result, checkForUpdates } = setup({ more: menu })
    api.resetList.mockResolvedValueOnce({ restore: 'items', followUpCheck: true })
    await act(() => result.current.resetEverything())

    expect(checkForUpdates).toHaveBeenCalledWith({ quiet: true })
  })

  it('a list from the library or a file is not checked again', async () => {
    const { result, checkForUpdates } = setup({ more: menu })
    api.resetList.mockResolvedValueOnce({ restore: 'items', followUpCheck: false })
    await act(() => result.current.resetEverything())

    expect(checkForUpdates).not.toHaveBeenCalled()
  })

  it('a failure shows the error’s own message and lets go', async () => {
    const { result, setError } = setup({ more: menu })
    api.resetList.mockRejectedValueOnce(new Error('source is down'))
    await act(() => result.current.resetEverything())

    expect(setError).toHaveBeenLastCalledWith('source is down')
    expect(result.current.busy).toBe(false)
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('Undo brings the items back, takes the fresh fields again, and says so', async () => {
    const { result } = setup({ more: menu })
    api.resetList.mockResolvedValueOnce({ restore: 'items', followUpCheck: false })
    await act(() => result.current.resetEverything())
    api.restoreItems.mockResolvedValueOnce(undefined)
    await pressUndo(1, () => expect(showToast).toHaveBeenLastCalledWith({ text: orderText.undone }))

    expect(api.restoreItems).toHaveBeenCalledWith('L1', 'items')
    expect(hold).toHaveBeenLastCalledWith({ kind: 'undo', listName: 'My list' })
  })

  it('a failed Undo says so', async () => {
    const { result, setError } = setup({ more: menu })
    api.resetList.mockResolvedValueOnce({ restore: 'items', followUpCheck: false })
    await act(() => result.current.resetEverything())
    api.restoreItems.mockRejectedValueOnce(new Error('gone'))
    await pressUndo(1, () => expect(setError).toHaveBeenLastCalledWith(orderText.undoFailed))
  })
})

describe('export', () => {
  const items = [{ id: 'a', title: 'First' }] as unknown as ListItem[]

  it('download saves a file named for the list, closes the menu and says how many items', () => {
    const { result } = setup({ more: menu, items })
    act(() => result.current.downloadExport())

    const fileName = exportFileName('My list')
    expect(downloadText).toHaveBeenCalledWith(fileName, expect.stringContaining('My list'))
    expect(result.current.more).toBeNull()
    expect(showToast).toHaveBeenCalledWith({ text: moreText.saved(fileName, 1) })
  })

  it('exports the name as edited, not the one the list was loaded with', async () => {
    const { result } = setup({ more: menu, items })
    api.updateList.mockResolvedValueOnce(undefined)
    await act(() => result.current.saveListEdit({ title: 'Renamed' }, 'save'))
    act(() => result.current.downloadExport())

    expect(downloadText).toHaveBeenCalledWith(exportFileName('Renamed'), expect.stringContaining('Renamed'))
  })

  it('a failed download says so and leaves the menu open', () => {
    const { result, setError } = setup({ more: menu, items })
    downloadText.mockImplementationOnce(() => {
      throw new Error('blocked')
    })
    act(() => result.current.downloadExport())

    expect(setError).toHaveBeenLastCalledWith(moreText.exportFailed)
    expect(result.current.more).toEqual(menu)
  })

  it('copy puts the text on the clipboard, closes the menu and says so', async () => {
    const writeText = vi.fn(async () => undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const { result } = setup({ more: menu, items })
    await act(() => result.current.copyExport())

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('My list'))
    expect(result.current.more).toBeNull()
    expect(showToast).toHaveBeenCalledWith({ text: moreText.copied })
    vi.unstubAllGlobals()
  })

  it('a refused copy says so', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => Promise.reject(new Error('denied'))) } })
    const { result } = setup({ more: menu, items })
    await act(() => result.current.copyExport())

    expect(showToast).toHaveBeenCalledWith({ text: moreText.copyFailed })
    expect(result.current.more).toEqual(menu)
    vi.unstubAllGlobals()
  })
})

describe('deleteThisList', () => {
  it('closes the menu, deletes, leaves the screen, and offers Undo in a toast that outlives it', async () => {
    const { result, onLeave, setError } = setup({ more: menu })
    api.deleteList.mockResolvedValueOnce({ restore: 'list' })
    await act(() => result.current.deleteThisList())

    expect(api.deleteList).toHaveBeenCalledWith('L1')
    expect(result.current.more).toBeNull()
    expect(setError).toHaveBeenCalledWith(null)
    expect(onLeave).toHaveBeenCalledTimes(1)
    expect(showToast).toHaveBeenCalledWith({ text: moreText.deleted('My list'), actionLabel: actions.undo, onAction: expect.any(Function) })
  })

  it('names the list as it is now: a rename made on this screen counts', async () => {
    const { result } = setup({ more: menu })
    api.updateList.mockResolvedValueOnce(undefined)
    await act(() => result.current.saveListEdit({ title: 'Renamed' }, 'save'))
    api.deleteList.mockResolvedValueOnce({ restore: 'list' })
    await act(() => result.current.deleteThisList())

    expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ text: moreText.deleted('Renamed') }))
  })

  it('a refused delete says so and stays on the screen', async () => {
    const { result, onLeave, setError } = setup({ more: menu })
    api.deleteList.mockRejectedValueOnce(new Error('offline'))
    await act(() => result.current.deleteThisList())

    expect(setError).toHaveBeenLastCalledWith(moreText.deleteFailed)
    expect(onLeave).not.toHaveBeenCalled()
  })

  it('Undo restores the list, tells Home to read its lists again, and announces it', async () => {
    const { result } = setup({ more: menu })
    api.deleteList.mockResolvedValueOnce({ restore: 'list' })
    await act(() => result.current.deleteThisList())
    api.restoreList.mockResolvedValueOnce(undefined)
    await pressUndo(0, () => expect(announce).toHaveBeenCalled())

    expect(api.restoreList).toHaveBeenCalledWith({ restore: 'list' })
    expect(notifyListsChanged).toHaveBeenCalledTimes(1)
    expect(announce).toHaveBeenCalledWith(moreText.restored('My list'))
  })

  it('a failed Undo says so in a toast', async () => {
    const { result } = setup({ more: menu })
    api.deleteList.mockResolvedValueOnce({ restore: 'list' })
    await act(() => result.current.deleteThisList())
    api.restoreList.mockRejectedValueOnce(new Error('gone'))
    await pressUndo(0, () => expect(showToast).toHaveBeenLastCalledWith({ text: moreText.restoreFailed }))

    expect(notifyListsChanged).not.toHaveBeenCalled()
  })
})

describe('keepSample', () => {
  it('drops the mark and the band, and says the list is kept', async () => {
    const { result, setIsSample } = setup()
    api.updateList.mockResolvedValueOnce(undefined)
    await act(() => result.current.keepSample())

    expect(api.updateList).toHaveBeenCalledWith('L1', { isSample: false })
    expect(setIsSample).toHaveBeenCalledWith(false)
    expect(showToast).toHaveBeenCalledWith({ text: sampleText.kept('My list') })
  })

  it('a refusal says so and keeps the band', async () => {
    const { result, setIsSample } = setup()
    api.updateList.mockRejectedValueOnce(new Error('offline'))
    await act(() => result.current.keepSample())

    expect(setIsSample).not.toHaveBeenCalled()
    expect(showToast).toHaveBeenCalledWith({ text: sampleText.keepFailed })
  })
})

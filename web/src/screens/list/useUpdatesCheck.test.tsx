// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { copy } from '../../locale/index.js'
import type { ListItem } from '../../lib/api.js'
import type { PendingUpdates } from '../../lib/pendingUpdates.js'
import { useUpdatesCheck } from './useUpdatesCheck.js'

const { showToast, announce, markSeen, checkList, applyUpdate } = vi.hoisted(() => ({
  showToast: vi.fn(),
  announce: vi.fn(),
  markSeen: vi.fn(),
  checkList: vi.fn(),
  applyUpdate: vi.fn(),
}))

vi.mock('../../lib/api.js', () => ({ api: { markSeen } }))
vi.mock('../../lib/updateCheck.js', () => ({ checkList, applyUpdate }))
vi.mock('../../components/quantum/Toast/Toast.js', () => ({ useToast: () => ({ showToast, hideToast: vi.fn() }) }))
vi.mock('../../components/quantum/LiveRegion/LiveRegion.js', () => ({ useLiveRegion: () => ({ announce }) }))

const text = copy.quantum.list.updates
const pending = { tag: 'pending' } as unknown as PendingUpdates

/** The hook as ListView uses it (BL-070 slice 1): the list's own update check, the Update List button, and Mark all seen. */
function setup() {
  const setError = vi.fn()
  const setItems = vi.fn()
  const refresh = vi.fn(async () => undefined)
  const view = renderHook(() => useUpdatesCheck({ listId: 'L1', pending, setError, setItems, refresh }))

  return { ...view, setError, setItems, refresh }
}

beforeEach(() => {
  showToast.mockReset()
  announce.mockReset()
  markSeen.mockReset()
  checkList.mockReset()
  applyUpdate.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('checkForUpdates', () => {
  it('is checking while the source is asked, asks for this list with the shared pending store, and clears the error first', async () => {
    let finish: (count: number) => void = () => undefined
    checkList.mockReturnValue(new Promise<number>((resolve) => (finish = resolve)))
    const { result, setError } = setup()
    expect(result.current.checking).toBe(false)

    let run: Promise<void> = Promise.resolve()
    act(() => {
      run = result.current.checkForUpdates()
    })
    await waitFor(() => expect(result.current.checking).toBe(true))
    expect(setError).toHaveBeenCalledWith(null)
    expect(checkList).toHaveBeenCalledWith('L1', { api: expect.objectContaining({ markSeen }), pending })

    await act(async () => {
      finish(2)
      await run
    })
    expect(result.current.checking).toBe(false)
  })

  it('says "nothing new" when it finds nothing, and nothing when it finds something (the band says that)', async () => {
    const { result } = setup()
    checkList.mockResolvedValueOnce(0)
    await act(() => result.current.checkForUpdates())
    expect(showToast).toHaveBeenCalledWith({ text: text.nothingNew })

    showToast.mockReset()
    checkList.mockResolvedValueOnce(3)
    await act(() => result.current.checkForUpdates())
    expect(showToast).not.toHaveBeenCalled()
  })

  it('quiet: the check after a Reset says nothing when it finds nothing', async () => {
    const { result } = setup()
    checkList.mockResolvedValueOnce(0)
    await act(() => result.current.checkForUpdates({ quiet: true }))
    expect(showToast).not.toHaveBeenCalled()
  })

  it('a failure shows the error’s own message, or the plain sentence when it is not an Error, and stops checking', async () => {
    const { result, setError } = setup()
    checkList.mockRejectedValueOnce(new Error('TMDB is down'))
    await act(() => result.current.checkForUpdates())
    expect(setError).toHaveBeenLastCalledWith('TMDB is down')
    expect(result.current.checking).toBe(false)

    checkList.mockRejectedValueOnce('nope')
    await act(() => result.current.checkForUpdates())
    expect(setError).toHaveBeenLastCalledWith(text.checkFailed)
  })
})

describe('applyFound', () => {
  it('is applying while it runs, reads the list again, then says how many arrived', async () => {
    const { result, refresh } = setup()
    applyUpdate.mockResolvedValueOnce(4)
    await act(() => result.current.applyFound())

    expect(applyUpdate).toHaveBeenCalledWith('L1', { api: expect.objectContaining({ markSeen }), pending })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(showToast).toHaveBeenCalledWith({ text: text.appliedToast(4) })
    expect(result.current.applying).toBe(false)
  })

  it('says "nothing new" when nothing was added', async () => {
    const { result } = setup()
    applyUpdate.mockResolvedValueOnce(0)
    await act(() => result.current.applyFound())
    expect(showToast).toHaveBeenCalledWith({ text: text.nothingNew })
  })

  it('a failure shows the plain sentence, says nothing else, and stops applying', async () => {
    const { result, setError, refresh } = setup()
    applyUpdate.mockRejectedValueOnce(new Error('boom'))
    await act(() => result.current.applyFound())

    expect(setError).toHaveBeenLastCalledWith(text.addFailed)
    expect(showToast).not.toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
    expect(result.current.applying).toBe(false)
  })
})

describe('markAllSeen', () => {
  it('marks the list seen on the server, clears every item’s NEW flag, and announces it', async () => {
    const { result, setItems } = setup()
    markSeen.mockResolvedValueOnce(undefined)
    await act(() => result.current.markAllSeen())

    expect(markSeen).toHaveBeenCalledWith('L1')
    const update = setItems.mock.calls[0]![0] as (current: ListItem[]) => ListItem[]
    const next = update([{ id: 'a', isNew: true }, { id: 'b', isNew: false }] as unknown as ListItem[])
    expect(next.map((entry) => entry.isNew)).toEqual([false, false])
    expect(announce).toHaveBeenCalledWith(text.markedSeen)
  })

  it('a failure shows the plain sentence and leaves the items alone', async () => {
    const { result, setError, setItems } = setup()
    markSeen.mockRejectedValueOnce(new Error('offline'))
    await act(() => result.current.markAllSeen())

    expect(setError).toHaveBeenLastCalledWith(text.markSeenFailed)
    expect(setItems).not.toHaveBeenCalled()
    expect(announce).not.toHaveBeenCalled()
  })
})

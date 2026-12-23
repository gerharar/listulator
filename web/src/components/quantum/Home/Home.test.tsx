// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { MediaList, MediaType } from '../../../lib/api.js'
import { api } from '../../../lib/api.js'
import { getBackupsInfo } from '../../../lib/backupsInfo.js'
import { LiveRegionProvider } from '../LiveRegion/LiveRegion.js'
import { OverlayManagerProvider } from '../overlay/OverlayManagerContext.js'
import { ToastProvider } from '../Toast/Toast.js'
import { hoverTooltip } from '../Tooltip/hoverTooltip.js'
import { LayerStackProvider, useLayerStack } from '../layerStack/LayerStackContext.js'
import { notifyListsChanged } from '../../../lib/listsChanged.js'
import { createPendingUpdates, type PendingUpdates } from '../../../lib/pendingUpdates.js'
import { resetForgetDeletedListsOnce } from '../../../lib/preferences/forgetLists.js'
import type { PreferencesStore } from '../../../lib/preferences/store.js'
import { Home } from './Home.js'
import { TimeLeftProvider, useTimeLeftSetting } from './TimeLeftSetting.js'

const preferences = new Map<string, string>()

vi.mock('../../../lib/preferences/store.js', () => ({
  getPreferencesStore: () => ({
    get: async (key: string) => preferences.get(key),
    set: async (key: string, value: string) => void preferences.set(key, value),
    keys: async () => [...preferences.keys()],
    delete: async (key: string) => void preferences.delete(key),
  }),
  listPreferenceKey: (listId: string, key: string) => `list:${listId}:${key}`,
}))

vi.mock('../../../lib/backupsInfo.js', () => ({ getBackupsInfo: vi.fn().mockResolvedValue(null) }))

vi.mock('../../../lib/api.js', () => ({
  api: {
    mediaTypes: vi.fn(),
    lists: vi.fn(),
    checkForUpdates: vi.fn(),
    importItems: vi.fn(),
    tiredBoss: vi.fn(),
    finalizer: vi.fn(),
    justOneFix: vi.fn(),
    libraryUntracked: vi.fn(),
  },
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const MEDIA_TYPES: MediaType[] = [
  { key: 'tv', label: 'TV Shows', sortOrder: 1, defaultDurationMinutes: 30, searchAvailable: true, previewable: true },
]

function list(overrides: Partial<MediaList> = {}): MediaList {
  return {
    id: 'list-1',
    title: 'Breaking Bad',
    description: null,
    mediaType: 'tv',
    source: 'canonical',
    externalRef: null,
    status: 'complete',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    stats: {
      totalItems: 62,
      consumedItems: 40,
      newItems: 0,
      completionPercent: 65,
      timeRemainingMinutes: 900,
      lastConsumedAt: null,
    },
    ...overrides,
  }
}

function StackReader() {
  const { stack } = useLayerStack()
  return <span data-testid="stack">{stack.map((layer) => `${layer.kind}:${layer.id}`).join(',')}</span>
}

function StackContent() {
  const { stack } = useLayerStack()
  return <span data-testid="content">{stack.at(-1)?.content}</span>
}

function memoryStore(initial: Record<string, string> = {}): PreferencesStore {
  const data = new Map(Object.entries(initial))
  return { get: async (k) => data.get(k), set: async (k, v) => void data.set(k, v) }
}

const stored = (entries: Record<string, number>) => ({
  'updates:pending': JSON.stringify(
    Object.fromEntries(Object.entries(entries).map(([id, count]) => [id, { count, checkedAt: '2026-01-01T00:00:00.000Z' }])),
  ),
})

async function pendingWith(entries: Record<string, number> = {}, store = memoryStore(stored(entries))) {
  const pending = createPendingUpdates(store)
  await pending.load()
  return { pending, store }
}

/** A button that flips the Settings box, as the Settings screen's checkbox does. */
function TimeLeftToggle() {
  const { on, setOn } = useTimeLeftSetting()

  return (
    <button type="button" data-testid="toggle-time" onClick={() => setOn(!on)}>
      {on ? 'time on' : 'time off'}
    </button>
  )
}

function renderHome(onMediaTypesLoaded = vi.fn(), pending?: PendingUpdates, timeLeft?: { on: boolean }, startupCheck = false) {
  const home = <Home onMediaTypesLoaded={onMediaTypesLoaded} {...(pending ? { pendingUpdates: pending } : {})} {...(startupCheck ? { startupCheck } : {})} />

  return render(
    <LiveRegionProvider>
      <ToastProvider>
        <OverlayManagerProvider>
          <LayerStackProvider home={{ id: 'home', kind: 'home', tabLabel: 'My Lists', content: '/' }}>
            <StackReader />
            <StackContent />
            {timeLeft ? (
              <TimeLeftProvider on={timeLeft.on}>
                <TimeLeftToggle />
                {home}
              </TimeLeftProvider>
            ) : (
              home
            )}
          </LayerStackProvider>
        </OverlayManagerProvider>
      </ToastProvider>
    </LiveRegionProvider>,
  )
}

describe('Home', () => {
  it('shows no time left anywhere on the screen: not on the rows, not in the summary line (H-024)', async () => {
    vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
    vi.mocked(api.lists).mockResolvedValue([list(), list({ id: 'list-2', title: 'Done One', stats: { ...list().stats, totalItems: 3, consumedItems: 3, timeRemainingMinutes: 0 } })])

    renderHome()

    await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
    expect(document.querySelector('.q-home-summary')?.textContent).toBe('2 lists · 43 of 65 items done')
    // The row's name ends with the time for a screen reader (visually hidden); the visible text has none.
    const visible = (pattern: RegExp) => screen.queryAllByText(pattern).filter((node) => !node.classList.contains('q-home-sr'))
    expect(visible(/left/)).toHaveLength(0)
    expect(visible(/All Done/)).toHaveLength(0)
  })

  describe('with Show time left in My Lists (H-024; owner 2026-10-31)', () => {
    const lists = () => [list(), list({ id: 'list-2', title: 'Done One', stats: { ...list().stats, totalItems: 3, consumedItems: 3, timeRemainingMinutes: 0 } })]
    const cells = () => [...document.querySelectorAll('.q-home-row > .q-left')].map((node) => node.textContent)

    it('brings the column back, one cell per list, and the total in the summary line', async () => {
      vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
      vi.mocked(api.lists).mockResolvedValue(lists())

      renderHome(vi.fn(), undefined, { on: true })

      await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
      expect(cells()).toEqual(['15h left', '✓ All Done'])
      expect(document.querySelector('.q-home-summary')?.textContent).toBe('2 lists · 43 of 65 items done · 15h left')
      expect(document.querySelector('.q-home-body')?.classList.contains('with-time')).toBe(true)
    })

    it('is exactly the screen without a time column when it is off', async () => {
      vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
      vi.mocked(api.lists).mockResolvedValue(lists())

      renderHome(vi.fn(), undefined, { on: false })

      await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
      expect(cells()).toEqual([])
      expect(document.querySelector('.q-home-summary')?.textContent).toBe('2 lists · 43 of 65 items done')
      expect(document.querySelector('.q-home-body')?.classList.contains('with-time')).toBe(false)
    })

    it('follows the box at once, both ways, with no new read of the lists', async () => {
      vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
      vi.mocked(api.lists).mockResolvedValue(lists())
      renderHome(vi.fn(), undefined, { on: false })
      await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
      const reads = vi.mocked(api.lists).mock.calls.length

      act(() => screen.getByTestId('toggle-time').click())
      expect(cells()).toEqual(['15h left', '✓ All Done'])
      expect(document.querySelector('.q-home-summary')?.textContent).toContain('15h left')

      act(() => screen.getByTestId('toggle-time').click())
      expect(cells()).toEqual([])
      expect(document.querySelector('.q-home-summary')?.textContent).toBe('2 lists · 43 of 65 items done')
      expect(vi.mocked(api.lists).mock.calls.length).toBe(reads)
    })

    it('has no total in the summary when nothing is left, only the count', async () => {
      vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
      vi.mocked(api.lists).mockResolvedValue([lists()[1]!])

      renderHome(vi.fn(), undefined, { on: true })

      await waitFor(() => expect(screen.getByText('Done One')).not.toBeNull())
      expect(document.querySelector('.q-home-summary')?.textContent).toBe('1 list · 3 of 3 items done')
    })
  })

  it("shows a real list's row with its counts, status mark, and curated star", async () => {
    vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
    vi.mocked(api.lists).mockResolvedValue([list()])

    renderHome()

    await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
    expect(screen.getByText('(40/62)')).not.toBeNull()
    expect(screen.getAllByText('64%').length).toBeGreaterThan(0)
    expect(document.querySelector('.q-star')).not.toBeNull()
    expect(document.querySelector('.q-status-mark')).not.toBeNull()
  })

  it('lifts the loaded media-type registry up to the caller', async () => {
    const onMediaTypesLoaded = vi.fn()
    vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
    vi.mocked(api.lists).mockResolvedValue([list()])

    renderHome(onMediaTypesLoaded)

    await waitFor(() => expect(onMediaTypesLoaded).toHaveBeenCalledWith(MEDIA_TYPES))
  })

  it('shows how many of a list’s items are new, on its row', async () => {
    vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
    vi.mocked(api.lists).mockResolvedValue([
      list({ stats: { ...list().stats, newItems: 2 } }),
      list({ id: 'list-2', title: 'Other' }),
    ])

    renderHome()

    await waitFor(() => expect(screen.getByText('2 NEW')).not.toBeNull())
    expect(screen.getAllByText(/NEW/)).toHaveLength(1)
  })

  it('refetches quietly when something elsewhere says the lists changed', async () => {
    vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
    vi.mocked(api.lists).mockResolvedValue([list()])
    renderHome()
    await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
    vi.mocked(api.lists).mockResolvedValue([list(), list({ id: 'list-2', title: 'Restored One' })])

    act(() => notifyListsChanged())

    await waitFor(() => expect(screen.getByText('Restored One')).not.toBeNull())
    expect(screen.getByText('Breaking Bad')).not.toBeNull()
  })

  it('opening a row pushes the real list onto the layer stack, with its real title as the tab label', async () => {
    vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
    vi.mocked(api.lists).mockResolvedValue([list()])

    renderHome()

    await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
    act(() => screen.getByRole('button', { name: /Breaking Bad/ }).click())

    expect(screen.getByTestId('stack').textContent).toBe('home:home,list:list-list-1')
  })

  it("surfaces a list whose category was removed from the registry, instead of letting it vanish", async () => {
    vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
    vi.mocked(api.lists).mockResolvedValue([
      list({ id: 'list-1', title: 'Breaking Bad', mediaType: 'tv' }),
      list({ id: 'list-2', title: 'Some Podcast', mediaType: 'podcast' }),
    ])

    renderHome()

    await waitFor(() => expect(screen.getByText('Some Podcast')).not.toBeNull())
    expect(screen.getByText('Uncategorised')).not.toBeNull()
    expect(screen.getByText('category no longer exists')).not.toBeNull()
  })

  it('shows an ErrorBlock, not the create flow, when the server is unreachable', async () => {
    vi.mocked(api.mediaTypes).mockRejectedValue(new Error('Cannot reach the server. Is anybody there?'))
    vi.mocked(api.lists).mockRejectedValue(new Error('Cannot reach the server. Is anybody there?'))

    renderHome()

    await waitFor(() =>
      expect(screen.getByText('Cannot reach the server. Is anybody there?')).not.toBeNull(),
    )
    expect(screen.getByTestId('stack').textContent).toBe('home:home')
    expect(screen.getByRole('button', { name: 'Retry' })).not.toBeNull()
  })

  describe('the pointer to the backups folder when the lists will not load (task 52.3)', () => {
    const SENTENCE =
      'Listulator keeps a copy of your lists from before each update, in the backups folder: /data/backups. The guide "Restoring a backup" explains how to put one back.'

    it('says where the copies are and links the guide, the owner\u2019s sentence, when there is a copy', async () => {
      vi.mocked(api.mediaTypes).mockRejectedValue(new Error('no such table: lists'))
      vi.mocked(api.lists).mockRejectedValue(new Error('no such table: lists'))
      vi.mocked(getBackupsInfo).mockResolvedValueOnce({ folder: '/data/backups', count: 2 })

      renderHome()

      const note = await screen.findByText((_, element) => element?.tagName === 'P' && element.textContent === SENTENCE)
      expect(note).not.toBeNull()
      expect(screen.getByText('no such table: lists')).not.toBeNull()
      const link = screen.getByRole('link', { name: 'Restoring a backup' })
      expect(link.getAttribute('href')).toBe('https://github.com/gerharar/listulator/blob/main/guides/restore-a-backup.md')
    })

    it('says nothing about it when there is no copy', async () => {
      vi.mocked(api.mediaTypes).mockRejectedValue(new Error('down'))
      vi.mocked(api.lists).mockRejectedValue(new Error('down'))

      renderHome()

      await waitFor(() => expect(screen.getByRole('button', { name: 'Retry' })).not.toBeNull())
      expect(screen.queryByRole('link', { name: 'Restoring a backup' })).toBeNull()
      expect(screen.queryByText(/backups folder/)).toBeNull()
    })

    it('does not look for a copy when the lists load', async () => {
      vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
      vi.mocked(api.lists).mockResolvedValue([list()])

      renderHome()

      await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
      expect(getBackupsInfo).not.toHaveBeenCalled()
    })
  })

  it('retries the fetch when Retry is clicked', async () => {
    vi.mocked(api.mediaTypes).mockRejectedValueOnce(new Error('down')).mockResolvedValue(MEDIA_TYPES)
    vi.mocked(api.lists).mockRejectedValueOnce(new Error('down')).mockResolvedValue([list()])

    renderHome()

    await waitFor(() => expect(screen.getByRole('button', { name: 'Retry' })).not.toBeNull())
    act(() => screen.getByRole('button', { name: 'Retry' }).click())

    await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
  })

  it('a successful zero-lists fetch replaces the base layer with the Category picker — never after an error', async () => {
    vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
    vi.mocked(api.lists).mockResolvedValue([])

    renderHome()

    await waitFor(() =>
      expect(screen.getByTestId('stack').textContent).toBe('category-picker:category-picker'),
    )
  })

  it('New List pushes the Category picker on top of Home', async () => {
    vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
    vi.mocked(api.lists).mockResolvedValue([list()])

    renderHome()
    await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
    act(() => screen.getByRole('button', { name: 'New List' }).click())

    expect(screen.getByTestId('stack').textContent).toBe('home:home,category-picker:category-picker')
  })

  it('shows the four help buttons, all live, and no others', async () => {
    vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
    vi.mocked(api.lists).mockResolvedValue([list()])

    renderHome()

    await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())

    for (const label of ["I'm Tired, Boss", 'Finalizer', 'Just One Fix', 'Surprise Me']) {
      expect(screen.getByRole('button', { name: label }).hasAttribute('disabled')).toBe(false)
    }
    // Suggest and Quickie are retired from the UI (their strategy files stay on disk).
    expect(screen.queryByRole('button', { name: 'Suggest' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Quickie' })).toBeNull()
  })

  describe('I’m Tired, Boss', () => {
    const tired = () => screen.getByRole('button', { name: "I'm Tired, Boss" })

    async function ready() {
      vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
      vi.mocked(api.lists).mockResolvedValue([list(), list({ id: 'list-2', title: 'The Wire' })])
      vi.mocked(api.tiredBoss).mockResolvedValue({
        picks: [
          {
            list: list({ id: 'list-2', title: 'The Wire' }),
            nextItem: { id: 'i', title: 'Pilot', timeToConsumeMinutes: 58 } as never,
            score: 1,
            factors: { neglect_time: 1, completion_percent: 1 },
          },
        ],
      })
      renderHome()
      await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
    }

    afterEach(() => preferences.clear())

    it('opens the sheet under the row, lights the button, and a second click closes it', async () => {
      await ready()

      fireEvent.click(tired())
      expect(await screen.findByText('And Now For Something Completely Different')).toBeTruthy()
      expect(tired().getAttribute('aria-pressed')).toBe('true')

      fireEvent.click(tired())
      await waitFor(() => expect(screen.queryByText('And Now For Something Completely Different')).toBeNull())
      expect(tired().getAttribute('aria-pressed')).toBe('false')
    })

    it('starts on the list opened last, and asks about it', async () => {
      preferences.set('lastOpenedList', 'list-1')
      await ready()

      fireEvent.click(tired())

      await waitFor(() => expect(api.tiredBoss).toHaveBeenCalledWith('list-1'))
      expect(await screen.findByText('Pilot')).toBeTruthy()
    })

    it('starts with no list chosen when none has been opened yet', async () => {
      await ready()

      fireEvent.click(tired())

      expect(await screen.findByRole('button', { name: /Pick a list/ })).toBeTruthy()
      expect(api.tiredBoss).not.toHaveBeenCalled()
    })

    it('Open The List opens that list’s layer and closes the sheet', async () => {
      preferences.set('lastOpenedList', 'list-1')
      await ready()
      fireEvent.click(tired())
      await screen.findByText('Pilot')

      fireEvent.click(screen.getByRole('button', { name: 'Open List' }))

      expect(screen.getByTestId('stack').textContent).toBe('home:home,list:list-list-2')
      await waitFor(() => expect(screen.queryByText('And Now For Something Completely Different')).toBeNull())
    })
  })

  it('refetches when Home becomes the top layer again, not just on first mount', async () => {
    vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
    vi.mocked(api.lists).mockResolvedValueOnce([list()]).mockResolvedValueOnce([
      list({ id: 'list-2', title: 'The Wire' }),
    ])

    function Harness() {
      const layerStack = useLayerStack()
      return (
        <>
          <StackReader />
          <button onClick={() => layerStack.push({ id: 'x', kind: 'list', tabLabel: 'x', content: '/x' })}>
            cover home
          </button>
          <button onClick={() => layerStack.popToIndex(0)}>back to home</button>
          <Home onMediaTypesLoaded={vi.fn()} />
        </>
      )
    }

    render(
      <LiveRegionProvider>
        <ToastProvider>
          <LayerStackProvider home={{ id: 'home', kind: 'home', tabLabel: 'My Lists', content: '/' }}>
            <Harness />
          </LayerStackProvider>
        </ToastProvider>
      </LiveRegionProvider>,
    )

    await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
    act(() => screen.getByText('cover home').click())
    act(() => screen.getByText('back to home').click())

    await waitFor(() => expect(screen.getByText('The Wire')).not.toBeNull())
    expect(vi.mocked(api.lists)).toHaveBeenCalledTimes(2)
  })

  it('revalidates on return silently — the already-rendered row never disappears behind a loading state', async () => {
    vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
    let resolveSecondFetch!: (value: MediaList[]) => void
    vi.mocked(api.lists)
      .mockResolvedValueOnce([list()])
      .mockReturnValueOnce(new Promise((resolve) => (resolveSecondFetch = resolve)))

    function Harness() {
      const layerStack = useLayerStack()
      return (
        <>
          <button onClick={() => layerStack.push({ id: 'x', kind: 'list', tabLabel: 'x', content: '/x' })}>
            cover home
          </button>
          <button onClick={() => layerStack.popToIndex(0)}>back to home</button>
          <Home onMediaTypesLoaded={vi.fn()} />
        </>
      )
    }

    render(
      <LiveRegionProvider>
        <ToastProvider>
          <LayerStackProvider home={{ id: 'home', kind: 'home', tabLabel: 'My Lists', content: '/' }}>
            <Harness />
          </LayerStackProvider>
        </ToastProvider>
      </LiveRegionProvider>,
    )

    await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
    act(() => screen.getByText('cover home').click())
    act(() => screen.getByText('back to home').click())

    // The revalidating fetch is still pending — the old row and the rest of
    // Home's chrome (help row, "Need help?") must still be there, and no
    // loading placeholder should have taken their place.
    expect(screen.getByText('Breaking Bad')).not.toBeNull()
    expect(screen.getByText('Need help?')).not.toBeNull()
    expect(screen.queryByText('Loading…')).toBeNull()

    await act(async () => resolveSecondFetch([list({ id: 'list-2', title: 'The Wire' })]))

    await waitFor(() => expect(screen.getByText('The Wire')).not.toBeNull())
  })
})

describe('Home updates (task 10.22c)', () => {
  const two = (id: string, title: string, over: Partial<MediaList> = {}) =>
    list({ id, title, externalRef: `ref:${id}`, status: 'ongoing', ...over })
  const found = (n: number) => ({
    newItems: Array.from({ length: n }, (_, i) => ({ title: `New ${i}` })),
    upstreamCount: 10,
    existingCount: 8,
    dismissedCount: 0,
  })
  const setupLists = (lists: MediaList[]) => {
    vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
    vi.mocked(api.lists).mockResolvedValue(lists)
  }
  const bands = () => Array.from(document.querySelectorAll('.q-banner')) as HTMLElement[]
  const bandFor = (title: string) => bands().find((b) => b.textContent?.includes(title))

  describe('the check at start (58.6)', () => {
    const toasts = () => document.querySelectorAll('.q-toast')

    it('with the prop on, checks every eligible list once after the lists load, and a band appears with no press', async () => {
      setupLists([two('a', 'Alpha'), list({ id: 'b', title: 'Bravo', externalRef: null }), two('c', 'Charlie', { status: 'complete' }), two('d', 'Delta')])
      vi.mocked(api.checkForUpdates).mockImplementation(async (id) => found(id === 'a' ? 2 : 0))
      const { pending } = await pendingWith()

      renderHome(vi.fn(), pending, undefined, true)

      await waitFor(() => expect(bandFor('Alpha')).toBeDefined())
      expect(bandFor('Alpha')!.textContent).toMatch(/has 2 new items/)
      expect(vi.mocked(api.checkForUpdates).mock.calls).toEqual([['a', false], ['d', false]])
    })

    it('says nothing in any outcome: found, nothing new, one list failing, every list failing', async () => {
      for (const outcome of ['found', 'nothing', 'one fails', 'all fail'] as const) {
        setupLists([two('a', 'Alpha'), two('b', 'Bravo')])
        vi.mocked(api.checkForUpdates).mockImplementation(async (id) => {
          if (outcome === 'all fail' || (outcome === 'one fails' && id === 'a')) throw new Error('Source is down')

          return found(outcome === 'nothing' ? 0 : 1)
        })
        const { pending } = await pendingWith()
        renderHome(vi.fn(), pending, undefined, true)
        await waitFor(() => expect(api.checkForUpdates).toHaveBeenCalledTimes(2))
        await act(async () => await new Promise((resolve) => setTimeout(resolve, 20)))

        expect(toasts(), outcome).toHaveLength(0)
        cleanup()
        vi.clearAllMocks()
      }
    })

    it('does not run again when Home becomes the top layer again', async () => {
      setupLists([two('a', 'Alpha')])
      vi.mocked(api.checkForUpdates).mockResolvedValue(found(0))
      const { pending } = await pendingWith()

      function Harness() {
        const layerStack = useLayerStack()

        return (
          <>
            <button onClick={() => layerStack.push({ id: 'x', kind: 'list', tabLabel: 'x', content: '/x' })}>cover home</button>
            <button onClick={() => layerStack.popToIndex(0)}>back to home</button>
            <Home onMediaTypesLoaded={vi.fn()} pendingUpdates={pending} startupCheck />
          </>
        )
      }

      render(
        <LiveRegionProvider>
          <ToastProvider>
            <LayerStackProvider home={{ id: 'home', kind: 'home', tabLabel: 'My Lists', content: '/' }}>
              <Harness />
            </LayerStackProvider>
          </ToastProvider>
        </LiveRegionProvider>,
      )
      await waitFor(() => expect(api.checkForUpdates).toHaveBeenCalledTimes(1))
      vi.mocked(api.lists).mockClear()

      act(() => screen.getByText('cover home').click())
      act(() => screen.getByText('back to home').click())
      await waitFor(() => expect(api.lists).toHaveBeenCalled())
      await act(async () => await new Promise((resolve) => setTimeout(resolve, 20)))

      expect(api.checkForUpdates).toHaveBeenCalledTimes(1)
    })

    it('does not start while the reader’s own check is running', async () => {
      setupLists([two('a', 'Alpha')])
      const { pending } = await pendingWith()
      pending.setChecking(true)

      renderHome(vi.fn(), pending, undefined, true)

      await waitFor(() => expect(screen.getByText('Alpha')).not.toBeNull())
      await act(async () => await new Promise((resolve) => setTimeout(resolve, 20)))
      expect(api.checkForUpdates).not.toHaveBeenCalled()
    })
  })

  it('checks nothing by itself when it opens', async () => {
    setupLists([two('a', 'Alpha')])
    const { pending } = await pendingWith()

    renderHome(vi.fn(), pending)

    await waitFor(() => expect(screen.getByText('Alpha')).not.toBeNull())
    expect(api.checkForUpdates).not.toHaveBeenCalled()
    expect(bands()).toHaveLength(0)
  })

  it('shows what an earlier check found, with the choice to apply or dismiss it', async () => {
    setupLists([two('a', 'Alpha')])
    const { pending } = await pendingWith({ a: 2 })

    renderHome(vi.fn(), pending)

    await waitFor(() => expect(bandFor('Alpha')).toBeDefined())
    const band = within(bandFor('Alpha')!)
    expect(band.getByText('Alpha', { selector: 'b' })).not.toBeNull()
    expect(bandFor('Alpha')!.textContent).toMatch(/has 2 new items/)
    expect(band.getByRole('button', { name: 'Update List' })).not.toBeNull()
    expect(band.getByRole('button', { name: 'Dismiss' })).not.toBeNull()
  })

  it('says "1 new item" for one', async () => {
    setupLists([two('a', 'Alpha')])
    const { pending } = await pendingWith({ a: 1 })

    renderHome(vi.fn(), pending)

    await waitFor(() => expect(bandFor('Alpha')!.textContent).toMatch(/has 1 new item/))
  })

  it('shows at most three bands, in the order the lists are shown, and the next when one is handled', async () => {
    setupLists([two('a', 'Alpha'), two('b', 'Bravo'), two('c', 'Charlie'), two('d', 'Delta')])
    const { pending } = await pendingWith({ a: 1, b: 1, c: 1, d: 1 })

    renderHome(vi.fn(), pending)

    await waitFor(() => expect(bands()).toHaveLength(3))
    expect(bands().map((b) => b.querySelector('b')!.textContent)).toEqual(['Alpha', 'Bravo', 'Charlie'])

    act(() => within(bandFor('Bravo')!).getByRole('button', { name: 'Dismiss' }).click())

    await waitFor(() => expect(bands().map((b) => b.querySelector('b')!.textContent)).toEqual(['Alpha', 'Charlie', 'Delta']))
  })

  it('picks the first three by how the lists are shown on screen, shelf by shelf, not by how they were stored', async () => {
    vi.mocked(api.mediaTypes).mockResolvedValue([
      { key: 'tv', label: 'TV Shows', sortOrder: 20, defaultDurationMinutes: 30, searchAvailable: true, previewable: true },
      { key: 'movie', label: 'Movies', sortOrder: 10, defaultDurationMinutes: 90, searchAvailable: true, previewable: true },
    ])
    vi.mocked(api.lists).mockResolvedValue([
      two('a', 'Alpha'),
      two('b', 'Bravo'),
      two('c', 'Charlie'),
      two('m', 'Movie One', { mediaType: 'movie' }),
    ])
    const { pending } = await pendingWith({ a: 1, b: 1, c: 1, m: 1 })

    renderHome(vi.fn(), pending)

    await waitFor(() => expect(bands()).toHaveLength(3))
    expect(bands().map((b) => b.querySelector('b')!.textContent)).toEqual(['Movie One', 'Alpha', 'Bravo'])
  })

  it('dismissing remembers the items the band covered, across a restart, so an automatic check leaves them out (58.5)', async () => {
    setupLists([two('a', 'Alpha')])
    const { pending, store } = await pendingWith({})
    await pending.set('a', 2, ['x:1', 'x:2'])
    renderHome(vi.fn(), pending)
    await waitFor(() => expect(bandFor('Alpha')).toBeDefined())

    act(() => within(bandFor('Alpha')!).getByRole('button', { name: 'Dismiss' }).click())
    await waitFor(() => expect(bands()).toHaveLength(0))

    expect(pending.dismissedKeys('a')).toEqual(['x:1', 'x:2'])
    const restarted = createPendingUpdates(store)
    await restarted.load()
    expect(restarted.dismissedKeys('a')).toEqual(['x:1', 'x:2'])
  })

  it('dismissing forgets the update, and it stays gone after a restart', async () => {
    setupLists([two('a', 'Alpha')])
    const { pending, store } = await pendingWith({ a: 2 })
    renderHome(vi.fn(), pending)
    await waitFor(() => expect(bandFor('Alpha')).toBeDefined())

    act(() => within(bandFor('Alpha')!).getByRole('button', { name: 'Dismiss' }).click())
    await waitFor(() => expect(bands()).toHaveLength(0))

    cleanup()
    const restarted = createPendingUpdates(store)
    await restarted.load()
    renderHome(vi.fn(), restarted)
    await waitFor(() => expect(screen.getByText('Alpha')).not.toBeNull())
    expect(bands()).toHaveLength(0)
  })

  it('remembers what a check found across a restart', async () => {
    setupLists([two('a', 'Alpha')])
    const store = memoryStore()
    const first = createPendingUpdates(store)
    await first.load()
    await first.set('a', 3)

    const restarted = createPendingUpdates(store)
    await restarted.load()
    renderHome(vi.fn(), restarted)

    await waitFor(() => expect(bandFor('Alpha')!.textContent).toMatch(/has 3 new items/))
  })

  it('forgets a pending update for a list that is gone', async () => {
    setupLists([two('a', 'Alpha')])
    const { pending } = await pendingWith({ a: 1, gone: 4 })

    renderHome(vi.fn(), pending)

    await waitFor(() => expect(Object.keys(pending.get())).toEqual(['a']))
  })

  describe('Update List', () => {
    it('adds what is new as arrivals, right from Home, and says so', async () => {
      setupLists([two('a', 'Alpha')])
      const items = found(2).newItems
      vi.mocked(api.checkForUpdates).mockResolvedValue({ ...found(2), newItems: items })
      vi.mocked(api.importItems).mockResolvedValue([])
      const { pending } = await pendingWith({ a: 2 })
      renderHome(vi.fn(), pending)
      await waitFor(() => expect(bandFor('Alpha')).toBeDefined())
      vi.mocked(api.lists).mockClear()

      act(() => within(bandFor('Alpha')!).getByRole('button', { name: 'Update List' }).click())

      await waitFor(() => expect(bands()).toHaveLength(0))
      expect(api.importItems).toHaveBeenCalledWith('a', items, 'import', true)
      expect(await screen.findAllByText('Added 2 new items to “Alpha”')).not.toHaveLength(0)
      // The row gets its N NEW badge from a fresh read.
      await waitFor(() => expect(api.lists).toHaveBeenCalled())
    })

    it('says so, and adds nothing, when the source has nothing new any more', async () => {
      setupLists([two('a', 'Alpha')])
      vi.mocked(api.checkForUpdates).mockResolvedValue(found(0))
      const { pending } = await pendingWith({ a: 2 })
      renderHome(vi.fn(), pending)
      await waitFor(() => expect(bandFor('Alpha')).toBeDefined())

      act(() => within(bandFor('Alpha')!).getByRole('button', { name: 'Update List' }).click())

      expect(await screen.findAllByText('Nothing new up there')).not.toHaveLength(0)
      expect(api.importItems).not.toHaveBeenCalled()
      expect(bands()).toHaveLength(0)
    })

    it('keeps the band and says why when the update fails', async () => {
      setupLists([two('a', 'Alpha')])
      vi.mocked(api.checkForUpdates).mockRejectedValue(new Error('Source is down'))
      const { pending } = await pendingWith({ a: 2 })
      renderHome(vi.fn(), pending)
      await waitFor(() => expect(bandFor('Alpha')).toBeDefined())

      act(() => within(bandFor('Alpha')!).getByRole('button', { name: 'Update List' }).click())

      expect(await screen.findAllByText('Source is down')).not.toHaveLength(0)
      expect(bandFor('Alpha')).toBeDefined()
    })

    it('cannot be pressed twice while it works', async () => {
      setupLists([two('a', 'Alpha')])
      let release!: () => void
      vi.mocked(api.checkForUpdates).mockReturnValue(new Promise((resolve) => (release = () => resolve(found(0)))))
      const { pending } = await pendingWith({ a: 2 })
      renderHome(vi.fn(), pending)
      await waitFor(() => expect(bandFor('Alpha')).toBeDefined())

      act(() => within(bandFor('Alpha')!).getByRole('button', { name: 'Update List' }).click())
      const again = within(bandFor('Alpha')!).getByRole('button', { name: /Update List|Updating/ }) as HTMLButtonElement

      expect(again.disabled).toBe(true)
      await act(async () => release())
    })
  })

  describe('the Check for updates button', () => {
    const press = () => act(() => screen.getByRole('button', { name: 'Check for updates' }).click())

    it('checks every list that has a source, and no other', async () => {
      setupLists([two('a', 'Alpha'), list({ id: 'b', title: 'Bravo', externalRef: null }), two('c', 'Charlie')])
      vi.mocked(api.checkForUpdates).mockResolvedValue(found(0))
      const { pending } = await pendingWith()
      renderHome(vi.fn(), pending)
      await waitFor(() => expect(screen.getByText('Alpha')).not.toBeNull())

      press()

      await waitFor(() => expect(api.checkForUpdates).toHaveBeenCalledTimes(2))
      expect(vi.mocked(api.checkForUpdates).mock.calls).toEqual([['a', false], ['c', false]])
    })

    it('leaves out a Complete list, whose source can add nothing (BL-130)', async () => {
      setupLists([two('a', 'Alpha'), two('b', 'Bravo', { status: 'complete' }), two('c', 'Charlie', { status: null })])
      vi.mocked(api.checkForUpdates).mockResolvedValue(found(0))
      const { pending } = await pendingWith()
      renderHome(vi.fn(), pending)
      await waitFor(() => expect(screen.getByText('Alpha')).not.toBeNull())

      press()

      await waitFor(() => expect(api.checkForUpdates).toHaveBeenCalledTimes(2))
      expect(vi.mocked(api.checkForUpdates).mock.calls).toEqual([['a', false], ['c', false]])
    })

    it('shows each band as its list is answered, while the others are still being looked at', async () => {
      setupLists([two('a', 'Alpha'), two('b', 'Bravo')])
      let releaseSecond!: () => void
      vi.mocked(api.checkForUpdates)
        .mockResolvedValueOnce(found(2))
        .mockReturnValueOnce(new Promise((resolve) => (releaseSecond = () => resolve(found(1)))))
      const { pending } = await pendingWith()
      renderHome(vi.fn(), pending)
      await waitFor(() => expect(screen.getByText('Alpha')).not.toBeNull())

      press()

      await waitFor(() => expect(bandFor('Alpha')).toBeDefined())
      expect(bandFor('Bravo')).toBeUndefined()
      const checking = screen.getByRole('button', { name: 'Checking for updates…' }) as HTMLButtonElement
      expect(checking.disabled).toBe(true)
      expect(checking.getAttribute('aria-label')).toBe('Checking for updates…')
      expect(document.querySelector('.q-home-actions .q-spin')).not.toBeNull()

      await act(async () => releaseSecond())
      await waitFor(() => expect(bandFor('Bravo')).toBeDefined())
      const idle = screen.getByRole('button', { name: 'Check for updates' }) as HTMLButtonElement
      expect(idle.disabled).toBe(false)
      expect(idle.getAttribute('aria-label')).toBe('Check for updates')
    })

    it('looks at lists of different sources together and never two of one source (BL-054)', async () => {
      const types: MediaType[] = [
        { key: 'tv', label: 'TV Shows', sortOrder: 1, defaultDurationMinutes: 30, searchAvailable: true, previewable: true, sourceName: 'TMDB' },
        { key: 'music', label: 'Music', sortOrder: 2, defaultDurationMinutes: 40, searchAvailable: true, previewable: true, sourceName: 'MusicBrainz' },
      ]
      vi.mocked(api.mediaTypes).mockResolvedValue(types)
      vi.mocked(api.lists).mockResolvedValue([
        two('a', 'Alpha', { mediaType: 'tv', source: 'api' }),
        two('b', 'Bravo', { mediaType: 'music', source: 'api' }),
        two('c', 'Charlie', { mediaType: 'tv', source: 'canonical' }),
        two('d', 'Delta', { mediaType: 'tv', source: 'api' }),
      ])
      const open = new Map<string, () => void>()
      const started: string[] = []
      vi.mocked(api.checkForUpdates).mockImplementation(
        (id: string) =>
          new Promise((resolve) => {
            started.push(id)
            open.set(id, () => resolve(found(0)))
          }),
      )
      const { pending } = await pendingWith()
      renderHome(vi.fn(), pending)
      await waitFor(() => expect(screen.getByText('Alpha')).not.toBeNull())

      press()

      // TMDB, MusicBrainz and the library go together; Delta is TMDB too, so it waits for Alpha.
      await waitFor(() => expect(started).toEqual(['a', 'b', 'c']))
      await act(async () => open.get('a')!())
      await waitFor(() => expect(started).toEqual(['a', 'b', 'c', 'd']))
      await act(async () => {
        for (const release of open.values()) release()
      })
    })

    it('answers "No updates found" when there is nothing anywhere', async () => {
      setupLists([two('a', 'Alpha')])
      vi.mocked(api.checkForUpdates).mockResolvedValue(found(0))
      const { pending } = await pendingWith()
      renderHome(vi.fn(), pending)
      await waitFor(() => expect(screen.getByText('Alpha')).not.toBeNull())

      press()

      expect(await screen.findAllByText('Nothing new up there')).not.toHaveLength(0)
    })

    it('brings back an update that was dismissed: an explicit check shows everything available', async () => {
      setupLists([two('a', 'Alpha')])
      vi.mocked(api.checkForUpdates).mockResolvedValue(found(2))
      const { pending } = await pendingWith()
      renderHome(vi.fn(), pending)
      await waitFor(() => expect(screen.getByText('Alpha')).not.toBeNull())
      press()
      await waitFor(() => expect(bandFor('Alpha')).toBeDefined())
      act(() => within(bandFor('Alpha')!).getByRole('button', { name: 'Dismiss' }).click())
      await waitFor(() => expect(bands()).toHaveLength(0))

      press()

      await waitFor(() => expect(bandFor('Alpha')).toBeDefined())
    })

    it('reports the lists it could not reach, once, and still shows what it found', async () => {
      setupLists([two('a', 'Alpha'), two('b', 'Bravo'), two('c', 'Charlie')])
      vi.mocked(api.checkForUpdates)
        .mockResolvedValueOnce(found(1))
        .mockRejectedValueOnce(new Error('Source is down'))
        .mockResolvedValueOnce(found(3))
      const { pending } = await pendingWith()
      renderHome(vi.fn(), pending)
      await waitFor(() => expect(screen.getByText('Alpha')).not.toBeNull())

      press()

      expect(await screen.findAllByText("Couldn't check 1 list: Bravo")).not.toHaveLength(0)
      expect(bandFor('Alpha')).toBeDefined()
      expect(bandFor('Charlie')).toBeDefined()
    })
  })

  describe('Finalizer', () => {
    const finalizer = () => screen.getByRole('button', { name: 'Finalizer' })
    const tired = () => screen.getByRole('button', { name: "I'm Tired, Boss" })

    async function ready() {
      vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
      vi.mocked(api.lists).mockResolvedValue([list(), list({ id: 'list-2', title: 'The Wire' })])
      vi.mocked(api.finalizer).mockResolvedValue({
        picks: [
          {
            list: list({ id: 'list-2', title: 'The Wire' }),
            nextItem: { id: 'i', title: 'Pilot', timeToConsumeMinutes: 58 } as never,
            score: 1,
            factors: { status_band: 1, completion_percent: 1 },
          },
        ],
      })
      vi.mocked(api.tiredBoss).mockResolvedValue({ picks: [] })
      renderHome()
      await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
    }

    afterEach(() => preferences.clear())

    it('opens its sheet, lights its button, and a second click closes it', async () => {
      await ready()

      fireEvent.click(finalizer())
      expect(await screen.findByText('Finish Him!')).toBeTruthy()
      expect(await screen.findByText('Pilot')).toBeTruthy()
      expect(finalizer().getAttribute('aria-pressed')).toBe('true')
      expect(tired().getAttribute('aria-pressed')).toBe('false')

      fireEvent.click(finalizer())
      await waitFor(() => expect(screen.queryByText('Finish Him!')).toBeNull())
    })

    it('replaces the other sheet rather than stacking on it', async () => {
      preferences.set('lastOpenedList', 'list-1')
      await ready()

      fireEvent.click(tired())
      expect(await screen.findByText('And Now For Something Completely Different')).toBeTruthy()
      fireEvent.click(finalizer())

      expect(await screen.findByText('Finish Him!')).toBeTruthy()
      expect(screen.queryByText('And Now For Something Completely Different')).toBeNull()
      expect(tired().getAttribute('aria-pressed')).toBe('false')
      expect(document.querySelectorAll('.q-sheet')).toHaveLength(1)
    })

    it('draws the scrim (H-028) in the anchor, before the sheet and hidden from a screen reader, only while a sheet is open', async () => {
      preferences.set('lastOpenedList', 'list-1')
      await ready()
      expect(document.querySelector('.q-scrim')).toBeNull()

      fireEvent.click(finalizer())
      await screen.findByText('Finish Him!')

      const scrim = document.querySelector('.q-help-anchor > .q-scrim')!
      expect(scrim).not.toBeNull()
      expect(scrim.getAttribute('aria-hidden')).toBe('true')
      expect(scrim.nextElementSibling?.classList.contains('q-sheet')).toBe(true)
      expect(document.querySelectorAll('.q-scrim')).toHaveLength(1)

      fireEvent.click(finalizer())
      await waitFor(() => expect(screen.queryByText('Finish Him!')).toBeNull())
      expect(document.querySelector('.q-scrim')).toBeNull()
    })

    it('keeps the very same scrim while one sheet replaces another, so its fade is not run again (H-028)', async () => {
      preferences.set('lastOpenedList', 'list-1')
      await ready()

      fireEvent.click(tired())
      await screen.findByText('And Now For Something Completely Different')
      const before = document.querySelector('.q-scrim')
      expect(before).not.toBeNull()

      fireEvent.click(finalizer())
      await screen.findByText('Finish Him!')

      expect(document.querySelector('.q-scrim')).toBe(before)
    })

    it('Open The List opens that list’s layer and closes the sheet', async () => {
      await ready()
      fireEvent.click(finalizer())
      await screen.findByText('Pilot')

      fireEvent.click(screen.getByRole('button', { name: 'Open List' }))

      expect(screen.getByTestId('stack').textContent).toBe('home:home,list:list-list-2')
      await waitFor(() => expect(screen.queryByText('Finish Him!')).toBeNull())
    })
  })

  describe('Just One Fix', () => {
    const button = () => screen.getByRole('button', { name: 'Just One Fix' })

    async function ready() {
      vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
      vi.mocked(api.lists).mockResolvedValue([list(), list({ id: 'list-2', title: 'The Wire' })])
      vi.mocked(api.justOneFix).mockResolvedValue({
        picks: [
          {
            list: list({ id: 'list-2', title: 'The Wire' }),
            nextItem: { id: 'i', title: 'A short one', timeToConsumeMinutes: 7 } as never,
            score: 1,
            factors: { item_minutes: 1 },
          },
        ],
      })
      renderHome()
      await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
    }

    it('opens its sheet with the shortest item, lights its button, and a second click closes it', async () => {
      await ready()

      fireEvent.click(button())
      expect(await screen.findByText('A short one')).toBeTruthy()
      expect(screen.getByText('Shortest unfinished item you have -- 7m and it\'s done')).toBeTruthy()
      expect(button().getAttribute('aria-pressed')).toBe('true')

      fireEvent.click(button())
      await waitFor(() => expect(screen.queryByText('A short one')).toBeNull())
    })

    it('Open The List opens that list’s layer and closes the sheet', async () => {
      await ready()
      fireEvent.click(button())
      await screen.findByText('A short one')

      fireEvent.click(screen.getByRole('button', { name: 'Open List' }))

      expect(screen.getByTestId('stack').textContent).toBe('home:home,list:list-list-2')
      await waitFor(() => expect(screen.queryByText('A short one')).toBeNull())
    })
  })

  describe('Surprise Me', () => {
    const button = () => screen.getByRole('button', { name: 'Surprise Me' })

    async function ready() {
      // Reduced motion: the spin lands at once.
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), addEventListener() {}, removeEventListener() {} }))
      vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
      vi.mocked(api.lists).mockResolvedValue([list()])
      vi.mocked(api.libraryUntracked).mockResolvedValue({
        entries: [{ externalRef: 'canonical:lists/tv/wire.yaml', title: 'The Wire', category: 'tv', itemCount: 60 }],
        reachable: true,
      })
      renderHome()
      await waitFor(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
    }

    afterEach(() => vi.unstubAllGlobals())

    it('opens its sheet, lights its button, and a second click closes it', async () => {
      await ready()

      fireEvent.click(button())
      expect(await screen.findByText('Hold My Beer')).toBeTruthy()
      expect(button().getAttribute('aria-pressed')).toBe('true')

      fireEvent.click(button())
      await waitFor(() => expect(screen.queryByText('Hold My Beer')).toBeNull())
    })

    it('This One opens the preview of that list, in the category it belongs to, and closes the sheet', async () => {
      await ready()
      fireEvent.click(button())
      fireEvent.click(await screen.findByRole('button', { name: 'Spin To Win!' }))
      fireEvent.click(await screen.findByRole('button', { name: 'This One' }))

      expect(screen.getByTestId('stack').textContent).toBe('home:home,preview:preview-canonical:lists/tv/wire.yaml')
      const content = screen.getByTestId('content').textContent!
      expect(content).toContain('/lists/preview')
      expect(content).toContain('mediaType=tv')
      expect(decodeURIComponent(content)).toContain('canonical:lists/tv/wire.yaml')
      await waitFor(() => expect(screen.queryByText('Hold My Beer')).toBeNull())
    })
  })

  describe('while a list is having its lengths looked up (15.7)', () => {
    afterEach(() => vi.useRealTimers())
    // A test that stops half-way must not leave its queued answers (mockResolvedValueOnce) for the next one: clearAllMocks keeps them.
    beforeEach(() => vi.mocked(api.lists).mockReset())

    // Testing Library's waitFor looks again on a setInterval, which these tests fake (the screen's own poll is that interval): it would
    // then look again only when the DOM changes, and a read that was merely CALLED changes nothing. How soon the call comes depends on
    // how busy the machine is (React schedules the effect after the act() flush), so on a slow runner the first look can be too early
    // and nothing prompts a second one. This looks again on a real timer (setTimeout is not faked here).
    async function until(check: () => void, timeoutMs = 3000): Promise<void> {
      const end = Date.now() + timeoutMs
      for (;;) {
        try {
          check()

          return
        } catch (error) {
          if (Date.now() > end) throw error
          await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 10))
          })
        }
      }
    }

    const filling = (pending: number) => list({ title: 'Pixar', stats: { ...list().stats, totalItems: 100, consumedItems: 0, timeRemainingMinutes: 12000, runtimesPending: pending } })

    it('shows the time left as approximate, and reads the lists again by itself until nothing is pending', async () => {
      // Only the interval is faked, so the screen's own waiting still works.
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
      vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
      vi.mocked(api.lists).mockResolvedValueOnce([filling(60)]).mockResolvedValueOnce([filling(20)]).mockResolvedValue([filling(0)])

      renderHome()

      // The time is in the tooltip of the row's bar, percentage and count (H-024), not on the row.
      const tip = async () => hoverTooltip(document.querySelector('.q-home-cluster')!)
      await until(() => expect(document.querySelector('.q-home-cluster')).not.toBeNull())
      expect(await tip()).toBe('≈200h left · Looking up runtimes: 60 still to go')
      expect(api.lists).toHaveBeenCalledTimes(1)

      await act(async () => void vi.advanceTimersByTime(3000))
      await until(() => expect(api.lists).toHaveBeenCalledTimes(2))
      expect(await tip()).toBe('≈200h left · Looking up runtimes: 20 still to go')

      await act(async () => void vi.advanceTimersByTime(3000))
      await until(() => expect(api.lists).toHaveBeenCalledTimes(3))
      await act(async () => undefined)
      expect(await tip()).toBe('200h left')

      await act(async () => void vi.advanceTimersByTime(30_000))
      expect(api.lists).toHaveBeenCalledTimes(3)
    })

    it('does not read the lists again by itself when nothing is pending', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
      vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
      vi.mocked(api.lists).mockResolvedValue([list()])

      renderHome()
      await until(() => expect(screen.getByText('Breaking Bad')).not.toBeNull())
      await act(async () => void vi.advanceTimersByTime(30_000))

      expect(api.lists).toHaveBeenCalledTimes(1)
    })
  })
})

describe('Home forgets what the app remembered about lists that are gone (BL-150)', () => {
  beforeEach(() => {
    resetForgetDeletedListsOnce()
    preferences.set('skin', 'dark')
    preferences.set('list:list-1:collapsed', '["A"]')
    preferences.set('list:gone:collapsed', '["A","B"]')
    preferences.set('list:gone:focus', 'row-9')
  })
  afterEach(() => preferences.clear())

  it('removes the keys of a list that is not there after the first good read, and keeps every other key', async () => {
    vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
    vi.mocked(api.lists).mockResolvedValue([list()])

    renderHome()

    await waitFor(() => expect(preferences.has('list:gone:collapsed')).toBe(false))
    expect([...preferences.keys()].sort()).toEqual(['list:list-1:collapsed', 'skin'])
  })

  it('removes nothing when the lists cannot be read', async () => {
    vi.mocked(api.mediaTypes).mockRejectedValue(new Error('down'))
    vi.mocked(api.lists).mockRejectedValue(new Error('down'))

    renderHome()

    await screen.findByText(/Couldn.t load/)
    expect(preferences.has('list:gone:collapsed')).toBe(true)
    expect(preferences.has('list:list-1:collapsed')).toBe(true)
  })

  it('sweeps once per start: a list deleted later keeps its state until the next start, for the Undo', async () => {
    vi.mocked(api.mediaTypes).mockResolvedValue(MEDIA_TYPES)
    vi.mocked(api.lists).mockResolvedValue([list(), list({ id: 'list-2', title: 'Second' })])
    preferences.set('list:list-2:collapsed', '["A"]')
    renderHome()
    await waitFor(() => expect(preferences.has('list:gone:collapsed')).toBe(false))

    vi.mocked(api.lists).mockResolvedValue([list()])
    act(() => notifyListsChanged())
    await waitFor(() => expect(screen.queryByText('Second')).toBeNull())

    expect(preferences.has('list:list-2:collapsed')).toBe(true)
  })
})

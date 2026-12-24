// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { api, type ListGroup, type ListItem, type MediaListDetail, type MediaType } from '../../lib/api.js'
import { createPendingUpdates } from '../../lib/pendingUpdates.js'
import { en } from '../../locale/en.js'
import { LiveRegionProvider } from '../../components/quantum/LiveRegion/LiveRegion.js'
import { OverlayManagerProvider, useEscLadder } from '../../components/quantum/overlay/OverlayManagerContext.js'
import { ToastProvider } from '../../components/quantum/Toast/Toast.js'
import { ListScreen } from './ListScreen.js'
import { hoverTooltip } from '../../components/quantum/Tooltip/hoverTooltip.js'

/** The filter bar on the list screen (task 10.24): text, facets from the category's convention, fold-all. */

const store = new Map<string, string>()

vi.mock('../../lib/preferences/store.js', () => ({
  getPreferencesStore: () => ({
    get: async (key: string) => store.get(key),
    set: async (key: string, value: string) => void store.set(key, value),
  }),
  listPreferenceKey: (listId: string, key: string) => `list:${listId}:${key}`,
}))

vi.mock('../../lib/api.js', () => ({
  ApiError: class extends Error {},
  api: { list: vi.fn(), restoreOrder: vi.fn(), resetOrder: vi.fn(), setConsumed: vi.fn(), setConsumedMany: vi.fn(), restoreConsumed: vi.fn(), itemSource: vi.fn(), updateItem: vi.fn() },
}))

const TYPES: MediaType[] = [
  {
    key: 'game',
    label: 'Games',
    sortOrder: 1,
    defaultDurationMinutes: 600,
    searchAvailable: true,
    previewable: true,
    facets: [{ key: 'platform', label: 'Platform' }],
  },
  {
    key: 'mega',
    label: 'Mega',
    sortOrder: 3,
    defaultDurationMinutes: 120,
    searchAvailable: true,
    previewable: true,
    facets: [{ key: 'type', label: 'Medium', values: [{ tag: 'game', label: 'Game' }, { tag: 'movie', label: 'Movie' }] }],
  },
  { key: 'tv', label: 'TV Shows', sortOrder: 2, defaultDurationMinutes: 30, searchAvailable: true, previewable: true },
  {
    key: 'music',
    label: 'Music',
    sortOrder: 4,
    defaultDurationMinutes: 45,
    searchAvailable: true,
    previewable: true,
    facets: [
      {
        key: 'type',
        label: 'Type',
        keepOrder: true,
        prevails: 'Compilation',
        values: ['Album', { tag: 'Mini', label: 'Mini', aliases: ['EP', 'Single'] }, { tag: 'Compilation', label: 'Compilation', short: 'Comp', aliases: ['Comp'] }],
      },
      { key: 'extra', label: 'Recording', flag: true, values: ['Live'], restLabel: 'Studio' },
    ],
  },
]

const item = (id: string, title: string, orderIndex: number, group: string | null, tags: string[] | null): ListItem => ({
  id,
  listId: 'L1',
  title,
  orderIndex,
  timeToConsumeMinutes: 30,
  timeToConsumeIsEstimated: false,
  consumedAt: null,
  source: 'import',
  year: null,
  group,
  tags,
  notes: null,
  yearUnk: 0,
  isNew: false,
})

/** Loose "Prologue", then Main (AC1 AC2 AC3), then Handhelds (Chronicles, Bloodlines). */
function list(mediaType = 'game'): MediaListDetail {
  return {
    id: 'L1',
    title: 'Assassin’s Creed',
    description: null,
    mediaType,
    source: 'api',
    externalRef: null,
    status: null,
    createdAt: '',
    updatedAt: '',
    stats: {} as never,
    items: [
      item('p', 'Prologue', 0, null, null),
      item('ac1', 'Assassin’s Creed', 1, 'Main', ['PS3', 'X360', 'PC']),
      item('ac2', 'Assassin’s Creed II', 2, 'Main', ['PS3', 'X360', 'PC']),
      item('ac3', 'Revelations', 3, 'Main', ['PS3', 'X360']),
      item('ch', 'Altaïr’s Chronicles', 4, 'Handhelds', ['NDS']),
      item('bl', 'Bloodlines', 5, 'Handhelds', ['PSP']),
    ],
    groups: [
      { id: 'gm', listId: 'L1', name: 'Main', orderIndex: 0 } as ListGroup,
      { id: 'gh', listId: 'L1', name: 'Handhelds', orderIndex: 1 } as ListGroup,
    ],
  } as MediaListDetail
}

beforeEach(() => {
  store.clear()
  vi.mocked(api.list).mockResolvedValue(list())
  vi.mocked(api.restoreOrder).mockResolvedValue(undefined)
  vi.mocked(api.itemSource).mockResolvedValue({ sourced: false, tags: null })
  vi.mocked(api.setConsumedMany).mockResolvedValue({ restore: { items: [] } })
})
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  popLayer.mockReset()
})

/** The app's real Esc ladder around the list, with the layer pop as a mock. */
const popLayer = vi.fn()
function Ladder() {
  useEscLadder(popLayer)
  return null
}

async function open(mediaType = 'game', tweak?: (detail: MediaListDetail) => void, active?: boolean) {
  const detail = list(mediaType)
  tweak?.(detail)
  vi.mocked(api.list).mockResolvedValue(detail)
  render(
    <LiveRegionProvider>
      <ToastProvider>
        <OverlayManagerProvider>
          <Ladder />
          <ListScreen
            listId="L1"
            mediaTypes={TYPES}
            {...(active === undefined ? {} : { active })}
            pendingUpdates={createPendingUpdates({ get: async () => undefined, set: async () => {} })}
          />
        </OverlayManagerProvider>
      </ToastProvider>
    </LiveRegionProvider>,
  )
  await screen.findByText((_, element) => element?.tagName === 'H1' && (element.textContent ?? '').startsWith('Assassin’s Creed'))
  await act(async () => {})
}

const rowIds = () => Array.from(document.querySelectorAll('[data-row-id]')).map((row) => (row as HTMLElement).dataset['rowId'])
const row = (id: string) => document.querySelector(`[data-row-id="${id}"]`) as HTMLElement
const type = (value: string) => fireEvent.change(screen.getByPlaceholderText('Filter items…'), { target: { value } })
const bar = () => document.querySelector('.q-filterbar') as HTMLElement
/** A facet option, in the popover of whichever dropdown has it (every value facet is one, H-023), opened if need be. */
const facet = (name: string) => {
  const found = () => {
    const dialog = screen.queryByRole('dialog')
    return dialog ? within(dialog).queryByRole('button', { name }) : null
  }
  if (found()) return found()!
  for (const summary of Array.from(bar().querySelectorAll<HTMLElement>('.q-facet-summary'))) {
    fireEvent.click(summary)
    if (found()) return found()!
    fireEvent.click(summary)
  }
  throw new Error(`no facet option named ${name}`)
}

describe('the bar', () => {
  it('shows the note and the facets the list has values for, in canonical order', async () => {
    await open()

    expect(within(bar()).getByText('6 items')).toBeTruthy()
    // Every value facet is a dropdown (H-023); its chips are in the popover.
    fireEvent.click(within(bar()).getByRole('button', { name: 'Platform: All' }))
    const labels = Array.from(screen.getByRole('dialog').querySelectorAll('.q-facet button')).map((button) => button.textContent)
    // Old tags (PC, NDS) read as today's codes (10.24c); the buttons run A to Z, then Untagged.
    expect(labels).toEqual(['All', 'DS', 'PS3', 'PSP', 'WIN', 'X360', '(unknown)'])
  })

  it('sits below the coloured header block, not inside it (prototype: the header ends at its rule)', async () => {
    await open()

    expect(bar().closest('.q-list-head')).toBeNull()
    // Straight under it, in the region a whole-list rewrite holds (H-012), as the first thing in it.
    expect(document.querySelector('.q-list-head')!.nextElementSibling).toBe(bar().parentElement)
    expect(bar().parentElement!.classList.contains('q-hold')).toBe(true)
    expect(bar().parentElement!.firstElementChild).toBe(bar())
  })

  it('shows no facets for a category without a convention, only the text field', async () => {
    await open('tv')

    expect(bar().querySelector('.q-facet')).toBeNull()
    expect(screen.getByPlaceholderText('Filter items…')).toBeTruthy()
  })
})

describe('filtering', () => {
  it('hides rows whose title does not match, keeping the order, and says how many are shown', async () => {
    await open()

    type('assassin')

    expect(rowIds()).toEqual(['gm', 'ac1', 'ac2'])
    expect(within(bar()).getByText('2 of 6 shown')).toBeTruthy()
  })

  it('a group keeps its own progress under a filter and says nothing about how many of its rows the filter leaves (H-010; the count was dropped, owner 2026-10-31)', async () => {
    await open()
    type('assassin')

    // The group's progress is the whole group's, unchanged.
    expect(within(row('gm')).queryByText(/shown/)).toBeNull()
    expect(within(row('gm')).getByText(/^0\/3$/)).toBeTruthy()
    expect(within(row('gm')).queryByText('2 of 3')).toBeNull()
  })

  it('opens a collapsed group that has a match, without remembering that it did', async () => {
    store.set('list:L1:collapsed', JSON.stringify(['Main']))
    await open()
    expect(rowIds()).not.toContain('ac1')

    type('assassin')

    expect(rowIds()).toContain('ac1')
    expect(store.get('list:L1:collapsed')).toBe(JSON.stringify(['Main']))

    type('')
    expect(rowIds()).not.toContain('ac1')
  })

  it('filters by a platform, and any selected platform matches', async () => {
    await open()

    fireEvent.click(facet('DS'))
    expect(rowIds()).toEqual(['gh', 'ch'])

    fireEvent.click(facet('WIN'))
    expect(rowIds()).toEqual(['gm', 'ac1', 'ac2', 'gh', 'ch'])
  })

  it('finds untagged rows, and All clears the facet', async () => {
    await open()

    fireEvent.click(facet('(unknown)'))
    expect(rowIds()).toEqual(['p'])

    fireEvent.click(facet('All'))
    expect(rowIds()).toEqual(['p', 'gm', 'ac1', 'ac2', 'ac3', 'gh', 'ch', 'bl'])
  })

  it('says so when nothing matches', async () => {
    await open()

    type('zzz')

    expect(screen.getByText('Nothing matches “zzz”')).toBeTruthy()
    expect(rowIds()).toEqual([])
  })

  it('quotes what was typed even while a facet is on', async () => {
    await open()

    fireEvent.click(facet('DS'))
    type('assassin')

    expect(screen.getByText('Nothing matches “assassin”')).toBeTruthy()
  })
})

describe('notes in the filter (H-003)', () => {
  const withNotes = (detail: MediaListDetail) => {
    detail.items.find((entry) => entry.id === 'ac2')!.userNote = 'Seen it with Mira'
    detail.items.find((entry) => entry.id === 'ch')!.notes = 'Mira rates this one'
    detail.items.find((entry) => entry.id === 'bl')!.userNote = 'Bloodlines is short'
  }
  const info = (id: string) => row(id).querySelector('button.info') as HTMLElement

  it('shows the items whose note has the text, lights their ⓘ and says whose note it is', async () => {
    await open('game', withNotes)

    type('mira')

    expect(rowIds().filter((id) => id !== undefined && id !== 'gm' && id !== 'gh')).toEqual(['ac2', 'ch'])
    expect(info('ac2').classList.contains('lit')).toBe(true)
    expect(await hoverTooltip(info('ac2'))).toBe('Your note matches the filter')
    expect(info('ch').classList.contains('lit')).toBe(true)
    expect(await hoverTooltip(info('ch'))).toBe('Curator note matches the filter')
    expect(within(bar()).getByText('2 of 6 shown')).toBeTruthy()
  })

  it('does not light the ⓘ of a row whose title has the text, even when its note has it too', async () => {
    await open('game', withNotes)

    type('bloodlines')

    expect(rowIds()).toContain('bl')
    expect(info('bl').classList.contains('lit')).toBe(false)
  })

  it('lights nothing when nothing is typed, and clearing the text puts the ⓘ back to normal', async () => {
    await open('game', withNotes)
    expect(info('ac2').classList.contains('lit')).toBe(false)

    type('mira')
    type('')

    expect(info('ac2').classList.contains('lit')).toBe(false)
    expect(info('ac2').getAttribute('aria-label')).toBe('Your note for Assassin’s Creed II')
  })

  it('opens a collapsed group that has a note match, as it does for a title match', async () => {
    await open('game', withNotes)

    type('rates this')

    expect(rowIds()).toContain('ch')
  })
})

describe('clearing the text (H-008)', () => {
  const field = () => screen.getByPlaceholderText('Filter items…') as HTMLInputElement
  const clear = () => screen.getByRole('button', { name: 'Clear filter' })

  it('the ✕ empties the field, shows the rows again, announces it and keeps the cursor in the field', async () => {
    await open()
    type('assassin')
    expect(rowIds()).toEqual(['gm', 'ac1', 'ac2'])
    field().focus()

    fireEvent.click(clear())

    expect(field().value).toBe('')
    expect(rowIds()).toEqual(['p', 'gm', 'ac1', 'ac2', 'ac3', 'gh', 'ch', 'bl'])
    expect(within(bar()).getByText('6 items')).toBeTruthy()
    await waitFor(() => expect(document.querySelector('.q-live')!.textContent).toBe('Filter cleared'))
    expect(document.activeElement).toBe(field())
    expect(screen.queryByRole('button', { name: 'Clear filter' })).toBeNull()
  })

  it('clears the text only: a chosen platform and Hide Completed keep their state', async () => {
    await open('game', (detail) => {
      detail.items.find((entry) => entry.id === 'ac3')!.consumedAt = '2026-01-01'
    })
    fireEvent.click(facet('X360'))
    act(() => within(bar()).getByRole('button', { name: en.quantum.list.filter.hideDone }).click())
    type('assassin')
    expect(rowIds()).toEqual(['gm', 'ac1', 'ac2'])

    fireEvent.click(clear())

    // The platform and Hide Completed still apply: ac1 and ac2 have X360, ac3 is done and hidden.
    expect(rowIds()).toEqual(['gm', 'ac1', 'ac2'])
    expect(within(bar()).getByRole('button', { name: en.quantum.list.filter.hideDone }).getAttribute('aria-pressed')).toBe('true')
    expect(within(bar()).getByRole('button', { name: /^Platform: X360/ })).toBeTruthy()
  })

  it('Esc in the field clears the text, announces it and keeps the platform and Hide Completed, as the ✕ does', async () => {
    await open('game', (detail) => {
      detail.items.find((entry) => entry.id === 'ac3')!.consumedAt = '2026-01-01'
    })
    fireEvent.click(facet('X360'))
    act(() => within(bar()).getByRole('button', { name: en.quantum.list.filter.hideDone }).click())
    type('assassin')

    // The Platform popover that picked X360 is still open: Esc closes it first, then clears the text.
    fireEvent.keyDown(field(), { key: 'Escape' })
    expect(field().value).toBe('assassin')
    fireEvent.keyDown(field(), { key: 'Escape' })

    expect(field().value).toBe('')
    expect(rowIds()).toEqual(['gm', 'ac1', 'ac2'])
    await waitFor(() => expect(document.querySelector('.q-live')!.textContent).toBe('Filter cleared'))
    expect(within(bar()).getByRole('button', { name: en.quantum.list.filter.hideDone }).getAttribute('aria-pressed')).toBe('true')
  })

  it('Esc in an empty field clears nothing and announces nothing: the list layer is popped, as before', async () => {
    await open()

    fireEvent.keyDown(field(), { key: 'Escape' })

    expect(document.querySelector('.q-live')!.textContent).toBe('')
    expect(popLayer).toHaveBeenCalledTimes(1)
  })

  it('Esc with text clears it and does not pop the list, wherever the cursor is, not only in the field (owner, 2026-10-15)', async () => {
    await open()
    type('assassin')
    // The cursor is elsewhere: on a row.
    row('ac1').focus()

    fireEvent.keyDown(row('ac1'), { key: 'Escape' })

    expect(field().value).toBe('')
    expect(popLayer).not.toHaveBeenCalled()
    await waitFor(() => expect(document.querySelector('.q-live')!.textContent).toBe('Filter cleared'))

    fireEvent.keyDown(row('ac1'), { key: 'Escape' })
    expect(popLayer).toHaveBeenCalledTimes(1)
  })

  it('with a popover open the order is: the popover, then the filter text, then the list', async () => {
    await open()
    type('assassin')
    fireEvent.click(within(bar()).getByRole('button', { name: /^Platform: / }))
    expect(screen.getByRole('dialog')).toBeTruthy()

    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(field().value).toBe('assassin')
    expect(popLayer).not.toHaveBeenCalled()

    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(field().value).toBe('')
    expect(popLayer).not.toHaveBeenCalled()

    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(popLayer).toHaveBeenCalledTimes(1)
  })

  it('Esc while a run holds the list closes the list: the filter text is not cleared under it, its field cannot be reached (H-012, 28.3)', async () => {
    let finish!: (value: { restore: { items: never[]; groups: never[] } }) => void
    vi.mocked(api.resetOrder).mockReturnValue(new Promise((resolve) => (finish = resolve)))
    await open()
    type('assassin')
    fireEvent.click(screen.getByRole('button', { name: 'List Actions' }))
    await waitFor(() => expect(document.querySelector('.q-pop')).not.toBeNull())
    fireEvent.click(within(document.querySelector('.q-pop') as HTMLElement).getByRole('button', { name: 'Reorder List' }))
    fireEvent.click(within(document.querySelector('.q-pop') as HTMLElement).getByRole('button', { name: 'Restore Source Order' }))
    await waitFor(() => expect(field().closest('[inert]')).not.toBeNull())

    fireEvent.keyDown(document.body, { key: 'Escape' })

    expect(field().value).toBe('assassin')
    expect(popLayer).toHaveBeenCalledTimes(1)
    await act(async () => finish({ restore: { items: [], groups: [] } }))
  })

  it('a list with another layer on top of it leaves its filter alone: Esc pops that layer', async () => {
    await open('game', undefined, false)
    type('assassin')

    fireEvent.keyDown(document.body, { key: 'Escape' })

    expect(field().value).toBe('assassin')
    expect(popLayer).toHaveBeenCalledTimes(1)
  })

  it('has no ✕ for an empty field', async () => {
    await open()

    expect(screen.queryByRole('button', { name: 'Clear filter' })).toBeNull()
  })
})

describe('Hide Completed (18.1)', () => {
  const doneOf = (...ids: string[]) => (detail: MediaListDetail) => {
    for (const entry of detail.items) if (ids.includes(entry.id)) entry.consumedAt = '2026-01-01'
  }
  const hideDone = () => within(bar()).getByRole('button', { name: en.quantum.list.filter.hideDone })

  it('hides the done items and any group left empty, and counts as filtering', async () => {
    await open('game', doneOf('ch', 'bl', 'ac1'))

    act(() => hideDone().click())

    expect(hideDone().getAttribute('aria-pressed')).toBe('true')
    expect(rowIds()).toEqual(['p', 'gm', 'ac2', 'ac3'])
    expect(within(bar()).getByText('3 of 6 shown')).toBeTruthy()
    // Hide Completed removes the done count's rows, but the group's own progress already says them: its header does not change (H-010).
    expect(within(row('gm')).queryByText(/shown/)).toBeNull()
    expect(within(row('gm')).getByText(/^1\/3$/)).toBeTruthy()

    act(() => hideDone().click())

    expect(rowIds()).toEqual(['p', 'gm', 'ac1', 'ac2', 'ac3', 'gh', 'ch', 'bl'])
  })

  it('leaves every group header\'s text exactly as it was (H-010)', async () => {
    await open('game', doneOf('ch', 'bl', 'ac1'))
    const headers = () => ['gm', 'gh'].map((id) => document.querySelector(`[data-row-id="${id}"]`)?.textContent ?? null)
    const before = headers()

    act(() => hideDone().click())

    // Handhelds is wholly done and goes; Main stays, with the text it had.
    expect(headers()[0]).toBe(before[0])
    expect(headers()[1]).toBeNull()
  })

  it('with a matching filter too, Hide Completed leaves the group header with its progress alone (H-010)', async () => {
    await open('game', doneOf('ac1'))
    type('assassin')
    expect(within(row('gm')).queryByText(/shown/)).toBeNull()

    act(() => hideDone().click())

    expect(rowIds()).toEqual(['gm', 'ac2'])
    expect(within(row('gm')).queryByText(/shown/)).toBeNull()
    expect(within(row('gm')).getByText(/^1\/3$/)).toBeTruthy()
  })

  it('leaves an item ticked while it is on where it is, until it is switched again', async () => {
    vi.mocked(api.setConsumed).mockResolvedValue({} as never)
    await open('game', doneOf('ac1'))
    act(() => hideDone().click())

    fireEvent.click(within(row('ac2')).getByText('Assassin’s Creed II'))

    expect(api.setConsumed).toHaveBeenCalledWith('L1', 'ac2', true)
    expect(rowIds()).toContain('ac2')

    act(() => hideDone().click())
    act(() => hideDone().click())

    expect(rowIds()).not.toContain('ac2')
  })

  it('is remembered for the list: on at the next opening, done items hidden from the first frame', async () => {
    await open('game', doneOf('ac1'))
    act(() => hideDone().click())
    await waitFor(() => expect(store.get('list:L1:hideDone')).toBe('on'))
    cleanup()

    await open('game', doneOf('ac1'))

    expect(hideDone().getAttribute('aria-pressed')).toBe('true')
    expect(rowIds()).not.toContain('ac1')

    act(() => hideDone().click())
    await waitFor(() => expect(store.get('list:L1:hideDone')).toBe('off'))
  })

  it('starts off for a list that never had it on', async () => {
    store.set('list:L2:hideDone', 'on')
    await open('game', doneOf('ac1'))

    expect(hideDone().getAttribute('aria-pressed')).toBe('false')
    expect(rowIds()).toContain('ac1')
  })

  it('says everything is done when nothing is left', async () => {
    await open('game', doneOf('p', 'ac1', 'ac2', 'ac3', 'ch', 'bl'))

    act(() => hideDone().click())

    expect(rowIds()).toEqual([])
    expect(screen.getByText('Everything in this list is done')).toBeTruthy()
    expect(screen.queryByText('Nothing matches this filter')).toBeNull()
  })

  it('still says nothing matches when the text finds nothing left', async () => {
    await open('game', doneOf('ac1', 'ac2'))
    act(() => hideDone().click())

    type('assassin')

    expect(screen.getByText('Nothing matches “assassin”')).toBeTruthy()
  })

  it('combines with the text: a done match stays hidden and does not open its group', async () => {
    await open('game', doneOf('ch'))
    act(() => hideDone().click())

    type('chronicles')

    expect(rowIds()).toEqual([])
  })
})

/**
 * BL-156 (owner, 2026-10-31): typed text opens a folded group that has a match, and the reader can still fold and open it. A fold the reader makes
 * while text is typed lasts, in memory, until the text is cleared (through any editing of it), and is never stored: the saved layout is what clearing the
 * text returns to. Before, a click only edited the stored set, which the forced-open groups ignored: nothing on screen changed, and the saved folds did.
 */
describe('folding a group while text is typed (BL-156)', () => {
  const key = 'list:L1:collapsed'
  const settle = () => act(async () => {})
  // 'l' shows Prologue, Revelations (Main) and Chronicles and Bloodlines (Handhelds).
  const ALL_FOR_L = ['p', 'gm', 'ac3', 'gh', 'ch', 'bl']

  it('shuts a group the text shows when its head is clicked, and opens it again', async () => {
    await open()
    type('l')
    expect(rowIds()).toEqual(ALL_FOR_L)

    fireEvent.click(row('gm'))
    expect(rowIds()).toEqual(['p', 'gm', 'gh', 'ch', 'bl'])
    expect(row('gm').getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(row('gm'))
    expect(rowIds()).toEqual(ALL_FOR_L)
    expect(row('gm').getAttribute('aria-expanded')).toBe('true')
  })

  it('does the same for Enter and for Space on the head', async () => {
    await open()
    type('l')

    fireEvent.keyDown(row('gh'), { key: 'Enter' })
    expect(rowIds()).toEqual(['p', 'gm', 'ac3', 'gh'])

    fireEvent.keyDown(row('gh'), { key: ' ' })
    expect(rowIds()).toEqual(ALL_FOR_L)
  })

  it('folds and opens a group that is saved as folded and was opened by the text, leaving the saved folds as they were', async () => {
    store.set(key, JSON.stringify(['Main']))
    await open()
    type('l')
    expect(rowIds()).toContain('ac3')

    fireEvent.click(row('gm'))
    expect(rowIds()).not.toContain('ac3')
    fireEvent.click(row('gm'))
    expect(rowIds()).toContain('ac3')
    await settle()

    expect(store.get(key)).toBe(JSON.stringify(['Main']))
  })

  it('writes nothing to the saved folds, and clearing the text returns to the saved layout', async () => {
    await open()
    await settle()
    const saved = store.get(key)
    type('l')

    fireEvent.click(row('gm'))
    fireEvent.click(row('gh'))
    await settle()
    expect(rowIds()).toEqual(['p', 'gm', 'gh'])
    expect(store.get(key)).toBe(saved)

    type('')
    expect(rowIds()).toEqual(['p', 'gm', 'ac1', 'ac2', 'ac3', 'gh', 'ch', 'bl'])
  })

  it('keeps the reader’s fold while the text changes, and drops it when the text is cleared', async () => {
    await open()
    type('r')
    expect(rowIds()).toEqual(['p', 'gm', 'ac1', 'ac2', 'ac3', 'gh', 'ch'])
    fireEvent.click(row('gm'))
    expect(rowIds()).toEqual(['p', 'gm', 'gh', 'ch'])

    type('re')
    expect(rowIds()).toEqual(['gm'])
    type('r')
    expect(rowIds()).toEqual(['p', 'gm', 'gh', 'ch'])

    type('')
    expect(rowIds()).toEqual(['p', 'gm', 'ac1', 'ac2', 'ac3', 'gh', 'ch', 'bl'])
    // Typing again starts from the rule: a group with a match is open.
    type('r')
    expect(rowIds()).toEqual(['p', 'gm', 'ac1', 'ac2', 'ac3', 'gh', 'ch'])
  })

  it('still folds a group by its head with no text typed, and saves it, as before', async () => {
    await open()

    fireEvent.click(row('gm'))
    expect(rowIds()).toEqual(['p', 'gm', 'gh', 'ch', 'bl'])
    await waitFor(() => expect(store.get(key)).toBe(JSON.stringify(['Main'])))

    fireEvent.click(row('gm'))
    await waitFor(() => expect(store.get(key)).toBe(JSON.stringify([])))
  })

  it('still folds and saves with only a platform chosen: facets open nothing, so nothing is forced', async () => {
    await open()
    fireEvent.click(facet('PSP'))
    expect(rowIds()).toContain('bl')

    fireEvent.click(row('gh'))
    expect(rowIds()).not.toContain('bl')
    await waitFor(() => expect(store.get(key)).toBe(JSON.stringify(['Handhelds'])))
  })
})

/** BL-156, task 45.2: Collapse / Expand under typed text act on the groups the text shows, in memory, and leave the saved folds alone. */
describe('Collapse and Expand while text is typed (BL-156)', () => {
  const key = 'list:L1:collapsed'
  const settle = () => act(async () => {})
  const fold = (name: 'Collapse' | 'Expand') => within(bar()).getByRole('button', { name })

  it('folds the groups the text shows, then opens them, and the button follows', async () => {
    await open()
    await settle()
    const saved = store.get(key)
    type('l')
    expect(rowIds()).toEqual(['p', 'gm', 'ac3', 'gh', 'ch', 'bl'])

    fireEvent.click(fold('Collapse'))
    expect(rowIds()).toEqual(['p', 'gm', 'gh'])
    fireEvent.click(fold('Expand'))
    expect(rowIds()).toEqual(['p', 'gm', 'ac3', 'gh', 'ch', 'bl'])
    await settle()

    expect(store.get(key)).toBe(saved)
  })

  it('judges the button on what is shown: saved folds the text has opened read Collapse, and folding them saves nothing', async () => {
    store.set(key, JSON.stringify(['Main', 'Handhelds']))
    await open()
    expect(within(bar()).getByRole('button', { name: 'Expand' })).toBeTruthy()

    type('l')
    expect(rowIds()).toEqual(['p', 'gm', 'ac3', 'gh', 'ch', 'bl'])
    fireEvent.click(fold('Collapse'))
    expect(rowIds()).toEqual(['p', 'gm', 'gh'])
    await settle()

    expect(store.get(key)).toBe(JSON.stringify(['Main', 'Handhelds']))
  })

  it('reads Collapse while any shown group is open, so a fold by hand and then the button finish the job', async () => {
    await open()
    type('l')
    fireEvent.click(row('gm'))
    expect(rowIds()).toEqual(['p', 'gm', 'gh', 'ch', 'bl'])

    fireEvent.click(fold('Collapse'))
    expect(rowIds()).toEqual(['p', 'gm', 'gh'])
    expect(within(bar()).getByRole('button', { name: 'Expand' })).toBeTruthy()
  })

  it('acts only on the groups the text shows, and clearing the text returns the saved layout, whatever was done', async () => {
    await open()
    type('chron')
    expect(rowIds()).toEqual(['gh', 'ch'])

    fireEvent.click(fold('Collapse'))
    expect(rowIds()).toEqual(['gh'])

    type('')
    expect(rowIds()).toEqual(['p', 'gm', 'ac1', 'ac2', 'ac3', 'gh', 'ch', 'bl'])
  })

  it('still folds every group and saves it with no text typed, as before', async () => {
    await open()

    fireEvent.click(fold('Collapse'))

    await waitFor(() => expect(store.get(key)).toBe(JSON.stringify(['Main', 'Handhelds'])))
    expect(rowIds()).toEqual(['p', 'gm', 'gh'])
  })
})

describe('fold all', () => {
  it('collapses every group while any is open, and remembers it', async () => {
    await open()

    fireEvent.click(within(bar()).getByRole('button', { name: 'Collapse' }))

    expect(rowIds()).toEqual(['p', 'gm', 'gh'])
    await waitFor(() => expect(store.get('list:L1:collapsed')).toBe(JSON.stringify(['Main', 'Handhelds'])))
    expect(within(bar()).getByRole('button', { name: 'Expand' })).toBeTruthy()
  })

  it('expands them all when every group is closed', async () => {
    store.set('list:L1:collapsed', JSON.stringify(['Main', 'Handhelds']))
    await open()

    fireEvent.click(within(bar()).getByRole('button', { name: 'Expand' }))

    expect(rowIds()).toEqual(['p', 'gm', 'ac1', 'ac2', 'ac3', 'gh', 'ch', 'bl'])
  })

  it('is not offered for a list with one group or none', async () => {
    const one = list()
    one.groups = [one.groups[0]!]
    one.items = one.items.filter((entry) => entry.group !== 'Handhelds')
    vi.mocked(api.list).mockResolvedValue(one)
    render(
      <LiveRegionProvider>
        <ToastProvider>
          <OverlayManagerProvider>
            <ListScreen listId="L1" mediaTypes={TYPES} pendingUpdates={createPendingUpdates({ get: async () => undefined, set: async () => {} })} />
          </OverlayManagerProvider>
        </ToastProvider>
      </LiveRegionProvider>,
    )
    await screen.findByText((_, element) => element?.tagName === 'H1' && (element.textContent ?? '').startsWith('Assassin’s Creed'))

    expect(within(bar()).queryByRole('button', { name: /Collapse all|Expand all/ })).toBeNull()
  })
})

describe('moving rows while filtered', () => {
  const shiftDown = (id: string) => {
    act(() => row(id).focus())
    fireEvent.keyDown(row(id), { key: 'ArrowDown', shiftKey: true })
  }

  it('Shift+↓ puts a row just past the next one that is shown', async () => {
    // ac2 (Xbox 360 only) is filtered out between ac1 and ac3: from ac1, one step goes after ac3.
    await open('game', (detail) => {
      detail.items.find((entry) => entry.id === 'ac2')!.tags = ['X360']
      detail.items.find((entry) => entry.id === 'ac3')!.tags = ['PC']
    })
    fireEvent.click(facet('WIN'))
    expect(rowIds()).toEqual(['gm', 'ac1', 'ac3'])

    shiftDown('ac1')

    await waitFor(() => expect(rowIds()).toEqual(['gm', 'ac3', 'ac1']))
    expect(api.restoreOrder).toHaveBeenCalledTimes(1)
    // Saved in full order: ac2 first, then ac3, then ac1.
    const saved = vi.mocked(api.restoreOrder).mock.calls[0]![1].items
    const order = new Map(saved.map((entry) => [entry.id, entry.orderIndex]))
    expect(order.get('ac3')!).toBeLessThan(order.get('ac1')!)
  })

  it('arrow keys walk only the rows that are shown', async () => {
    await open()
    fireEvent.click(facet('DS'))
    act(() => row('gh').focus())

    fireEvent.keyDown(row('gh'), { key: 'ArrowDown' })

    expect(document.activeElement).toBe(row('ch'))
  })
})

describe('platform chips (Games)', () => {
  const chip = (id: string) => row(id).querySelector('.q-plat') as HTMLElement | null

  const addTag = (id: string) => row(id).querySelector('.q-tag-add') as HTMLElement | null

  it('shows MULTI for several platforms, the code for one, and a + for none', async () => {
    await open()

    expect(chip('ac1')!.textContent).toBe('MULTI')
    expect(chip('ac3')!.textContent).toBe('MULTI')
    expect(chip('ch')!.textContent).toBe('DS')
    // A drawn plus, bolder than the text glyph (owner).
    expect(addTag('p')!.querySelector('svg')).toBeTruthy()
    expect(addTag('p')!.getAttribute('aria-label')).toBe('Set platforms for Prologue')
  })

  it('hides the whole column while no item has a tag (U5, owner)', async () => {
    await open('game', (detail) => {
      for (const entry of detail.items) entry.tags = null
    })

    expect(document.querySelector('.q-plat, .q-tag-add, .q-plat-gap')).toBeNull()
  })

  it('a short fixed set (Mega) gets a + too, opening the Edit window with its Medium field', async () => {
    // Mega starts with its groups folded: keep every row loose so all are on screen.
    await open('mega', (detail) => {
      detail.groups = []
      for (const entry of detail.items) {
        entry.group = null
        entry.tags = entry.id === 'ac1' ? ['game'] : null
      }
    })

    expect(addTag('ac1')).toBeNull()
    expect(addTag('p')!.getAttribute('aria-label')).toBe('Set medium for Prologue')
    fireEvent.click(addTag('p')!)

    await waitFor(() => expect(document.querySelector('.q-pop')).toBeTruthy())
    expect(within(document.querySelector('.q-pop') as HTMLElement).getByRole('button', { name: /^Medium:/ })).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: 'Choose platforms' })).toBeNull()
  })

  it('offers no + in a category without a tag field', async () => {
    await open('tv')

    expect(addTag('p')).toBeNull()
  })

  it('opens the platform popover with full names, and never toggles the row', async () => {
    await open()

    fireEvent.click(chip('ac1')!)

    const card = await screen.findByText('Platforms · 3')
    expect(card).toBeTruthy()
    expect(screen.getByText('PlayStation 3')).toBeTruthy()
    expect(row('ac1').classList.contains('is-done')).toBe(false)
    expect(api.setConsumed).not.toHaveBeenCalled()
  })

  it('keeps the plain first-tag label in a category without a platform convention', async () => {
    await open('tv')

    expect(chip('ac1')).toBeNull()
    expect(row('ac1').querySelector('.q-tag')!.textContent).toBe('PS3')
  })
})

describe('Mega mediums', () => {
  it('shows the display name in the tag column and on the facet, filtering by the tag', async () => {
    // A Mega list's groups arrive collapsed; these are looked at open.
    store.set('list:L1:collapsed', JSON.stringify([]))
    await open('mega', (detail) => {
      detail.items.find((entry) => entry.id === 'ac1')!.tags = ['game']
      detail.items.find((entry) => entry.id === 'ac2')!.tags = ['Movie']
    })

    expect(row('ac1').querySelector('.q-tag')!.textContent).toBe('Game')
    expect(row('ac2').querySelector('.q-tag')!.textContent).toBe('Movie')
    fireEvent.click(within(bar()).getByRole('button', { name: /^Medium: / }))
    expect(Array.from(screen.getByRole('dialog').querySelectorAll('.q-facet button')).map((button) => button.textContent)).toEqual([
      'All',
      'Game',
      'Movie',
      '(unknown)',
    ])

    fireEvent.click(facet('Game'))
    expect(rowIds()).toEqual(['gm', 'ac1'])
  })
})

describe('the last opened list', () => {
  it('is remembered when a list opens, for I’m Tired, Boss to start from', async () => {
    await open()

    await waitFor(() => expect(store.get('lastOpenedList')).toBe('L1'))
  })
})

describe('a Music list (owner, 2026-09-27)', () => {
  const music = (detail: MediaListDetail) => {
    detail.items = [
      item('a', 'Oceanic', 0, null, ['Album']),
      item('l', 'Live I', 1, null, ['Album', 'Live']),
      item('e', 'The Red Sea', 2, null, ['EP']),
      item('c', 'Temporal', 3, null, ['Album', 'Compilation']),
    ]
    detail.groups = []
  }

  it('reads each row’s type, Live as a mark on it: EP as Mini, a compilation as Comp', async () => {
    await open('music', music)

    const chip = (id: string) => row(id).querySelector('.q-tag.kind') as HTMLElement
    expect(chip('a').textContent).toBe('Album')
    expect(chip('a').querySelector('.q-tag-mark')).toBeNull()
    // The chip is 58px: Live is a mark on it, named on hover and to a screen reader (owner).
    expect(chip('l').querySelector('.q-tag-mark')).toBeTruthy()
    expect(await hoverTooltip(chip('l'))).toBe('Album · Live')
    expect(chip('l').textContent).toBe('Album · Live')
    expect(chip('e').textContent).toBe('Mini')
    expect(chip('c').textContent).toBe('Comp')
    // Comp is the chip's short name only; the filter bar says Compilation (owner).
    expect(facet('Compilation')).toBeTruthy()
  })

  it('filters Type and Recording apart: Album with Live on shows live albums only', async () => {
    await open('music', music)
    expect(within(bar()).getByText('Recording')).toBeTruthy()

    fireEvent.click(facet('Album'))
    expect(rowIds()).toEqual(['a', 'l'])
    fireEvent.click(facet('Live'))
    expect(rowIds()).toEqual(['l'])
  })

  it('hides the live records with Studio, shows only them with Live, and everything with both', async () => {
    await open('music', music)

    fireEvent.click(facet('Studio'))
    expect(rowIds()).toEqual(['a', 'e', 'c'])
    fireEvent.click(facet('Studio'))
    fireEvent.click(facet('Live'))
    expect(rowIds()).toEqual(['l'])
    fireEvent.click(facet('Studio'))
    expect(rowIds()).toEqual(['a', 'l', 'e', 'c'])
    expect(within(bar()).getByRole('button', { name: 'Recording: All' })).toBeTruthy()
  })
})

describe('the box on a group head under a filter (H-026, 46.4)', () => {
  const doneOf = (...ids: string[]) => (detail: MediaListDetail) => {
    for (const entry of detail.items) if (ids.includes(entry.id)) entry.consumedAt = '2026-01-01'
  }
  const hideDone = () => within(bar()).getByRole('button', { name: en.quantum.list.filter.hideDone })
  const box = (groupId: string) => within(row(groupId)).getByRole('checkbox')
  const itemBox = (id: string) => within(row(id)).getByRole('checkbox')
  const text = en.quantum.list.itemActions

  it('with a facet on, reads and changes only the shown items; the rest are untouched when the facet is cleared', async () => {
    await open()
    fireEvent.click(facet('PSP'))
    // Handhelds shows Bloodlines only.
    expect(rowIds()).toEqual(['gh', 'bl'])
    expect(box('gh').getAttribute('aria-label')).toBe(text.groupBoxMark('Handhelds', 1, true))

    fireEvent.click(box('gh'))

    expect(api.setConsumedMany).toHaveBeenCalledWith('L1', ['bl'], true)
    expect(box('gh').getAttribute('aria-checked')).toBe('true')

    fireEvent.click(facet('All'))
    expect(itemBox('bl').getAttribute('aria-checked')).toBe('true')
    expect(itemBox('ch').getAttribute('aria-checked')).toBe('false')
    expect(box('gh').getAttribute('aria-checked')).toBe('mixed')
  })

  it('with text typed, acts on the matching items, also in a group the text opened, and leaves the saved folds as they were', async () => {
    store.set('list:L1:collapsed', JSON.stringify(['Handhelds']))
    await open()
    expect(row('gh').getAttribute('aria-expanded')).toBe('false')

    type('bloodlines')
    expect(row('gh').getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(box('gh'))

    expect(api.setConsumedMany).toHaveBeenCalledWith('L1', ['bl'], true)
    expect(store.get('list:L1:collapsed')).toBe(JSON.stringify(['Handhelds']))

    type('')
    expect(row('gh').getAttribute('aria-expanded')).toBe('false')
  })

  it('with Hide Completed on, reads only the items still shown, and what it marks stays in view until the filter is switched again', async () => {
    await open('game', doneOf('ac1'))
    act(() => hideDone().click())
    // Main keeps Revelations and AC II: the done one is out of the box's reading.
    expect(rowIds()).toContain('ac2')
    expect(rowIds()).not.toContain('ac1')
    expect(box('gm').getAttribute('aria-checked')).toBe('false')
    expect(box('gm').getAttribute('aria-label')).toBe(text.groupBoxMark('Main', 2, true))

    fireEvent.click(box('gm'))

    expect(api.setConsumedMany).toHaveBeenCalledWith('L1', ['ac2', 'ac3'], true)
    expect(rowIds()).toEqual(expect.arrayContaining(['gm', 'ac2', 'ac3']))
    expect(box('gm').getAttribute('aria-checked')).toBe('true')

    act(() => hideDone().click())
    act(() => hideDone().click())

    // Switched again: the whole group is done, so it is out of a list that hides what is done.
    expect(rowIds()).not.toContain('gm')
  })

  it('a group whose every item the filter hides has no box to click', async () => {
    await open()

    fireEvent.click(facet('PSP'))

    expect(rowIds()).not.toContain('gm')
    expect(document.querySelectorAll('.q-group [role="checkbox"]')).toHaveLength(1)
  })
})

/** H-048 (2026-12-19): a row's [+] and the platform card's Edit open the platform picker alone, never the Edit window. */
describe('the platform picker alone (H-048)', () => {
  const addTag = (id: string) => row(id).querySelector('.q-tag-add') as HTMLElement | null
  const chip = (id: string) => row(id).querySelector('.q-plat') as HTMLElement | null
  const picker = () => screen.getByRole('dialog', { name: 'Choose platforms' })
  const noPicker = () => screen.queryByRole('dialog', { name: 'Choose platforms' })
  const pick = (code: string) => fireEvent.click(within(picker()).getByText(code, { selector: '.q-platpanel-code' }).closest('button')!)
  const picked = () => Array.from(picker().querySelectorAll('.q-platpanel-row[aria-pressed="true"] .q-platpanel-code')).map((code) => code.textContent)
  const outside = () => fireEvent.click(document.querySelector('.q-catcher')!)

  /** A list the writes really change, as the server's would. */
  async function openWritable(tweak?: (detail: MediaListDetail) => void) {
    const detail = list('game')
    tweak?.(detail)
    vi.mocked(api.updateItem).mockImplementation(async (_listId, itemId, patch) => {
      detail.items = detail.items.map((entry) => (entry.id === itemId ? { ...entry, ...patch, tags: patch.tags?.length ? patch.tags : null } : entry)) as ListItem[]

      return {} as never
    })
    await open('game', tweak)
    vi.mocked(api.list).mockImplementation(async () => ({ ...detail, items: detail.items.map((entry) => ({ ...entry })) }))
  }

  const writes = () => vi.mocked(api.updateItem).mock.calls.map(([, itemId, patch]) => [itemId, patch.tags])

  it('[+] opens one window, the picker, never the Edit window, and never toggles the row', async () => {
    await openWritable()

    fireEvent.click(addTag('p')!)

    expect(await screen.findByRole('dialog', { name: 'Choose platforms' })).toBeTruthy()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(document.querySelector('.q-edit')).toBeNull()
    expect(within(picker()).getByText('Prologue')).toBeTruthy()
    expect(api.setConsumed).not.toHaveBeenCalled()
  })

  it('the platform card’s Edit opens the picker alone, with the item’s platforms ticked', async () => {
    await openWritable()
    fireEvent.click(chip('ac1')!)
    await screen.findByText('Platforms · 3')

    fireEvent.click(screen.getByRole('button', { name: 'Edit platforms for Assassin’s Creed' }))

    expect(await screen.findByRole('dialog', { name: 'Choose platforms' })).toBeTruthy()
    expect(document.querySelector('.q-platcard')).toBeNull()
    expect(document.querySelector('.q-edit')).toBeNull()
    expect(picked()).toEqual(expect.arrayContaining(['PS3', 'X360', 'WIN']))
  })

  it('writes each pick as it is made, shows it on the row, and stays open', async () => {
    await openWritable()
    fireEvent.click(addTag('p')!)
    await screen.findByRole('dialog', { name: 'Choose platforms' })

    pick('PS3')

    await waitFor(() => expect(chip('p')!.textContent).toBe('PS3'))
    expect(writes()).toEqual([['p', ['PS3']]])
    expect(picker()).toBeTruthy()
    // The [+] it hung from became the chip: the chip is what stays lit (X-039).
    await waitFor(() => expect(chip('p')!.getAttribute('aria-expanded')).toBe('true'))

    pick('X360')

    await waitFor(() => expect(chip('p')!.textContent).toBe('MULTI'))
    expect(writes().at(-1)).toEqual(['p', ['PS3', 'X360']])
  })

  it('sends quick picks one after the other, each with everything picked so far', async () => {
    await openWritable()
    let release!: () => void
    vi.mocked(api.updateItem).mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve({} as never))))
    fireEvent.click(addTag('p')!)
    await screen.findByRole('dialog', { name: 'Choose platforms' })

    pick('PS3')
    pick('X360')

    expect(picked()).toEqual(expect.arrayContaining(['PS3', 'X360']))
    await act(async () => {})
    expect(writes()).toEqual([['p', ['PS3']]])
    await act(async () => release())
    await waitFor(() => expect(writes()).toEqual([['p', ['PS3']], ['p', ['PS3', 'X360']]]))
  })

  it.each([
    ['a click outside', () => outside()],
    ['Esc', () => fireEvent.keyDown(document, { key: 'Escape' })],
  ])('%s closes it and keeps the picks, with no Undo', async (_name, close) => {
    await openWritable()
    fireEvent.click(addTag('p')!)
    await screen.findByRole('dialog', { name: 'Choose platforms' })
    pick('PS3')

    close()

    expect(noPicker()).toBeNull()
    await waitFor(() => expect(chip('p')!.textContent).toBe('PS3'))
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    expect(popLayer).not.toHaveBeenCalled()
  })

  it('keeps “From this list” as it was when it opened, so a pick moves no row', async () => {
    await openWritable()
    fireEvent.click(addTag('p')!)
    await screen.findByRole('dialog', { name: 'Choose platforms' })
    const before = Array.from(picker().querySelectorAll('.q-platpanel-code')).map((code) => code.textContent)

    pick('AND')

    await waitFor(() => expect(chip('p')!.textContent).toBe('AND'))
    expect(Array.from(picker().querySelectorAll('.q-platpanel-code')).map((code) => code.textContent)).toEqual(before)
  })

  it('stays open when the last platform in the list is unticked, and the column goes once it closes', async () => {
    await openWritable((detail) => {
      for (const entry of detail.items) entry.tags = entry.id === 'ch' ? ['NDS'] : null
    })
    fireEvent.click(chip('ch')!)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit platforms for Altaïr’s Chronicles' }))
    await screen.findByRole('dialog', { name: 'Choose platforms' })

    pick('DS')

    await waitFor(() => expect(addTag('ch')).toBeTruthy())
    expect(picker()).toBeTruthy()
    outside()
    expect(document.querySelector('.q-plat, .q-tag-add')).toBeNull()
  })

  it('keeps the row in view under the Untagged filter while its picker is open', async () => {
    await openWritable()
    fireEvent.click(facet('(unknown)'))
    fireEvent.click(document.querySelector('.q-catcher')!)
    expect(rowIds()).toEqual(['p'])
    fireEvent.click(addTag('p')!)
    await screen.findByRole('dialog', { name: 'Choose platforms' })

    pick('PS3')

    await waitFor(() => expect(chip('p')!.textContent).toBe('PS3'))
    expect(rowIds()).toContain('p')
    expect(picker()).toBeTruthy()
    outside()
    expect(rowIds()).not.toContain('p')
  })

  it('says a write failed and unticks what was not saved', async () => {
    await openWritable()
    vi.mocked(api.updateItem).mockRejectedValueOnce(new Error('no'))
    fireEvent.click(addTag('p')!)
    await screen.findByRole('dialog', { name: 'Choose platforms' })

    pick('PS3')

    await waitFor(() => expect(picked()).toEqual([]))
    expect(screen.getByText(en.quantum.list.itemActions.editFailed)).toBeTruthy()
  })

  it('says what the source has and resets to it', async () => {
    vi.mocked(api.itemSource).mockResolvedValue({ sourced: true, tags: ['PS3'] })
    await openWritable()
    fireEvent.click(addTag('p')!)
    await screen.findByRole('dialog', { name: 'Choose platforms' })

    fireEvent.click(await within(picker()).findByRole('button', { name: 'Reset' }))

    await waitFor(() => expect(writes()).toEqual([['p', ['PS3']]]))
    expect(api.itemSource).toHaveBeenCalledWith('L1', 'p')
  })
})

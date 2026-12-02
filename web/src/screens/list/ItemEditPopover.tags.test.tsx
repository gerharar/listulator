// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useLayoutEffect, useReducer, useRef } from 'react'
import type { ListItem } from '../../lib/api.js'
import { OverlayManagerProvider, useEscLadder } from '../../components/quantum/overlay/OverlayManagerContext.js'
import { ItemEditPopover } from './ItemEditPopover.js'
import { tagField } from './tagFields.js'

afterEach(cleanup)

const GAME: ListItem = {
  id: 'i1',
  listId: 'L',
  title: 'Assassin’s Creed',
  orderIndex: 0,
  timeToConsumeMinutes: 900,
  timeToConsumeIsEstimated: false,
  consumedAt: null,
  source: 'import',
  year: 2007,
  group: null,
  tags: ['PS3', 'WIN'],
  notes: null,
  yearUnk: 0,
  isNew: false,
}

const PLATFORM = tagField([{ key: 'platform', label: 'Platform' }])
const MUSIC = tagField([
  {
    key: 'type',
    label: 'Type',
    keepOrder: true,
    prevails: 'Compilation',
    values: ['Album', { tag: 'Mini', label: 'Mini', aliases: ['EP', 'Single'] }, { tag: 'Compilation', label: 'Compilation', short: 'Comp', aliases: ['Comp'] }],
  },
  { key: 'extra', label: 'Recording', flag: true, values: ['Live'] },
])
const MEGA = tagField([
  { key: 'type', label: 'Medium', values: [{ tag: 'movie', label: 'Movie' }, { tag: 'game', label: 'Game' }, { tag: 'book', label: 'Book' }] },
])

function EscLadder() {
  useEscLadder(() => undefined)
  return null
}

function renderEdit(overrides: Partial<Parameters<typeof ItemEditPopover>[0]> = {}) {
  const props = {
    item: GAME,
    groups: [],
    defaultMinutes: 30,
    onCommit: vi.fn(),
    onDiscard: vi.fn(),
    tagField: PLATFORM,
    listTags: ['PS3', 'WIN', 'X360'],
    ...overrides,
  }

  function Harness() {
    const ref = useRef<HTMLButtonElement>(null)
    const [, force] = useReducer((n: number) => n + 1, 0)
    useLayoutEffect(() => force(), [])
    return (
      <>
        <button ref={ref}>anchor</button>
        <ItemEditPopover
          {...props}
          anchorEl={ref.current}
          // A fresh function on every render, as the list screen passes it.
          loadSource={props.loadSource && (() => props.loadSource!())}
        />
      </>
    )
  }
  render(
    <OverlayManagerProvider>
      <EscLadder />
      <Harness />
    </OverlayManagerProvider>,
  )
  return props
}

const field = () => screen.getByRole('button', { name: /^Platform:/ })
const panel = () => screen.getByRole('dialog', { name: 'Choose platforms' })
const save = () => screen.getByRole('button', { name: 'Save' })
const clickAway = () => fireEvent.click(document.querySelector('.q-catcher')!)

describe('ItemEditPopover — Platform (U5)', () => {
  it('shows the item’s platforms in the table’s order, or Not set', () => {
    renderEdit({ item: { ...GAME, tags: ['WIN', 'PS3'] } })
    expect(field().textContent).toContain('WIN · PS3')
    cleanup()
    renderEdit({ item: { ...GAME, tags: null } })
    expect(field().textContent).toContain('Not set')
  })

  it('ends in the 6 x 5 picker triangle, never a text glyph (H-027): down while the panel is shut, the same element turned half while it is open', () => {
    renderEdit({ item: { ...GAME, tags: ['PS3'] } })
    const caret = () => field().querySelector('.q-platfield-caret')!

    expect(field().textContent, 'no › or ‹ in the field').not.toMatch(/[‹›]/)
    expect(caret().tagName.toLowerCase()).toBe('svg')
    expect(caret().classList.contains('q-triangle')).toBe(true)
    expect([caret().getAttribute('width'), caret().getAttribute('height')], 'the 6 x 5 picker triangle').toEqual(['6', '5'])
    expect(field().getAttribute('aria-expanded')).toBe('false')
    expect((caret() as SVGElement).style.transform, 'shut: pointing down, as drawn').toBe('')

    const shut = caret()
    fireEvent.click(field())
    expect(field().getAttribute('aria-expanded')).toBe('true')
    expect(field().textContent, 'no › or ‹ while open either').not.toMatch(/[‹›]/)
    expect(caret(), 'one element, turned: not another one drawn').toBe(shut)
    expect((caret() as SVGElement).style.transform, 'open: a half turn, pointing up').toBe('rotate(180deg)')

    fireEvent.click(field())
    expect((caret() as SVGElement).style.transform, 'shut again').toBe('')
  })

  it('opens the panel beside the window; a pick joins the draft, and Save writes the platforms in the table’s order', () => {
    const props = renderEdit()
    fireEvent.click(field())

    fireEvent.click(within(panel()).getByRole('button', { name: /^X360/ }))
    expect(field().textContent).toContain('WIN · PS3 · X360')
    fireEvent.click(save())

    expect(props.onCommit).toHaveBeenCalledWith({ tags: ['WIN', 'PS3', 'X360'] }, 'save')
  })

  it('does not rewrite old tag spellings when only the title changed', () => {
    const props = renderEdit({ item: { ...GAME, tags: ['pc', 'PS3'] } })
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'AC' } })
    fireEvent.click(save())

    expect(props.onCommit).toHaveBeenCalledWith({ title: 'AC' }, 'save')
  })

  it('clears every platform with Clear, saving none', () => {
    const props = renderEdit()
    fireEvent.click(field())
    fireEvent.click(within(panel()).getByRole('button', { name: 'Clear' }))
    fireEvent.click(save())

    expect(props.onCommit).toHaveBeenCalledWith({ tags: null }, 'save')
  })

  it('Esc closes the panel first and keeps the draft; the next Esc cancels the edit', () => {
    const props = renderEdit()
    fireEvent.click(field())
    fireEvent.click(within(panel()).getByRole('button', { name: /^X360/ }))

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Choose platforms' })).toBeNull()
    expect(props.onDiscard).not.toHaveBeenCalled()
    expect(field().textContent).toContain('X360')

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(props.onDiscard).toHaveBeenCalled()
  })

  it('clicking away with the panel open closes only the panel; the window stays', () => {
    const props = renderEdit()
    fireEvent.click(field())
    clickAway()

    expect(screen.queryByRole('dialog', { name: 'Choose platforms' })).toBeNull()
    expect(props.onCommit).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Title')).toBeTruthy()
  })

  it('a click anywhere in the Edit window closes the panel; the Platform field toggles it', () => {
    renderEdit()
    fireEvent.click(field())
    fireEvent.pointerDown(document.querySelector('.q-pop')!)
    expect(screen.queryByRole('dialog', { name: 'Choose platforms' })).toBeNull()

    fireEvent.click(field())
    fireEvent.pointerDown(screen.getByLabelText('Title'))
    expect(screen.queryByRole('dialog', { name: 'Choose platforms' })).toBeNull()

    fireEvent.click(field())
    // The field's own press does not close it first: its click toggles it shut.
    fireEvent.pointerDown(field())
    expect(panel()).toBeTruthy()
    fireEvent.click(field())
    expect(screen.queryByRole('dialog', { name: 'Choose platforms' })).toBeNull()
  })

  it('a click inside the panel leaves it open', () => {
    renderEdit()
    fireEvent.click(field())
    fireEvent.pointerDown(within(panel()).getByPlaceholderText('Search 186 platforms'))
    expect(panel()).toBeTruthy()
  })

  it('can open with the panel already open (the row’s [+] and the platform card’s Edit)', () => {
    renderEdit({ openPanel: true })
    expect(panel()).toBeTruthy()
  })

  it('says what the source has and resets to it', async () => {
    const loadSource = vi.fn(async () => ({ sourced: true, tags: ['PS3'] }))
    const props = renderEdit({ loadSource })
    fireEvent.click(field())

    await waitFor(() => expect(within(panel()).getByText('Source: PS3')).toBeTruthy())
    fireEvent.click(within(panel()).getByRole('button', { name: 'Reset' }))
    expect(within(panel()).queryByText('Source: PS3')).toBeNull()
    fireEvent.click(save())

    expect(props.onCommit).toHaveBeenCalledWith({ tags: ['PS3'] }, 'save')
  })

  it('asks the source once per opening, however often the window re-renders while it answers', async () => {
    let answer: (found: { sourced: boolean; tags: string[] | null }) => void = () => undefined
    const spy = vi.fn(() => new Promise<{ sourced: boolean; tags: string[] | null }>((resolve) => (answer = resolve)))
    renderEdit({ loadSource: spy })
    fireEvent.click(field())
    // Re-renders before the source answers (the panel's positioning does this in a browser).
    for (const title of ['A', 'AB', 'ABC']) fireEvent.change(screen.getByLabelText('Title'), { target: { value: title } })
    answer({ sourced: true, tags: ['PS3'] })

    await waitFor(() => expect(within(panel()).getByText('Source: PS3')).toBeTruthy())
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('says nothing about a source for an item with none', async () => {
    const loadSource = vi.fn(async () => ({ sourced: false, tags: null }))
    renderEdit({ loadSource })
    fireEvent.click(field())

    await waitFor(() => expect(loadSource).toHaveBeenCalled())
    expect(within(panel()).queryByRole('button', { name: 'Reset' })).toBeNull()
  })
})

describe('ItemEditPopover — a short fixed set (U5)', () => {
  const ALBUM: ListItem = { ...GAME, title: 'Panopticon', tags: ['Album', 'Bonus'] }

  it('offers the facet’s values under its own name, and keeps the item’s other tags', () => {
    const props = renderEdit({ item: ALBUM, tagField: MUSIC })
    const type = screen.getByRole('button', { name: /^Type:/ })
    expect(type.textContent).toContain('Album')

    fireEvent.click(type)
    fireEvent.click(screen.getByRole('option', { name: 'Mini' }))
    fireEvent.click(save())

    expect(props.onCommit).toHaveBeenCalledWith({ tags: ['Bonus', 'Mini'] }, 'save')
  })

  it('can set none', () => {
    const props = renderEdit({ item: ALBUM, tagField: MUSIC })
    fireEvent.click(screen.getByRole('button', { name: /^Type:/ }))
    fireEvent.click(screen.getByRole('option', { name: 'None' }))
    fireEvent.click(save())

    expect(props.onCommit).toHaveBeenCalledWith({ tags: ['Bonus'] }, 'save')
  })

  it('lists Music’s types in its own order, then Live to tick', () => {
    renderEdit({ item: ALBUM, tagField: MUSIC })
    fireEvent.click(screen.getByRole('button', { name: /^Type:/ }))

    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'None',
      'Album',
      'Mini',
      'Compilation',
      'Live',
    ])
  })

  it('lists a category’s values A–Z by shown name when it keeps no order of its own', () => {
    renderEdit({ item: { ...ALBUM, tags: ['movie'] }, tagField: MEGA })
    fireEvent.click(screen.getByRole('button', { name: /^Category:/ }))

    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['None', 'Book', 'Game', 'Movie'])
  })

  it('ticks Live on top of the type, the list staying open, and keeps the source’s EP (owner, 2026-09-27)', () => {
    const props = renderEdit({ item: { ...ALBUM, tags: ['EP'] }, tagField: MUSIC })
    const type = screen.getByRole('button', { name: /^Type:/ })
    expect(type.textContent).toContain('Mini')

    fireEvent.click(type)
    fireEvent.click(screen.getByRole('option', { name: 'Live' }))
    expect(screen.getByRole('option', { name: 'Live' }).getAttribute('aria-selected')).toBe('true')
    expect(type.textContent).toContain('Mini · Live')
    fireEvent.click(save())

    expect(props.onCommit).toHaveBeenCalledWith({ tags: ['EP', 'Live'] }, 'save')
  })

  it('reads a Compilation over the Album under it, and unticks Live', () => {
    const props = renderEdit({ item: { ...ALBUM, tags: ['Album', 'Compilation', 'Live'] }, tagField: MUSIC })
    const type = screen.getByRole('button', { name: /^Type:/ })
    expect(type.textContent).toContain('Compilation · Live')

    fireEvent.click(type)
    fireEvent.click(screen.getByRole('option', { name: 'Live' }))
    fireEvent.click(save())

    expect(props.onCommit).toHaveBeenCalledWith({ tags: ['Album', 'Compilation'] }, 'save')
  })

  it('writes nothing when the pick is unchanged', () => {
    const props = renderEdit({ item: { ...ALBUM, tags: ['EP', 'Live'] }, tagField: MUSIC })
    fireEvent.click(screen.getByRole('button', { name: /^Type:/ }))
    fireEvent.click(screen.getByRole('option', { name: 'Mini' }))

    // Save is never disabled by a value (H-006); with nothing changed it just closes.
    fireEvent.click(save())

    expect(props.onCommit).not.toHaveBeenCalled()
    expect(props.onDiscard).toHaveBeenCalledTimes(1)
  })
})

describe('ItemEditPopover — no tag field (U5)', () => {
  it('has none for a category without a fixed set', () => {
    renderEdit({ tagField: null })
    expect(screen.queryByRole('button', { name: /^Platform:/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Type:/ })).toBeNull()
  })
})

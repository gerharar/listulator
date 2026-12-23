// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { MediaType } from '../../../lib/api.js'
import { api } from '../../../lib/api.js'
import { copy } from '../../../locale/index.js'
import { AddByHandTab } from './AddByHandTab.js'

vi.mock('../../../lib/api.js', () => ({
  api: { createList: vi.fn(), importItems: vi.fn() },
}))

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

const BOOKS: MediaType = {
  key: 'book',
  label: 'Books',
  sortOrder: 10,
  defaultDurationMinutes: 480,
  searchAvailable: false,
  previewable: false,
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function renderTab(onBuilt = vi.fn()) {
  render(<AddByHandTab mediaType={BOOKS} onBuilt={onBuilt} />)
  return onBuilt
}

describe('AddByHandTab', () => {
  it('stops typing at 255 characters in the list title: the limit on names', () => {
    renderTab()

    expect((screen.getByLabelText('Title') as HTMLInputElement).maxLength).toBe(255)
  })

  it('turns spellcheck off for titles and items, and leaves it on for the description', () => {
    // jsdom has no `spellcheck` property, so the attribute is what is read.
    renderTab()

    expect(screen.getByLabelText('Title').getAttribute('spellcheck')).toBe('false')
    expect(screen.getByLabelText('Items').getAttribute('spellcheck')).toBe('false')
    expect(screen.getByLabelText('Description').getAttribute('spellcheck')).toBeNull()
  })

  describe('a blank title (H-006)', () => {
    const create = () => screen.getByRole('button', { name: 'Create List' }) as HTMLButtonElement
    const sentence = copy.quantum.addByHand.titleRequired
    const alerts = () => screen.queryAllByRole('alert').map((alert) => alert.textContent)

    it('does not disable Create List: not for a blank title, not for a title', () => {
      renderTab()
      expect(create().disabled).toBe(false)

      type('Title', 'My list')
      expect(create().disabled).toBe(false)
    })

    it.each([['', 'nothing'], ['   ', 'spaces']])('pressing Create with %s as the title creates nothing, says a list needs a title and puts the cursor in Title', (value) => {
      renderTab()
      type('Title', value)

      fireEvent.click(create())

      expect(api.createList).not.toHaveBeenCalled()
      expect(alerts()).toEqual([sentence])
      expect(screen.getByLabelText('Title').getAttribute('aria-invalid')).toBe('true')
      expect(document.activeElement).toBe(screen.getByLabelText('Title'))
    })

    it('does the same on Enter in the title', () => {
      renderTab()

      fireEvent.submit(screen.getByLabelText('Title').closest('form')!)

      expect(api.createList).not.toHaveBeenCalled()
      expect(alerts()).toEqual([sentence])
    })

    it('says nothing while the title is left empty: only when Create is pressed', () => {
      renderTab()

      fireEvent.blur(screen.getByLabelText('Title'))

      expect(alerts()).toEqual([])
    })

    it('takes the sentence away once there is a title, and Create then creates', async () => {
      vi.mocked(api.createList).mockResolvedValue({ id: 'L1' } as never)
      const onBuilt = renderTab()
      fireEvent.click(create())
      expect(alerts()).toEqual([sentence])

      type('Title', 'My list')
      expect(alerts()).toEqual([])
      fireEvent.click(create())

      await waitFor(() => expect(onBuilt).toHaveBeenCalledWith('L1'))
    })
  })

  it('counts items and groups as you type', () => {
    renderTab()

    type('Items', 'Early:\nA\nB\nLate:\nC')
    expect(screen.getByText(/^3 items in 2 groups/)).toBeTruthy()
  })

  describe('beside Create List (H-039)', () => {
    const beside = () => document.querySelector('.q-hand-count')

    it('shows nothing while the Items box is empty, and no "No items" note', () => {
      renderTab()

      expect(beside()?.textContent).toBe('')
      expect(screen.queryByText(/No items/)).toBeNull()
    })

    it('shows the count and the default duration with one line, and nothing again once it is cleared', () => {
      renderTab()

      type('Items', 'Alien')
      expect(beside()?.textContent).toMatch(/^1 item · Each will get/)
      type('Items', '')
      expect(beside()?.textContent).toBe('')
    })

    it('keeps Create List where it is: the element stays, so the row does not change', () => {
      renderTab()

      expect(beside()).not.toBeNull()
      expect(screen.getByRole('button', { name: 'Create List' })).toBeTruthy()
    })
  })

  it('creates the list with its description, status and grouped items, then opens it', async () => {
    vi.mocked(api.createList).mockResolvedValue({ id: 'L1' } as never)
    vi.mocked(api.importItems).mockResolvedValue([])
    const onBuilt = renderTab()

    type('Title', '  Jackie  ')
    type('Description', 'His films')
    type('Items', 'Early:\nDrunken Master\nLate:\nRush Hour')
    fireEvent.click(screen.getByRole('button', { name: 'Ongoing' }))
    fireEvent.click(screen.getByRole('button', { name: 'Create List' }))

    await waitFor(() => expect(onBuilt).toHaveBeenCalledWith('L1'))
    expect(api.createList).toHaveBeenCalledWith({
      title: 'Jackie',
      mediaType: 'book',
      description: 'His films',
      status: 'ongoing',
    })
    expect(api.importItems).toHaveBeenCalledWith(
      'L1',
      [
        { title: 'Drunken Master', group: 'Early' },
        { title: 'Rush Hour', group: 'Late' },
      ],
      'manual',
    )
  })

  it('sends no description and no status when left alone, and skips the import with no items', async () => {
    vi.mocked(api.createList).mockResolvedValue({ id: 'L2' } as never)
    const onBuilt = renderTab()

    type('Title', 'Empty')
    fireEvent.click(screen.getByRole('button', { name: 'Create List' }))

    await waitFor(() => expect(onBuilt).toHaveBeenCalledWith('L2'))
    expect(api.createList).toHaveBeenCalledWith({
      title: 'Empty',
      mediaType: 'book',
      description: null,
      status: null,
    })
    expect(api.importItems).not.toHaveBeenCalled()
  })

  it('does not submit when a status button is clicked', () => {
    renderTab()

    type('Title', 'X')
    fireEvent.click(screen.getByRole('button', { name: 'Complete' }))

    expect(api.createList).not.toHaveBeenCalled()
  })

  it('says so on failure, and Retry does not make a second list', async () => {
    vi.mocked(api.createList).mockResolvedValue({ id: 'L3' } as never)
    vi.mocked(api.importItems).mockRejectedValueOnce(new Error('Server said no'))
    vi.mocked(api.importItems).mockResolvedValueOnce([])
    const onBuilt = renderTab()

    type('Title', 'Half made')
    type('Items', 'A')
    fireEvent.click(screen.getByRole('button', { name: 'Create List' }))

    expect(await screen.findByText('Server said no')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    await waitFor(() => expect(onBuilt).toHaveBeenCalledWith('L3'))
    expect(api.createList).toHaveBeenCalledTimes(1)
    expect(api.importItems).toHaveBeenCalledTimes(2)
  })

  it('shows the category’s own examples, not one film director’s for every category (11.16)', () => {
    renderTab()

    expect((screen.getByLabelText('Title') as HTMLInputElement).placeholder).toBe('Discworld novels')
    expect((screen.getByLabelText('Items') as HTMLTextAreaElement).placeholder).toContain('Rincewind:')
    expect(screen.getByText(/One book per line/)).toBeTruthy()
  })

  it('sends each line’s year, partial ones with the digits not known, and says in the hint that a year in brackets is read (H-004)', async () => {
    vi.mocked(api.createList).mockResolvedValue({ id: 'L3' } as never)
    vi.mocked(api.importItems).mockResolvedValue([])
    renderTab()

    expect(document.querySelector('.q-hand-hint')?.textContent).toContain('A year in brackets at the end of a line is the item')

    type('Title', 'Music')
    fireEvent.change(screen.getByLabelText('Items'), { target: { value: 'Single (1994)\nRehearsal tape (198?)\nNo year' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create List' }))

    await waitFor(() =>
      expect(api.importItems).toHaveBeenCalledWith(
        'L3',
        [{ title: 'Single', year: 1994 }, { title: 'Rehearsal tape', year: 1980, yearUnk: 1 }, { title: 'No year' }],
        'manual',
      ),
    )
  })
})

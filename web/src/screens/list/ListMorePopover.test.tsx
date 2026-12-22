// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useLayoutEffect, useReducer, useRef } from 'react'
import { OverlayManagerProvider } from '../../components/quantum/overlay/OverlayManagerContext.js'
import { ListMorePopover, type ListMorePopoverProps } from './ListMorePopover.js'

afterEach(cleanup)

const ready = (removed: number, restored: number, doneCleared: number, notesCleared = 0) => ({
  state: 'ready' as const,
  data: { removed, restored, doneCleared, notesCleared, followUpCheck: false },
})

function renderPopover(overrides: Partial<ListMorePopoverProps> = {}) {
  const props: ListMorePopoverProps = {
    mode: 'menu',
    source: 'api',
    title: 'Loki',
    itemCount: 7,
    doneCount: 3,
    preview: ready(0, 0, 0),
    onMode: vi.fn(),
    onDownload: vi.fn(),
    onCopy: vi.fn(),
    onSortNow: vi.fn(),
    onResetOrder: vi.fn(),
    onResetEverything: vi.fn(),
    canReset: true,
    onDelete: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
    anchorEl: null,
  }

  function Harness() {
    const ref = useRef<HTMLButtonElement>(null)
    const [, force] = useReducer((n: number) => n + 1, 0)
    useLayoutEffect(() => force(), [])

    return (
      <>
        <button ref={ref}>anchor</button>
        <ListMorePopover {...props} anchorEl={ref.current} />
      </>
    )
  }
  render(
    <OverlayManagerProvider>
      <Harness />
    </OverlayManagerProvider>,
  )

  return props
}

const button = (name: string) => screen.getByRole('button', { name })

describe('ListMorePopover', () => {
  describe('the menu', () => {
    it('lists Edit, Export, Reorder, Reset and Delete, in the prototype’s words and order', () => {
      renderPopover()

      const names = screen.getAllByRole('button').map((b) => b.textContent)
      expect(names.filter((n) => n !== 'anchor')).toEqual([
        'Edit List',
        'Export List',
        'Reorder List',
        'Reset List',
        'Delete List',
      ])
    })

    it('draws every row alike: none is red, Delete List included (H-029: red is only the final confirm of a delete)', () => {
      renderPopover()

      for (const row of screen.getAllByRole('button').filter((b) => b.textContent !== 'anchor')) {
        expect(row.className, row.textContent ?? '').not.toMatch(/danger|warn/)
      }
    })

    it('has no Reset on a hand-made list: it has no arrived state to return to', () => {
      renderPopover({ source: 'manual' })

      expect(screen.queryByRole('button', { name: 'Reset List' })).toBeNull()
      expect(button('Reorder List')).toBeTruthy()
    })

    it('goes to whichever the reader picks', () => {
      const { onMode } = renderPopover()

      for (const name of ['Edit List', 'Export List', 'Reorder List', 'Reset List', 'Delete List']) {
        fireEvent.click(button(name))
      }

      expect(vi.mocked(onMode).mock.calls).toEqual([['edit'], ['export'], ['reorder'], ['reset'], ['delete']])
    })
  })

  describe('export', () => {
    it('shows its head, then its title, then the note and both buttons, as the other modes do (H-032)', () => {
      renderPopover({ mode: 'export' })

      const body = document.querySelector('.q-pop-scroll')!
      const order = Array.from(body.children).map((child) => `${child.className.split(' ')[0]}: ${child.textContent}`)
      expect(order[0]).toMatch(/^q-pop-head: Export List/)
      expect(order[1]).toBe('q-pop-q: Export this list?')
      expect(order[2]).toMatch(/^q-pop-note: .*progress not included/i)
      expect(order[3]).toBe('q-pop-menu: Download FileCopy To Clipboard')
      expect(order).toHaveLength(4)
    })

    it('says what a file holds, and offers Download and Copy', () => {
      const { onDownload, onCopy } = renderPopover({ mode: 'export' })

      expect(screen.getByText(/progress not included/i)).toBeTruthy()
      fireEvent.click(button('Download File'))
      fireEvent.click(button('Copy To Clipboard'))

      expect(onDownload).toHaveBeenCalledTimes(1)
      expect(onCopy).toHaveBeenCalledTimes(1)
    })
  })

  describe('reorder', () => {
    it('asks first, says what sorting does, and only then sorts; it no longer adds that the action is one-time (the owner, 2026-11-20)', () => {
      const { onSortNow, onResetOrder, onDismiss } = renderPopover({ mode: 'reorder', source: 'canonical' })

      expect(screen.getByText('Reorder this list?')).toBeTruthy()
      expect(screen.getByText(/Groups are moved by their earliest item/)).toBeTruthy()
      expect(screen.queryByText(/one-time action/)).toBeNull()
      expect(screen.queryByText(/does not block manual reordering later/)).toBeNull()
      // What is said under the question: what sorting does, and where Restore goes back to. Nothing else.
      expect(document.querySelectorAll('.q-pop-note')).toHaveLength(2)
      expect(onSortNow).not.toHaveBeenCalled()

      fireEvent.click(button('Cancel'))
      expect(onDismiss).toHaveBeenCalledTimes(1)
      expect(onSortNow).not.toHaveBeenCalled()

      fireEvent.click(button('Sort By Release Date'))
      expect(onSortNow).toHaveBeenCalledTimes(1)
      expect(onResetOrder).not.toHaveBeenCalled()
    })

    it('offers Restore source order beside it, and that does the other thing', () => {
      const { onSortNow, onResetOrder } = renderPopover({ mode: 'reorder', source: 'api' })
      expect(screen.getByText(/back the way the source lists them/)).toBeTruthy()

      fireEvent.click(button('Restore Source Order'))

      expect(onResetOrder).toHaveBeenCalledTimes(1)
      expect(onSortNow).not.toHaveBeenCalled()
    })

    it('leaves Restore source order out of a hand-made list, which has no source order to go back to', () => {
      renderPopover({ mode: 'reorder', source: 'manual' })

      expect(button('Sort By Release Date')).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Restore Source Order' })).toBeNull()
      expect(screen.queryByText(/back the way the source lists them/)).toBeNull()
    })
  })

  describe('reset', () => {
    it('asks in words, and says where the list goes back to', () => {
      renderPopover({ mode: 'reset', source: 'canonical' })
      expect(screen.getByText('Reset this list to its virgin state?')).toBeTruthy()
      expect(screen.getByText(/canonical list from the List Vault/)).toBeTruthy()

      cleanup()
      renderPopover({ mode: 'reset', source: 'file' })
      expect(screen.getByText(/imported file/)).toBeTruthy()

      cleanup()
      renderPopover({ mode: 'reset', source: 'api' })
      expect(screen.getByText(/the list you got from search/)).toBeTruthy()
    })

    it('states the cost in words: what goes, what comes back, what is un-ticked', () => {
      renderPopover({ mode: 'reset', preview: ready(3, 1, 12) })

      expect(
        screen.getByText('3 items you added will be deleted, 1 item you removed will be resurrected and 12 done marks will be cleared'),
      ).toBeTruthy()
    })

    it('says last how many notes you wrote will be deleted, in the same sentence (H-003)', () => {
      renderPopover({ mode: 'reset', preview: ready(2, 1, 5, 3) })

      expect(
        screen.getByText('2 items you added will be deleted, 1 item you removed will be resurrected, 5 done marks will be cleared and 3 notes you wrote will be deleted'),
      ).toBeTruthy()
    })

    it('says "1 note", and says it alone when it is all a Reset would take', () => {
      renderPopover({ mode: 'reset', source: 'canonical', preview: ready(0, 0, 0, 1) })

      expect(screen.getByText('1 note you wrote will be deleted')).toBeTruthy()
      expect(screen.queryByText(/There is no stuff/)).toBeNull()
    })

    it('says only what applies, and says so when nothing does', () => {
      renderPopover({ mode: 'reset', preview: ready(0, 2, 0) })
      expect(screen.getByText('2 items you removed will be resurrected')).toBeTruthy()

      cleanup()
      renderPopover({ mode: 'reset', preview: ready(0, 0, 0) })
      expect(screen.getByText('There is no stuff you added, deleted, or marked done in this list')).toBeTruthy()
    })

    it('waits for the numbers before Reset', () => {
      renderPopover({ mode: 'reset', preview: { state: 'loading' } })

      expect((button('Reset') as HTMLButtonElement).disabled).toBe(true)
      expect(screen.getByText(/Working out what would change/)).toBeTruthy()
    })

    it('still lets you reset when the numbers could not be worked out, and says so', () => {
      const { onResetEverything } = renderPopover({
        mode: 'reset',
        preview: { state: 'failed', message: 'Source is down' },
      })

      expect(screen.getByText(/Could not work out what would change \(Source is down\)/)).toBeTruthy()
      fireEvent.click(button('Reset'))
      expect(onResetEverything).toHaveBeenCalledTimes(1)
    })

    it('offers only Reset: the order buttons live in Reorder List, and the dialog says nothing about how long Undo lasts', () => {
      const { onResetOrder, onResetEverything } = renderPopover({ mode: 'reset', preview: ready(1, 0, 0) })
      expect(screen.queryByText(/Undo is offered/)).toBeNull()
      expect(screen.queryByRole('button', { name: /order/i })).toBeNull()

      fireEvent.click(button('Reset'))
      expect(onResetEverything).toHaveBeenCalledTimes(1)
      expect(onResetOrder).not.toHaveBeenCalled()
    })
  })

  describe('delete', () => {
    it('asks in words and states the cost before the buttons', () => {
      renderPopover({ mode: 'delete' })

      expect(screen.getByText('Delete “Loki”?')).toBeTruthy()
      expect(screen.getByText('7 items (3 done) will be gone like a turd in the wind')).toBeTruthy()
    })

    it('the final confirm is the danger button, the one place red stays (H-029)', () => {
      renderPopover({ mode: 'delete' })

      expect(button('Delete List').className.split(' ')).toContain('danger')
      expect(button('Keep List').className.split(' ')).not.toContain('danger')
    })

    it('says so for a single item, and for an empty list', () => {
      renderPopover({ mode: 'delete', itemCount: 1, doneCount: 1 })
      expect(screen.getByText(/^1 item \(1 done\) will be gone/)).toBeTruthy()

      cleanup()
      renderPopover({ mode: 'delete', itemCount: 0, doneCount: 0 })
      expect(screen.getByText('The list is empty')).toBeTruthy()
    })

    it('Keep leaves the list alone; Delete list deletes', () => {
      const { onDelete, onDismiss } = renderPopover({ mode: 'delete' })

      fireEvent.click(button('Keep List'))
      expect(onDismiss).toHaveBeenCalledTimes(1)
      expect(onDelete).not.toHaveBeenCalled()

      fireEvent.click(button('Delete List'))
      expect(onDelete).toHaveBeenCalledTimes(1)
    })
  })

  it('every mode of the menu but Edit List has a title line under its head, drawn alike (H-032)', () => {
    for (const mode of ['export', 'reorder', 'reset', 'delete'] as const) {
      renderPopover({ mode })

      const body = document.querySelector('.q-pop-scroll')!
      expect(body.children[0]!.className, mode).toContain('q-pop-head')
      expect(body.children[1]!.className, mode).toBe('q-pop-q')
      expect(body.children[1]!.textContent, mode).toMatch(/\?$/)
      cleanup()
    }
  })

  it('shows how many items the list has on the popover’s head row, in every mode', () => {
    for (const mode of ['export', 'reorder', 'reset', 'delete'] as const) {
      renderPopover({ mode })
      expect(screen.getByText('7 items')).toBeTruthy()
      cleanup()
    }
  })

  it('clicking away closes it, in every mode', () => {
    for (const mode of ['menu', 'export', 'reorder', 'reset', 'delete'] as const) {
      const { onDismiss } = renderPopover({ mode })
      fireEvent.click(document.querySelector('.q-catcher')!)
      expect(onDismiss).toHaveBeenCalledTimes(1)
      cleanup()
    }
  })

  it('is the narrow width for the menu and the list width for the modes', () => {
    renderPopover({ mode: 'menu' })
    expect(document.querySelector('.q-pop')!.classList.contains('w240')).toBe(true)

    for (const mode of ['export', 'reorder', 'reset', 'delete'] as const) {
      cleanup()
      renderPopover({ mode })
      expect(document.querySelector('.q-pop')!.classList.contains('w320')).toBe(true)
    }
  })
})

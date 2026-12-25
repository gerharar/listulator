// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { categoryLabel, copy } from '../../locale/index.js'
import type { MediaType } from '../../lib/api.js'
import { ListHeader, type ListHeaderProps } from './ListHeader.js'

const theme = vi.hoisted(() => ({ current: 'quantum' }))
vi.mock('../../components/quantum/DocumentTheme/ThemeContext.js', () => ({ useTheme: () => theme.current }))
vi.mock('../../components/quantum/art/CategoryBanner.js', () => ({
  CategoryBanner: ({ finished }: { finished: boolean }) => <div data-testid="banner" data-finished={String(finished)} />,
}))

const text = copy.quantum.list
const movies = { key: 'movie', label: 'Movies' } as unknown as MediaType

function props(extra: Partial<ListHeaderProps> = {}): ListHeaderProps {
  return {
    listId: 'L1',
    registryKey: 'movie',
    mediaType: movies,
    canCheck: true,
    mark: null,
    meta: { title: 'The long film list', description: null, status: null },
    totals: { done: 1, total: 4, minutesLeft: 90 },
    runtimesPending: 0,
    checking: false,
    busy: false,
    busyKind: 'reset',
    moreOpen: false,
    onCheck: vi.fn(),
    onMore: vi.fn(),
    onClose: vi.fn(),
    ...extra,
  }
}

const button = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  theme.current = 'quantum'
})

afterEach(cleanup)

/** The list's header as ListView draws it (BL-070 slice 5): the category, the title with its chip, the description, the progress, three buttons. */
describe('ListHeader', () => {
  it('names the category and the list, and falls back to the registry key for an unknown category', () => {
    const { container, rerender } = render(<ListHeader {...props()} />)
    expect(container.querySelector('.q-kicker')!.textContent).toBe(categoryLabel(movies))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The long film list')

    rerender(<ListHeader {...props({ mediaType: undefined, registryKey: 'zine' })} />)
    expect(container.querySelector('.q-kicker')!.textContent).toBe('zine')
  })

  it('keeps the last word and the status chip together as one unit (BL-256)', () => {
    const { container } = render(<ListHeader {...props({ meta: { title: 'The long film list', description: null, status: 'ongoing' } })} />)
    const tail = container.querySelector('.q-title-tail')!

    expect(tail.textContent).toContain('list')
    expect(tail.textContent).not.toContain('film')
    expect(tail.querySelector('.q-status')).not.toBeNull()
    expect(container.querySelector('.q-run')).toBeNull()
  })

  it('eX-Zed sets the words on paper runs and draws the banner, finished only when every item is done', () => {
    theme.current = 'exzed'
    const { container, rerender } = render(<ListHeader {...props()} />)
    expect(container.querySelectorAll('.q-run').length).toBeGreaterThan(1)
    expect(screen.getByTestId('banner').dataset['finished']).toBe('false')

    rerender(<ListHeader {...props({ totals: { done: 4, total: 4, minutesLeft: 0 } })} />)
    expect(screen.getByTestId('banner').dataset['finished']).toBe('true')

    rerender(<ListHeader {...props({ totals: { done: 0, total: 0, minutesLeft: 0 } })} />)
    expect(screen.getByTestId('banner').dataset['finished']).toBe('false')
  })

  it('Quantum draws no banner', () => {
    render(<ListHeader {...props()} />)
    expect(screen.queryByTestId('banner')).toBeNull()
  })

  it('shows the description only when the list has one', () => {
    const { container, rerender } = render(<ListHeader {...props()} />)
    expect(container.textContent).not.toContain('About these films')

    rerender(<ListHeader {...props({ meta: { title: 'T', description: 'About these films', status: null } })} />)
    expect(container.textContent).toContain('About these films')
  })

  it('offers the check only for a list built from a source', () => {
    const { rerender } = render(<ListHeader {...props()} />)
    expect(screen.queryByRole('button', { name: text.checkForUpdates })).not.toBeNull()

    rerender(<ListHeader {...props({ canCheck: false })} />)
    expect(screen.queryByRole('button', { name: text.checkForUpdates })).toBeNull()
  })

  it('check, more and close call back; more hands over its own button as the anchor', () => {
    const given = props()
    render(<ListHeader {...given} />)
    fireEvent.click(button(text.checkForUpdates))
    const more = button(text.moreMenu.kicker)
    fireEvent.click(more)
    fireEvent.click(button(text.close))

    expect(given.onCheck).toHaveBeenCalledTimes(1)
    expect(given.onMore).toHaveBeenCalledWith(more)
    expect(given.onClose).toHaveBeenCalledTimes(1)
  })

  it('says it is checking and holds the check button meanwhile', () => {
    const { container } = render(<ListHeader {...props({ checking: true })} />)
    expect(button(text.updates.checking)).toHaveProperty('disabled', true)
    expect(container.querySelector('.q-check-btn .q-spin')).not.toBeNull()
  })

  it('while a whole-list rewrite runs, all three are disabled and say why (H-012, H-015)', () => {
    render(<ListHeader {...props({ busy: true, busyKind: 'order' })} />)
    for (const name of [text.checkForUpdates, text.moreMenu.kicker, text.close]) {
      expect(button(name)).toHaveProperty('disabled', true)
      expect(button(name).getAttribute('aria-description')).toBe(copy.quantum.hold.wait.order)
    }
  })

  it('marks the more button as open', () => {
    const { rerender } = render(<ListHeader {...props()} />)
    expect(button(text.moreMenu.kicker).getAttribute('aria-expanded')).toBe('false')

    rerender(<ListHeader {...props({ moreOpen: true })} />)
    expect(button(text.moreMenu.kicker).getAttribute('aria-expanded')).toBe('true')
  })
})

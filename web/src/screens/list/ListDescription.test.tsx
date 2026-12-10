// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ListDescription } from './ListDescription.js'
import { ThemeContext } from '../../components/quantum/DocumentTheme/ThemeContext.js'

/**
 * H-037 and X-017: a long list description folds to two lines. jsdom has no layout, so the box's `scrollHeight` and `clientHeight` are what the test says
 * they are, and `ResizeObserver` is a stand-in the test fires by hand; the measuring itself (the numbers against each other) is what is under test.
 */
const layout = { scroll: 40, client: 40 }
const observers: (() => void)[] = []

beforeEach(() => {
  layout.scroll = 40
  layout.client = 40
  observers.length = 0
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => layout.scroll })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => layout.client })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        observers.push(callback)
      }
      observe() {}
      disconnect() {}
    },
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  delete (HTMLElement.prototype as { scrollHeight?: number }).scrollHeight
  delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight
})

const LONG = 'Geralt of Rivia, the monster hunter, walks a road from the books to the games and the screen, and every stop on it is a list of its own to tick off.'
const toggle = () => screen.queryByRole('button', { name: /^(More|Less)$/ })
const text = () => document.querySelector('.q-list-description')!

describe('ListDescription', () => {
  it('has no control when the description fits two lines, and says it whole', () => {
    render(<ListDescription text="Short." />)

    expect(toggle()).toBeNull()
    expect(text().textContent).toBe('Short.')
  })

  it('is clamped, with More, a triangle pointing down and aria-expanded false, when it is longer than two lines', () => {
    layout.scroll = 60
    render(<ListDescription text={LONG} />)
    const more = screen.getByRole('button', { name: 'More' })

    expect(more.getAttribute('aria-expanded')).toBe('false')
    expect(more.getAttribute('aria-controls')).toBe(text().id)
    expect(text().id).not.toBe('')
    expect(more.querySelector('svg')?.style.transform).toBe('')
    expect(more.closest('.q-list-desc')?.getAttribute('data-open')).toBe('false')
  })

  it('shows it all on More and ends with Less and a triangle pointing up; the text is one whole node in both states', () => {
    layout.scroll = 60
    render(<ListDescription text={LONG} />)
    const first = text().firstChild
    expect(text().childNodes).toHaveLength(1)
    expect(text().textContent).toBe(LONG)

    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    const less = screen.getByRole('button', { name: 'Less' })

    expect(less.getAttribute('aria-expanded')).toBe('true')
    expect(less.querySelector('svg')?.style.transform).toBe('rotate(180deg)')
    expect(less.closest('.q-list-desc')?.getAttribute('data-open')).toBe('true')
    expect(text().childNodes).toHaveLength(1)
    expect(text().textContent).toBe(LONG)
    expect(text().firstChild).toBe(first)
  })

  it('folds again on Less, and does not move the focus on either press', () => {
    layout.scroll = 60
    render(<ListDescription text={LONG} />)
    const button = screen.getByRole('button', { name: 'More' })
    button.focus()

    fireEvent.click(button)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Less' }))
    fireEvent.click(screen.getByRole('button', { name: 'Less' }))

    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'More' }))
    expect(screen.getByRole('button', { name: 'More' }).getAttribute('aria-expanded')).toBe('false')
  })

  it('is folded again every time a list opens: the state is not kept', () => {
    layout.scroll = 60
    const view = render(<ListDescription key="list-1" text={LONG} />)
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    expect(screen.getByRole('button', { name: 'Less' })).toBeTruthy()

    view.rerender(<ListDescription key="list-2" text={LONG} />)

    expect(screen.getByRole('button', { name: 'More' }).getAttribute('aria-expanded')).toBe('false')
  })

  it('measures again when the width changes: narrowing the window until a short description passes two lines brings the control', () => {
    render(<ListDescription text={LONG} />)
    expect(toggle()).toBeNull()

    layout.scroll = 60
    act(() => observers.forEach((callback) => callback()))

    expect(screen.getByRole('button', { name: 'More' })).toBeTruthy()

    layout.scroll = 40
    act(() => observers.forEach((callback) => callback()))

    expect(toggle()).toBeNull()
  })

  it('measures again when the text changes (an edit, a sync)', () => {
    const view = render(<ListDescription text="Short." />)
    expect(toggle()).toBeNull()

    layout.scroll = 60
    view.rerender(<ListDescription text={LONG} />)

    expect(screen.getByRole('button', { name: 'More' })).toBeTruthy()
  })

  it('is the same in eX-Zed: the words sit in a run, still one whole text node, and the control is there', () => {
    layout.scroll = 60
    render(
      <ThemeContext.Provider value="exzed">
        <ListDescription text={LONG} />
      </ThemeContext.Provider>,
    )

    expect(text().querySelector('.q-run')?.textContent).toBe(LONG)
    expect(text().querySelector('.q-run')?.childNodes).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'More' })).toBeTruthy()
  })
})

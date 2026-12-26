// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useBackgroundPeek } from './useBackgroundPeek.js'

function Shell({ on }: { on?: boolean }) {
  useBackgroundPeek(on)

  return (
    <div className="q-shell">
      <header>
        <button type="button">Settings</button>
      </header>
      <div className="q-stage">
        <div className="q-layer">
          <input aria-label="Filter" />
        </div>
        <div className="q-catcher" />
        <div className="q-scrim" />
      </div>
    </div>
  )
}

const hidden = () => document.documentElement.hasAttribute('data-peek')

function send(target: EventTarget, type: string, init: MouseEventInit = {}) {
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, ...init }))
}

const press = (target: EventTarget, init: MouseEventInit = {}) => send(target, 'pointerdown', { button: 2, buttons: 2, ...init })

function mount() {
  const view = render(<Shell />)
  const find = (selector: string) => view.container.querySelector(selector)!

  return { ...view, find }
}

/** H-054 (BL-257, task 67.1): the right button held on the background hides the app; every way the button can be let go brings it back. */
describe('useBackgroundPeek', () => {
  afterEach(() => {
    cleanup()
    document.documentElement.removeAttribute('data-peek')
  })

  it.each(['.q-shell', '.q-stage', '.q-catcher', '.q-scrim'])('hides on a right press on %s', (selector) => {
    const { find } = mount()
    press(find(selector))
    expect(hidden()).toBe(true)
  })

  it('hides on a right press on the page itself, around a capped screen', () => {
    mount()
    press(document.body)
    expect(hidden()).toBe(true)
  })

  it.each(['header', 'button', '.q-layer', 'input'])('leaves a right press on %s alone', (selector) => {
    const { find } = mount()
    press(find(selector))
    expect(hidden()).toBe(false)
  })

  it.each([
    ['the left button', { button: 0, buttons: 1 }],
    ['Control-click', { ctrlKey: true }],
    ['another button down, or a drag', { buttons: 3 }],
  ] as const)('does nothing for %s', (_name, init) => {
    const { find } = mount()
    press(find('.q-stage'), init)
    expect(hidden()).toBe(false)
  })

  it.each(['touch', 'pen'])('does nothing for a %s press', (pointerType) => {
    const { find } = mount()
    const event = new MouseEvent('pointerdown', { bubbles: true, button: 2, buttons: 2 })
    Object.defineProperty(event, 'pointerType', { value: pointerType })
    find('.q-stage').dispatchEvent(event)
    expect(hidden()).toBe(false)
  })

  it.each([
    ['release', () => send(window, 'pointerup', { button: 2, buttons: 0 })],
    ['a lost focus', () => window.dispatchEvent(new Event('blur'))],
    ['a cancelled press', () => send(window, 'pointercancel')],
    ['a move with the button up', () => send(window, 'pointermove', { buttons: 0 })],
  ] as const)('comes back on %s', (_name, back) => {
    const { find } = mount()
    press(find('.q-stage'))
    back()
    expect(hidden()).toBe(false)
  })

  it('stays hidden through a move with the button held and another button’s release', () => {
    const { find } = mount()
    press(find('.q-stage'))
    send(window, 'pointermove', { buttons: 2 })
    send(window, 'pointerup', { button: 0, buttons: 2 })
    expect(hidden()).toBe(true)
  })

  // H-054, item 6: the setting turned off.
  it('does nothing at all when the setting is off: the press goes where it went before', () => {
    const view = render(<Shell on={false} />)
    const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 2, buttons: 2 })
    view.container.querySelector('.q-stage')!.dispatchEvent(event)
    expect(hidden()).toBe(false)
    expect(event.defaultPrevented).toBe(false)
  })

  it('leaves nothing hidden when unmounted mid-hold', () => {
    const { find, unmount } = mount()
    press(find('.q-stage'))
    unmount()
    expect(hidden()).toBe(false)
  })
})

/** Task 67.2: nothing is closed or changed while hidden, so no press, key or wheel reaches the app until it is back. */
describe('useBackgroundPeek, while hidden', () => {
  const heard: string[] = []
  const TYPES = ['pointerdown', 'mousedown', 'click', 'auxclick', 'dblclick', 'keydown', 'keypress', 'keyup', 'wheel', 'contextmenu']
  const hear = (event: Event) => heard.push(event.type)

  // The app's own listeners, on the document as most of them are.
  const listen = () => TYPES.forEach((type) => document.addEventListener(type, hear))
  const make = (type: string) => new Event(type, { bubbles: true, cancelable: true })

  function held() {
    vi.useFakeTimers()
    const view = mount()
    listen()
    press(view.find('.q-stage'))

    return view
  }

  const release = (buttons = 0) => {
    send(window, 'pointerup', { button: 2, buttons })
    vi.runAllTimers()
  }

  afterEach(() => {
    cleanup()
    TYPES.forEach((type) => document.removeEventListener(type, hear))
    heard.length = 0
    vi.useRealTimers()
  })

  it('keeps the press that hides from everything else, and cancels it so focus stays', () => {
    vi.useFakeTimers()
    const { find } = mount()
    listen()
    const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 2, buttons: 2 })
    find('.q-scrim').dispatchEvent(event)
    expect(heard).toEqual([])
    expect(event.defaultPrevented).toBe(true)
  })

  it.each(TYPES)('stops and cancels %s', (type) => {
    const { find } = held()
    const event = make(type)
    find('input').dispatchEvent(event)
    expect(heard).toEqual([])
    expect(event.defaultPrevented).toBe(true)
  })

  it.each(TYPES)('lets %s through again once the app is back', (type) => {
    const { find } = held()
    release()
    const event = make(type)
    find('input').dispatchEvent(event)
    expect(heard).toEqual([type])
    expect(event.defaultPrevented).toBe(false)
  })

  it('keeps the click of a left button still down at the release, and lets the next one through', () => {
    const { find } = held()
    release(1)
    expect(hidden()).toBe(false)
    send(window, 'pointerup', { button: 0, buttons: 0 })
    // The click follows its release in the same task.
    find('button').dispatchEvent(make('click'))
    expect(heard).toEqual([])
    vi.runAllTimers()
    find('button').dispatchEvent(make('click'))
    expect(heard).toEqual(['click'])
  })

  it('stays blocked when hidden again before the last release has settled', () => {
    const { find } = held()
    send(window, 'pointerup', { button: 2, buttons: 0 })
    press(find('.q-stage'))
    vi.runAllTimers()
    find('input').dispatchEvent(make('keydown'))
    expect(heard).toEqual([])
  })

  it('lets a new press through even before the block’s timer has run: every button was up', () => {
    const { find } = held()
    send(window, 'pointerup', { button: 2, buttons: 0 })
    send(window, 'pointermove', { buttons: 0 })
    press(find('button'), { button: 0, buttons: 1 })
    expect(heard).toEqual(['pointerdown'])
  })

  // A rename's guard listens on the window itself; a rename begins after this hook mounts.
  it('keeps the press that hides from the window’s own later listeners too', () => {
    vi.useFakeTimers()
    const { find } = mount()
    const later: string[] = []
    const note = (event: Event) => later.push(event.type)
    window.addEventListener('pointerdown', note, true)
    press(find('.q-stage'))
    window.removeEventListener('pointerdown', note, true)
    expect(later).toEqual([])
  })

  it('blocks nothing once unmounted', () => {
    const { unmount } = held()
    unmount()
    document.body.dispatchEvent(make('keydown'))
    expect(heard).toEqual(['keydown'])
  })
})

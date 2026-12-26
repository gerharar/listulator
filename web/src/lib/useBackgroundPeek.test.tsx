// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useBackgroundPeek } from './useBackgroundPeek.js'

function Shell() {
  useBackgroundPeek()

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

  it('leaves nothing hidden when unmounted mid-hold', () => {
    const { find, unmount } = mount()
    press(find('.q-stage'))
    unmount()
    expect(hidden()).toBe(false)
  })
})

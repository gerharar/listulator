// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { LiveRegionProvider } from '../LiveRegion/LiveRegion.js'
import { ThemeContext } from '../DocumentTheme/ThemeContext.js'
import { ToastProvider, useToast, type ToastContextValue } from './Toast.js'

/** H-054 (task 67.3): a toast's time stops while the hold hides the app, so an Undo cannot run out unseen. */

let toasts: ToastContextValue
let renders = 0

function Grab() {
  toasts = useToast()
  renders++

  return null
}

const toast = () => document.querySelector('.q-toast')
const undo = { text: 'List was reset', actionLabel: 'Undo', onAction: () => {} }
const show = () => act(() => toasts.showToast(undo))
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
/** What useBackgroundPeek does; the toast hears of it a microtask later. */
const hold = () => act(async () => document.documentElement.setAttribute('data-peek', ''))
const release = () => act(async () => document.documentElement.removeAttribute('data-peek'))

describe('a toast while the app is hidden', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    render(
      <ThemeContext.Provider value="quantum">
        <LiveRegionProvider>
          <ToastProvider>
            <Grab />
          </ToastProvider>
        </LiveRegionProvider>
      </ThemeContext.Provider>,
    )
  })

  afterEach(() => {
    cleanup()
    document.documentElement.removeAttribute('data-peek')
    vi.useRealTimers()
  })

  it('keeps the time it had left through a hold of ten seconds', async () => {
    show()
    pass(2000)
    await hold()
    pass(10_000)
    expect(toast()).not.toBeNull()
    await release()

    pass(2999)
    expect(toast()).not.toBeNull()
    pass(1)
    expect(toast()).toBeNull()
  })

  it('adds up what was seen over several holds', async () => {
    show()
    for (let seen = 0; seen < 4; seen++) {
      pass(1000)
      await hold()
      pass(5000)
      await release()
    }
    expect(toast()).not.toBeNull()
    pass(1000)
    expect(toast()).toBeNull()
  })

  it('starts its time on return when it arrives during the hold', async () => {
    await hold()
    show()
    pass(10_000)
    expect(toast()).not.toBeNull()
    await release()

    pass(4999)
    expect(toast()).not.toBeNull()
    pass(1)
    expect(toast()).toBeNull()
  })

  it('gives a toast that replaces another its own full time', async () => {
    show()
    pass(4000)
    show()
    pass(4999)
    expect(toast()).not.toBeNull()
    pass(1)
    expect(toast()).toBeNull()
  })

  // The list screen is one of the consumers: it must not be drawn again in the middle of the fade.
  it('does not draw the screens that raise toasts again when a hold starts or ends', async () => {
    show()
    const before = renders
    await hold()
    await release()
    expect(renders).toBe(before)
  })

  it('leaves a sticky toast as it is', async () => {
    act(() => toasts.showToast({ text: 'Resetting the list…', sticky: true }))
    await hold()
    await release()
    pass(60_000)
    expect(toast()).not.toBeNull()
  })
})

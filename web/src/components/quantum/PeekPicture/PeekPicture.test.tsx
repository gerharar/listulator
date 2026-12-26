// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { ThemeContext } from '../DocumentTheme/ThemeContext.js'
import { PeekProvider } from '../Home/PeekSetting.js'
import { PeekPicture } from './PeekPicture.js'

/** H-056 (task 68.1): one picture per Quantum skin, loaded when idle and drawn only during the hold. */

/** Every picture asked for, and how to say it has or has not loaded. */
let asked: { src: string; load: () => void; fail: () => void }[] = []

class FakeImage {
  src = ''
  decode() {
    return new Promise<void>((resolve, reject) =>
      asked.push({ src: this.src, load: resolve, fail: () => reject(new Error('broken')) }),
    )
  }
}

const picture = () => document.querySelector<HTMLImageElement>('.q-peek')
const idle = () => act(async () => void vi.runAllTimers())
const loaded = () => act(async () => asked.at(-1)!.load())
const hold = () => act(async () => document.documentElement.setAttribute('data-peek', ''))
const release = () => act(async () => document.documentElement.removeAttribute('data-peek'))

function tree(skin: string, on = true) {
  return (
    <ThemeContext.Provider value="quantum">
      <PeekProvider on={on}>
        <PeekPicture skin={skin} />
      </PeekProvider>
    </ThemeContext.Provider>
  )
}

describe('PeekPicture', () => {
  beforeEach(() => {
    asked = []
    vi.useFakeTimers()
    vi.stubGlobal('Image', FakeImage)
  })

  afterEach(() => {
    cleanup()
    document.documentElement.removeAttribute('data-peek')
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('loads the current skin’s picture when idle, and only that one, without drawing it', async () => {
    render(tree('dark-orange'))
    expect(asked).toEqual([])
    await idle()
    await loaded()

    expect(asked.map((entry) => entry.src)).toEqual([expect.stringContaining('peek-dark-orange')])
    expect(picture()).toBeNull()
  })

  it.each(['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone'])(
    'draws %s’s own picture during the hold, and takes it back on release',
    async (skin) => {
      render(tree(skin))
      await idle()
      await loaded()
      await hold()

      expect(picture()!.getAttribute('src')).toContain(`peek-${skin}`)
      expect(picture()!.hasAttribute('data-in')).toBe(true)
      expect(picture()!.getAttribute('aria-hidden')).toBe('true')
      expect(picture()!.getAttribute('alt')).toBe('')
      await release()
      expect(picture()!.hasAttribute('data-in')).toBe(false)
    },
  )

  it('shows the plain background when the picture is not ready as the hold begins: it never pops in late', async () => {
    render(tree('dark-blue'))
    await idle()
    await hold()
    await loaded()
    expect(picture()).toBeNull()

    await release()
    await hold()
    expect(picture()).not.toBeNull()
  })

  it('shows the plain background for a picture that failed to load', async () => {
    render(tree('dark-blue'))
    await idle()
    await act(async () => asked.at(-1)!.fail())
    await hold()
    expect(picture()).toBeNull()
  })

  it('takes the new skin’s picture after a change, and never draws the old one', async () => {
    const view = render(tree('dark-orange'))
    await idle()
    await loaded()
    await hold()
    await release()

    view.rerender(tree('light-bone'))
    expect(picture()).toBeNull()
    await idle()
    await loaded()
    await hold()
    expect(picture()!.getAttribute('src')).toContain('peek-light-bone')
  })

  it('loads nothing with the setting off', async () => {
    render(tree('dark-orange', false))
    await idle()
    expect(asked).toEqual([])
  })

  it('has nothing for a skin without a picture', async () => {
    render(tree('light-grey'))
    await idle()
    await hold()
    expect(asked).toEqual([])
    expect(picture()).toBeNull()
  })
})

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { read } from '../../../styles/theme/cssGuard.js'
import { PeekProvider } from '../Home/PeekSetting.js'
import { SkinPicture } from './SkinPicture.js'

/** H-056 as H-058 changed it (task 68.4): one picture per Quantum skin, part of the background at all times. */

/** Every picture asked for, and how to say it has or has not loaded. */
let asked: { src: string; load: () => void; fail: () => void }[] = []

class FakeImage {
  src = ''
  decode() {
    return new Promise<void>((resolve, reject) => asked.push({ src: this.src, load: resolve, fail: () => reject(new Error('broken')) }))
  }
}

const picture = () => document.querySelector<HTMLImageElement>('.q-skin-picture')
const idle = () => act(async () => void vi.runAllTimers())
const loaded = () => act(async () => asked.at(-1)!.load())

const tree = (skin: string, peek = true) => (
  <PeekProvider on={peek}>
    <SkinPicture skin={skin} />
  </PeekProvider>
)

describe('SkinPicture', () => {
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

  it.each(['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone', 'light-grey'])('draws %s’s own picture once it is there, with no hold, as decoration', async (skin) => {
    render(tree(skin))
    expect(picture()).toBeNull()
    await idle()
    await loaded()

    expect(asked.map((entry) => entry.src)).toEqual([expect.stringContaining(`peek-${skin}`)])
    expect(picture()!.getAttribute('src')).toContain(`peek-${skin}`)
    expect(picture()!.getAttribute('aria-hidden')).toBe('true')
    expect(picture()!.getAttribute('alt')).toBe('')
  })

  it('shows with "Enable background peek" off: the picture belongs to the skin', async () => {
    render(tree('dark-blue', false))
    await idle()
    await loaded()
    expect(picture()).not.toBeNull()
  })

  it('may arrive during a hold', async () => {
    render(tree('dark-blue'))
    await idle()
    await act(async () => document.documentElement.setAttribute('data-peek', ''))
    await loaded()
    expect(picture()).not.toBeNull()
  })

  it('takes the old picture away at once after a skin change, and brings the new one when it is ready', async () => {
    const view = render(tree('dark-orange'))
    await idle()
    await loaded()

    view.rerender(tree('light-bone'))
    expect(picture()).toBeNull()
    await idle()
    await loaded()
    expect(picture()!.getAttribute('src')).toContain('peek-light-bone')
  })

  it('leaves the plain background for a picture that failed, and for a skin without one', async () => {
    const view = render(tree('dark-blue'))
    await idle()
    await act(async () => asked.at(-1)!.fail())
    expect(picture()).toBeNull()

    view.rerender(tree('no-such-skin'))
    await idle()
    expect(asked).toHaveLength(1)
    expect(picture()).toBeNull()
  })
})

describe('SkinPicture.css', () => {
  const sheet = () => read('components/quantum/SkinPicture/SkinPicture.css')

  it('keeps the top and bottom of the screen free of the picture with a second fade, crossed with the side one (H-058)', () => {
    expect(sheet()).toContain('rgb(0 0 0 / var(--q-picture-edge)) 80px, #000 150px, #000 calc(100% - 100px), rgb(0 0 0 / var(--q-picture-edge)) calc(100% - 30px)')
    expect(sheet()).toMatch(/-webkit-mask-composite: source-in;\s*mask-composite: intersect;/)
  })

  it('lifts that fade during the hold, over the time the rest takes to go, and at once under reduced motion', () => {
    expect(sheet()).toMatch(/@property --q-picture-edge \{\s*syntax: '<number>';\s*inherits: false;\s*initial-value: 0;/)
    expect(sheet()).toMatch(/transition: --q-picture-edge var\(--d-scrim\) linear;/)
    expect(sheet()).toMatch(/html\[data-peek\] \.q-skin-picture \{\s*--q-picture-edge: 1;/)
    expect(sheet()).toMatch(/html\[data-reduced\] \.q-skin-picture \{\s*animation: none;\s*transition: none;/)
  })

  it('multiplies on both light skins, so only what is darker than the ground shows (H-056, H-057)', () => {
    const css = read('components/quantum/SkinPicture/SkinPicture.css')
    expect(css).toMatch(/\[data-theme='light-bone'\] \.q-skin-picture,\s*\[data-theme='light-grey'\] \.q-skin-picture \{\s*mix-blend-mode: multiply;/)
  })
})

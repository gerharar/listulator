// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { PeekScene } from './PeekScene.js'

/** X-056 (task 68.2): eX-Zed's layer for the hold. Its drawing is CSS (`exzed-art.css`); what is here is when it is in the page. */

let asked: { src: string; load: () => void }[] = []

class FakeImage {
  src = ''
  decode() {
    return new Promise<void>((resolve) => asked.push({ src: this.src, load: resolve }))
  }
}

const layer = () => document.querySelector('.q-peek-art')
const idle = () => act(async () => void vi.runAllTimers())
const loadAll = () => act(async () => asked.forEach((entry) => entry.load()))
const hold = () => act(async () => document.documentElement.setAttribute('data-peek', ''))
const release = () => act(async () => document.documentElement.removeAttribute('data-peek'))
const names = () => asked.map((entry) => entry.src.replace(/^.*\//, '')).sort()

describe('PeekScene', () => {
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

  it.each([
    ['exzed-1d', ['lode-heart-6.png', 'lode-heart-8.png']],
    [
      'exzed-1c',
      [
        'space-ground-right.png',
        'space-left.png',
        'space-parapet.png',
        'space-right.png',
        'star-tile.png',
        'xen-dish.png',
        'xen-dome.png',
        'xen-planet.png',
        'xen-rocket.png',
      ],
    ],
    [
      'exzed-1e',
      [
        'ikigai-balloon.png',
        'ikigai-island.png',
        'ikigai-sea-join.png',
        'ikigai-serpent.png',
        'island-sea-left.png',
        'island-shore-left.png',
        'island-shore-right.png',
        'star-tile.png',
      ],
    ],
  ])(
    '%s: loads its own files when idle and draws the layer only during the hold',
    async (skin, files) => {
      render(<PeekScene skin={skin} />)
      await idle()
      await loadAll()
      expect(names()).toEqual(files)
      expect(layer()).toBeNull()

      await hold()
      expect(layer()!.hasAttribute('data-in')).toBe(true)
      expect(layer()!.getAttribute('aria-hidden')).toBe('true')
      await release()
      expect(layer()!.hasAttribute('data-in')).toBe(false)
    },
  )

  it.each([
    ['exzed-1c', ['parapet', 'ground', 'left', 'right', 'planet', 'dome', 'dish', 'rocket']],
    ['exzed-1e', ['sea', 'join', 'left', 'right', 'serpent', 'island', 'balloon']],
    ['exzed-1d', []],
  ])('%s: the scene’s pieces, in the order they are painted', async (skin, pieces) => {
    render(<PeekScene skin={skin} />)
    await idle()
    await loadAll()
    await hold()

    expect(
      [...document.querySelectorAll('.q-peek-art > .q-peek-scene > [data-piece]')].map((piece) =>
        piece.getAttribute('data-piece'),
      ),
    ).toEqual(pieces)
  })

  it('shows the plain background until every file of the skin is there', async () => {
    render(<PeekScene skin="exzed-1d" />)
    await idle()
    await act(async () => asked[0]!.load())
    await hold()
    expect(layer()).toBeNull()
  })

  // Lotus has no art at all; Focal's and Glemt's stripes are part of their background at all times (X-056 item 3).
  it.each(['exzed-1l', 'exzed-1a', 'exzed-1b'])('%s: nothing is loaded or drawn for the hold', async (skin) => {
    render(<PeekScene skin={skin} />)
    await idle()
    await hold()
    expect(asked).toEqual([])
    expect(layer()).toBeNull()
  })
})

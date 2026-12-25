// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { onFontsArrive } from './onFontsArrive.js'

/** BL-261: WebKit can load a face the page's CSS asked for and never send `loadingdone`; `fonts.ready` it does resolve. */
function fakeFonts(status: 'loading' | 'loaded' = 'loaded') {
  const events = new EventTarget()
  let settle = () => {}
  let ready = Promise.resolve()
  const pending = () => void (ready = new Promise<void>((resolve) => (settle = resolve)))
  if (status === 'loading') pending()
  const fonts = {
    status,
    get ready() {
      return ready
    },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  }
  Object.defineProperty(document, 'fonts', { configurable: true, value: fonts })

  return {
    starts() {
      pending()
      events.dispatchEvent(new Event('loading'))
    },
    async settles() {
      settle()
      await ready
    },
    done: () => void events.dispatchEvent(new Event('loadingdone')),
  }
}

afterEach(() => void Reflect.deleteProperty(document, 'fonts'))

describe('onFontsArrive', () => {
  it('measures on loadingdone', () => {
    const fonts = fakeFonts()
    const measure = vi.fn()
    onFontsArrive(measure)
    fonts.done()

    expect(measure).toHaveBeenCalledTimes(1)
  })

  it('measures when a load that starts later settles with no loadingdone', async () => {
    const fonts = fakeFonts()
    const measure = vi.fn()
    onFontsArrive(measure)
    fonts.starts()
    expect(measure).not.toHaveBeenCalled()
    await fonts.settles()

    expect(measure).toHaveBeenCalledTimes(1)
  })

  it('measures when the load already under way at the start settles', async () => {
    const fonts = fakeFonts('loading')
    const measure = vi.fn()
    onFontsArrive(measure)
    await fonts.settles()

    expect(measure).toHaveBeenCalledTimes(1)
  })

  it('does nothing while nothing loads', async () => {
    fakeFonts()
    const measure = vi.fn()
    onFontsArrive(measure)
    await Promise.resolve()

    expect(measure).not.toHaveBeenCalled()
  })

  it('stops: no event and no load under way measures after it', async () => {
    const fonts = fakeFonts('loading')
    const measure = vi.fn()
    onFontsArrive(measure)()
    fonts.done()
    await fonts.settles()
    fonts.starts()
    await fonts.settles()

    expect(measure).not.toHaveBeenCalled()
  })

  it('is quiet where there is no FontFaceSet', () => {
    expect(() => onFontsArrive(vi.fn())()).not.toThrow()
  })
})

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePeeking } from '../../../lib/useBackgroundPeek.js'
import { usePeekSetting } from '../Home/PeekSetting.js'

/** WebKit has no `requestIdleCallback`: a short wait, past the first screen's own work. */
const IDLE_FALLBACK_MS = 200

function whenIdle(run: () => void): () => void {
  if (window.requestIdleCallback) {
    const asked = window.requestIdleCallback(run)

    return () => window.cancelIdleCallback(asked)
  }
  const timer = setTimeout(run, IDLE_FALLBACK_MS)

  return () => clearTimeout(timer)
}

function decode(url: string): Promise<void> {
  const loading = new Image()
  loading.src = url

  return loading.decode()
}

/**
 * The art of a hold (H-056, X-056): `urls` are loaded and decoded when the app is idle, the current skin's only, so they are there before the first
 * hold; not all ready, or one broken, when a hold begins: that hold shows the plain background. `drawn` says whether the art's element belongs in the
 * page (from the first hold that had it, so it can fade out again), and `ref` goes on it: it carries `data-in` while the hold lasts.
 */
export function usePeekArt<E extends HTMLElement>(urls: readonly string[] | undefined) {
  const { on } = usePeekSetting()
  const peeking = usePeeking()
  const key = urls?.join(' ')
  const [ready, setReady] = useState<string>()
  // What the last hold found ready as it began: art that arrives during a hold waits for the next one.
  const [hold, setHold] = useState<{ peeking: boolean; key?: string | undefined }>({
    peeking: false,
  })
  if (hold.peeking !== peeking)
    setHold({ peeking, key: peeking ? (ready === key ? key : undefined) : hold.key })
  const drawn = key !== undefined && hold.key === key
  const ref = useRef<E>(null)

  useEffect(() => {
    if (!on || key === undefined) return
    let wanted = true
    const cancel = whenIdle(() => {
      Promise.all(key.split(' ').map(decode)).then(
        () => wanted && setReady(key),
        () => undefined,
      )
    })

    return () => {
      wanted = false
      cancel()
    }
  }, [on, key])

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    // Read once, so art drawn this moment has its hidden state first and fades in from it.
    void element.offsetWidth
    element.toggleAttribute('data-in', peeking)
  }, [drawn, peeking])

  return { drawn, ref }
}

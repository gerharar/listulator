import { useLayoutEffect, useRef, useState } from 'react'
import { usePeeking } from '../../../lib/useBackgroundPeek.js'
import { useDecoded } from '../../../lib/useDecoded.js'
import { usePeekSetting } from '../Home/PeekSetting.js'

/**
 * The art of a hold (X-056): `urls` are loaded when the app is idle, the current skin's only, so they are there before the first hold; not all ready,
 * or one broken, when a hold begins: that hold shows the plain background. `drawn` says whether the art's element belongs in the page (from the first
 * hold that had it, so it can fade out again), and `ref` goes on it: it carries `data-in` while the hold lasts.
 */
export function usePeekArt<E extends HTMLElement>(urls: readonly string[] | undefined) {
  const { on } = usePeekSetting()
  const peeking = usePeeking()
  const key = urls?.join(' ')
  const ready = useDecoded(on ? urls : undefined)
  // What the last hold found ready as it began: art that arrives during a hold waits for the next one.
  const [hold, setHold] = useState<{ peeking: boolean; key?: string | undefined }>({ peeking: false })
  if (hold.peeking !== peeking) setHold({ peeking, key: peeking ? (ready ? key : undefined) : hold.key })
  const drawn = key !== undefined && hold.key === key
  const ref = useRef<E>(null)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    // Read once, so art drawn this moment has its hidden state first and fades in from it.
    void element.offsetWidth
    element.toggleAttribute('data-in', peeking)
  }, [drawn, peeking])

  return { drawn, ref }
}

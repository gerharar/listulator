import './PeekPicture.css'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePeeking } from '../../../lib/useBackgroundPeek.js'
import { usePeekSetting } from '../Home/PeekSetting.js'
import darkBlue from './art/peek-dark-blue.webp'
import darkGreen from './art/peek-dark-green.webp'
import darkOrange from './art/peek-dark-orange.webp'
import darkViolet from './art/peek-dark-violet.webp'
import lightBone from './art/peek-light-bone.webp'

/** By `data-theme`, as the files are named. A skin that is not here has no picture. */
const PICTURES: Partial<Record<string, string>> = {
  'dark-orange': darkOrange,
  'dark-green': darkGreen,
  'dark-blue': darkBlue,
  'dark-violet': darkViolet,
  'light-bone': lightBone,
}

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

/**
 * H-056: the skin's picture behind everything, during the hold only. It is loaded and decoded when the app is idle, the current skin's only, so it is
 * there before the first hold; not ready or broken when a hold begins, that hold shows the plain background. Nothing is in the page before the first one.
 */
export function PeekPicture({ skin }: { skin: string }) {
  const { on } = usePeekSetting()
  const peeking = usePeeking()
  const url = PICTURES[skin]
  const [ready, setReady] = useState<string>()
  // What the last hold found ready as it began: a picture that arrives during a hold waits for the next one.
  const [hold, setHold] = useState<{ peeking: boolean; url?: string | undefined }>({
    peeking: false,
  })
  if (hold.peeking !== peeking)
    setHold({ peeking, url: peeking ? (ready === url ? url : undefined) : hold.url })
  const drawn = url !== undefined && hold.url === url
  const image = useRef<HTMLImageElement>(null)

  useEffect(() => {
    if (!on || url === undefined) return
    let wanted = true
    const cancel = whenIdle(() => {
      const loading = new Image()
      loading.src = url
      loading.decode().then(
        () => wanted && setReady(url),
        () => undefined,
      )
    })

    return () => {
      wanted = false
      cancel()
    }
  }, [on, url])

  useLayoutEffect(() => {
    const element = image.current
    if (!element) return
    // Read once, so a picture drawn this moment has its hidden state first and fades in from it.
    void element.offsetWidth
    element.toggleAttribute('data-in', peeking)
  }, [drawn, peeking])

  return drawn ? <img ref={image} className="q-peek" src={url} alt="" aria-hidden="true" /> : null
}

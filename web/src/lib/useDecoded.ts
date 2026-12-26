import { useEffect, useState } from 'react'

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

/** Loads and decodes `urls` when the app is idle; true once all of them are there. One that fails leaves it false. */
export function useDecoded(urls: readonly string[] | undefined): boolean {
  const key = urls?.join(' ')
  const [ready, setReady] = useState<string>()

  useEffect(() => {
    if (key === undefined) return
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
  }, [key])

  return key !== undefined && ready === key
}

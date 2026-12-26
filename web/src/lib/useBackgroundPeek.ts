import { useEffect } from 'react'

/** What the background is under the pointer: nothing drawn, or what only catches a press outside (a popover's catcher, a sheet's scrim). */
const BACKGROUND = 'html, body, #root, .q-front, .q-shell, .q-stage, .q-catcher, .q-scrim'
const RIGHT = 2
const RIGHT_HELD = 2

/**
 * H-054 (BL-257): while the right button is held on the background, `<html>` carries `data-peek` and the app is faded out (App.css). Nothing is
 * closed or unmounted. It comes back on release, on a lost focus, on a cancelled press, and on the first move that arrives with the button up.
 */
export function useBackgroundPeek(): void {
  useEffect(() => {
    const root = document.documentElement
    const hide = (event: PointerEvent) => {
      if (event.button !== RIGHT || event.buttons !== RIGHT_HELD || event.ctrlKey) return
      if (event.pointerType === 'touch' || event.pointerType === 'pen') return
      if (event.target instanceof Element && event.target.matches(BACKGROUND)) root.setAttribute('data-peek', '')
    }
    const show = () => root.removeAttribute('data-peek')
    const showOnceUp = (event: PointerEvent) => {
      if ((event.buttons & RIGHT_HELD) === 0) show()
    }

    // Capture, so a handler that stops a press on its way cannot keep the app hidden.
    window.addEventListener('pointerdown', hide, true)
    window.addEventListener('pointerup', showOnceUp, true)
    window.addEventListener('pointermove', showOnceUp, true)
    window.addEventListener('pointercancel', show, true)
    window.addEventListener('blur', show)

    return () => {
      window.removeEventListener('pointerdown', hide, true)
      window.removeEventListener('pointerup', showOnceUp, true)
      window.removeEventListener('pointermove', showOnceUp, true)
      window.removeEventListener('pointercancel', show, true)
      window.removeEventListener('blur', show)
      show()
    }
  }, [])
}

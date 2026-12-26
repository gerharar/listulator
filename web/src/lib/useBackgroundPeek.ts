import { useEffect, useSyncExternalStore } from 'react'

/** What the background is under the pointer: nothing drawn, or what only catches a press outside (a popover's catcher, a sheet's scrim). */
const BACKGROUND = 'html, body, #root, .q-front, .q-shell, .q-stage, .q-catcher, .q-scrim'
const RIGHT = 2
const RIGHT_HELD = 2
/** What would reach the app while it is hidden: presses, keys and the wheel. */
const BLOCKED = ['pointerdown', 'mousedown', 'click', 'auxclick', 'dblclick', 'keydown', 'keypress', 'keyup', 'wheel', 'contextmenu'] as const
/** Not passive: a wheel can then be cancelled. */
const BLOCKING = { capture: true, passive: false } as const

const peeking = () => document.documentElement.hasAttribute('data-peek')

function watchPeek(changed: () => void): () => void {
  const observer = new MutationObserver(changed)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-peek'] })

  return () => observer.disconnect()
}

/** Whether the hold is hiding the app right now, for what must wait meanwhile. */
export function usePeeking(): boolean {
  return useSyncExternalStore(watchPeek, peeking, () => false)
}

/**
 * H-054 (BL-257): while the right button is held on the background, `<html>` carries `data-peek` and the app is faded out (App.css). Nothing is
 * closed, changed or unmounted: the press that hides, and every press, key and wheel until the app is back, stops at the window. It comes back on
 * release, on a lost focus, on a cancelled press, and on the first move that arrives with the button up. Switched off (the setting), nothing listens.
 */
export function useBackgroundPeek(on = true): void {
  useEffect(() => {
    if (!on) return
    const root = document.documentElement
    let blocking = false
    let ending: ReturnType<typeof setTimeout> | undefined

    // Immediate: a rename's guard listens on the window too, from after this hook mounted, and must not hear the press that hides. Listeners the window
    // already had when the hold began still come before the block.
    const block = (event: Event) => {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    const forgetEnding = () => {
      clearTimeout(ending)
      ending = undefined
    }
    const startBlocking = () => {
      forgetEnding()
      blocking = true
      for (const type of BLOCKED) window.addEventListener(type, block, BLOCKING)
    }
    const stopBlocking = () => {
      forgetEnding()
      blocking = false
      for (const type of BLOCKED) window.removeEventListener(type, block, BLOCKING)
    }

    const onPress = (event: PointerEvent) => {
      // A press is only announced as `pointerdown` when no other button was down, so whatever was being waited for is over.
      if (blocking && !root.hasAttribute('data-peek')) stopBlocking()
      if (event.button !== RIGHT || event.buttons !== RIGHT_HELD || event.ctrlKey) return
      if (event.pointerType === 'touch' || event.pointerType === 'pen') return
      if (!(event.target instanceof Element && event.target.matches(BACKGROUND))) return
      root.setAttribute('data-peek', '')
      block(event)
      startBlocking()
    }
    const show = () => {
      root.removeAttribute('data-peek')
      stopBlocking()
    }
    const showOnceUp = (event: PointerEvent) => {
      if (!blocking || (event.buttons & RIGHT_HELD) !== 0) return
      root.removeAttribute('data-peek')
      // With another button still down its click is yet to come, and is not for what has just reappeared. A click follows its release in the same task.
      if (event.buttons !== 0) return
      ending ??= setTimeout(stopBlocking)
    }

    // Capture, so a handler that stops a press on its way cannot keep the app hidden.
    window.addEventListener('pointerdown', onPress, true)
    window.addEventListener('pointerup', showOnceUp, true)
    window.addEventListener('pointermove', showOnceUp, true)
    window.addEventListener('pointercancel', show, true)
    window.addEventListener('blur', show)

    return () => {
      window.removeEventListener('pointerdown', onPress, true)
      window.removeEventListener('pointerup', showOnceUp, true)
      window.removeEventListener('pointermove', showOnceUp, true)
      window.removeEventListener('pointercancel', show, true)
      window.removeEventListener('blur', show)
      show()
    }
  }, [on])
}

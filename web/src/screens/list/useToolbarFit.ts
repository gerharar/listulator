import { useLayoutEffect, useState, type RefObject } from 'react'
import { FIELD_MOST, chooseToolbarFit, type ToolbarFit } from './toolbarFit.js'

export interface ToolbarFitState {
  fit: ToolbarFit
  field: number
}

const WORDS: ToolbarFitState = { fit: 'words', field: FIELD_MOST }

/**
 * Whether the toolbar is one line as it is drawn now: the right edge of its last box (the right-hand group) is inside the bar's content box. The bar is made not to wrap while it is asked
 * (`data-measuring`, a rule of eX-Zed's CSS), so the answer is the real one, not "it wrapped".
 */
function onOneLine(bar: HTMLElement): boolean {
  const last = bar.lastElementChild
  if (!last) return true
  const inner = bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight)

  return last.getBoundingClientRect().right <= inner + 0.5
}

function slackOf(bar: HTMLElement): number {
  const last = bar.lastElementChild
  if (!last) return 0
  const inner = bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight)

  return inner - last.getBoundingClientRect().right
}

/** Puts a step on the bar's DOM at once (the attribute and the field's width), so the next question is asked of it. */
function draw(bar: HTMLElement, fit: ToolbarFit, field: number): void {
  bar.dataset.fit = fit
  bar.style.setProperty('--q-field-w', `${field}px`)
}

/**
 * D71: measures the toolbar and says which step of the ladder it needs (words, a shorter field, icons). A hidden copy is not needed: the real bar is asked, in a layout effect, so
 * what is painted is already the answer. It asks again when the bar is resized, when its text changes (a facet picked, the count, a language) and when the fonts arrive; `enabled` is false
 * outside eX-Zed, where the bar is left as drawn. Returns the step to render (`data-fit` and `--q-field-w` on the bar).
 */
export function useToolbarFit(bar: RefObject<HTMLElement | null>, enabled: boolean): ToolbarFitState {
  const [state, setState] = useState<ToolbarFitState>(WORDS)

  useLayoutEffect(() => {
    const element = bar.current
    if (!enabled || !element) return undefined
    let last = ''
    let retired = false

    const measure = () => {
      if (retired) return
      // Nothing that changes the answer has changed: no layout is forced.
      const key = `${Math.round(element.clientWidth)}|${element.textContent}|${document.documentElement.lang}`
      if (key === last) return
      last = key
      element.dataset.measuring = ''
      const choice = chooseToolbarFit({
        fits: (fit) => {
          draw(element, fit, fit === 'words' ? FIELD_MOST : 160)
          return onOneLine(element)
        },
        slack: () => slackOf(element),
      })
      delete element.dataset.measuring
      draw(element, choice.fit, choice.field)
      setState((now) => (now.fit === choice.fit && now.field === choice.field ? now : choice))
    }

    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(element)
    // The face and the words arrive after the first paint on a cold start.
    void document.fonts?.ready.then(() => {
      last = ''
      measure()
    })

    return () => {
      retired = true
      observer?.disconnect()
    }
  })

  return enabled ? state : WORDS
}

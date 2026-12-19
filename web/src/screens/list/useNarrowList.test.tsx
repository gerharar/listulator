// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NARROW_LIST_WIDTH, useNarrowList, useNarrowRail } from './useNarrowList.js'

/** jsdom lays nothing out: the element's width is given, and the observer is called by hand. */
let resized: (() => void)[] = []
beforeEach(() => {
  resized = []
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly callback: () => void) {}
      observe() {
        resized.push(this.callback)
      }
      disconnect() {
        resized = resized.filter((other) => other !== this.callback)
      }
    },
  )
})
afterEach(() => vi.unstubAllGlobals())

const element = (width: number) => {
  const node = document.createElement('div')
  let now = width
  Object.defineProperty(node, 'clientWidth', { get: () => now })

  return {
    ref: { current: node },
    resize: (next: number) => {
      now = next
      act(() => resized.forEach((callback) => callback()))
    },
  }
}

describe('useNarrowList (H-050)', () => {
  it('is narrow under 960px and not from 960px up, following the element as it is resized', () => {
    expect(NARROW_LIST_WIDTH).toBe(960)
    const { ref, resize } = element(959)
    const { result } = renderHook(() => useNarrowList(ref))
    expect(result.current).toBe(true)
    resize(960)
    expect(result.current).toBe(false)
    resize(756)
    expect(result.current).toBe(true)
  })

  it('keeps its answer while the element has no width (a layer that is not laid out)', () => {
    const { ref, resize } = element(756)
    const { result } = renderHook(() => useNarrowList(ref))
    resize(0)
    expect(result.current).toBe(true)
  })
})

describe('useNarrowRail (H-050)', () => {
  const use = (narrow: boolean, saved: boolean) => {
    const save = vi.fn()
    const hook = renderHook(({ narrow, saved }) => useNarrowRail(narrow, saved, save), { initialProps: { narrow, saved } })

    return { save, hook, hidden: () => hook.result.current[0], set: (hidden: boolean) => act(() => hook.result.current[1](hidden)) }
  }

  it('is the saved choice in a wide list, and a choice there is saved', () => {
    const { hidden, set, save } = use(false, false)
    expect(hidden()).toBe(false)
    set(true)
    expect(save).toHaveBeenCalledWith(true)
  })

  it('starts folded in a narrow list whatever was saved; opening and folding it there saves nothing', () => {
    const { hidden, set, save } = use(true, false)
    expect(hidden()).toBe(true)
    set(false)
    expect(hidden()).toBe(false)
    set(true)
    expect(hidden()).toBe(true)
    expect(save).not.toHaveBeenCalled()
  })

  it('forgets a hand-opened rail once the list has been wide again', () => {
    const { hidden, set, hook } = use(true, true)
    set(false)
    expect(hidden()).toBe(false)
    hook.rerender({ narrow: false, saved: true })
    expect(hidden()).toBe(true)
    hook.rerender({ narrow: true, saved: false })
    expect(hidden()).toBe(true)
  })
})

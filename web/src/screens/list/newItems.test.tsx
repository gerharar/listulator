// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook, act } from '@testing-library/react'
import type { ListItem } from '../../lib/api.js'
import { labelsAfter, NO_LABELS, SEEN_AFTER_MS, useSeenNew, wholeRowsInView } from './newItems.js'

const item = (id: string, isNew: boolean, done = false) => ({ id, isNew, consumedAt: done ? '2026-01-01T00:00:00.000Z' : null }) as ListItem
const labelled = (state: ReturnType<typeof labelsAfter>) => [...state.labels].sort()

describe('which rows say NEW in an open list (H-062)', () => {
  it('the ones that arrived new and are not done, and they keep it when a reread says they were seen', () => {
    const first = labelsAfter([item('a', true), item('b', false), item('c', true, true)], NO_LABELS)
    expect(labelled(first)).toEqual(['a'])

    const reread = labelsAfter([item('a', false), item('b', false), item('d', true)], first)
    expect(labelled(reread)).toEqual(['a', 'd'])
  })

  it('a tick takes it at once, and undoing the tick does not bring it back', () => {
    const first = labelsAfter([item('a', true)], NO_LABELS)
    const ticked = labelsAfter([item('a', true, true)], first)
    expect(labelled(ticked)).toEqual([])

    expect(labelled(labelsAfter([item('a', true)], ticked))).toEqual([])
  })

  it('keeps the same set when nothing about the labels changed', () => {
    const first = labelsAfter([item('a', true)], NO_LABELS)

    expect(labelsAfter([item('a', true), item('b', false)], first).labels).toBe(first.labels)
  })
})

/** A list body 100px high at the top of the window, with rows and group heads placed by hand. */
function body(rows: Record<string, [number, number]>, heads: [number, number][] = []) {
  const rect = (top: number, height: number) => () => ({ top, bottom: top + height, height }) as DOMRect
  const root = document.createElement('div')
  root.getBoundingClientRect = rect(0, 100)
  for (const [top, height] of heads) {
    const head = root.appendChild(document.createElement('div'))
    head.className = 'q-group'
    head.getBoundingClientRect = rect(top, height)
  }
  for (const [id, [top, height]] of Object.entries(rows)) {
    const row = root.appendChild(document.createElement('div'))
    row.dataset.rowId = id
    row.getBoundingClientRect = rect(top, height)
  }
  document.body.appendChild(root)

  return root
}

describe('rows wholly in view', () => {
  const all = new Set(['cut-top', 'in', 'cut-bottom', 'under-head', 'flat'])

  it('counts a row only when the whole of it is inside the list', () => {
    const root = body({ 'cut-top': [-5, 20], in: [30, 20], 'cut-bottom': [90, 20], flat: [50, 0] })

    expect(wholeRowsInView(root, all)).toEqual(['in'])
  })

  it('does not count a row under the group head stuck at the top, nor one under a head being pushed out', () => {
    expect(wholeRowsInView(body({ 'under-head': [10, 20], in: [30, 20] }, [[0, 24]]), all)).toEqual(['in'])
    expect(wholeRowsInView(body({ 'under-head': [2, 20], in: [30, 20] }, [[-12, 24]]), all)).toEqual(['in'])
  })

  it('only looks at the rows asked about', () => {
    expect(wholeRowsInView(body({ in: [30, 20] }), new Set())).toEqual([])
  })
})

describe('seen after a second on screen', () => {
  let focused = true
  beforeEach(() => {
    vi.useFakeTimers()
    focused = true
    vi.spyOn(document, 'hasFocus').mockImplementation(() => focused)
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  const tick = (ms: number) => act(async () => void vi.advanceTimersByTime(ms))
  function watch(root: HTMLElement, active = true) {
    const onSeen = vi.fn()
    renderHook(() => useSeenNew({ current: root }, new Set(['a']), active, onSeen))

    return onSeen
  }

  it('says so once the row has been in view for a second, not before', async () => {
    const onSeen = watch(body({ a: [30, 20] }))

    await tick(SEEN_AFTER_MS - 200)
    expect(onSeen).not.toHaveBeenCalled()
    await tick(600)
    expect(onSeen).toHaveBeenCalledWith(['a'])
  })

  it('starts over when the row leaves the view before the second is up', async () => {
    const root = body({ a: [30, 20] })
    const row = root.querySelector<HTMLElement>('[data-row-id="a"]')!
    const inView = row.getBoundingClientRect
    const onSeen = watch(root)

    await tick(600)
    row.getBoundingClientRect = () => ({ top: 200, bottom: 220, height: 20 }) as DOMRect
    await tick(400)
    row.getBoundingClientRect = inView
    await tick(800)

    expect(onSeen).not.toHaveBeenCalled()
  })

  it('counts nothing while the window is not in front, or while another screen covers the list', async () => {
    focused = false
    const behind = watch(body({ a: [30, 20] }))
    await tick(3000)
    expect(behind).not.toHaveBeenCalled()

    focused = true
    const covered = watch(body({ a: [30, 20] }), false)
    await tick(3000)
    expect(covered).not.toHaveBeenCalled()
  })
})

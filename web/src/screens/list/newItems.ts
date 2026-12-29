import { useEffect, useRef, useState, type RefObject } from 'react'
import type { ListItem } from '../../lib/api.js'

/**
 * NEW in an open list (H-062). The server keeps an item new until it has been on screen; the label stays for as long as
 * the list is open, so what was marked seen a moment ago does not vanish under the reader's eyes. A tick takes it at once.
 */

/** How long a whole row has to be in view, with the window in front, to count as seen. */
export const SEEN_AFTER_MS = 1000
const SAMPLE_MS = 200

export interface Labels {
  /** The rows that say NEW. */
  labels: ReadonlySet<string>
  /** Done at some time while the list was open: never labelled again, so undoing a tick does not bring NEW back. */
  ticked: ReadonlySet<string>
}

export const NO_LABELS: Labels = { labels: new Set(), ticked: new Set() }

/** The labels after the items changed. The same sets come back when nothing about them did. */
export function labelsAfter(items: readonly ListItem[], before: Labels): Labels {
  const done = items.filter((entry) => entry.consumedAt !== null && !before.ticked.has(entry.id))
  const ticked = done.length > 0 ? new Set([...before.ticked, ...done.map((entry) => entry.id)]) : before.ticked
  const fresh = items.filter((entry) => entry.isNew && !ticked.has(entry.id) && !before.labels.has(entry.id))
  const gone = done.filter((entry) => before.labels.has(entry.id))
  if (fresh.length === 0 && gone.length === 0) return { labels: before.labels, ticked }

  const labels = new Set([...before.labels, ...fresh.map((entry) => entry.id)])
  for (const entry of gone) labels.delete(entry.id)

  return { labels, ticked }
}

export function useNewLabels(items: readonly ListItem[]): ReadonlySet<string> {
  const [state, setState] = useState(() => ({ items, ...labelsAfter(items, NO_LABELS) }))
  // While rendering, so a tick's row loses its label in the same frame.
  if (state.items !== items) setState({ items, ...labelsAfter(items, state) })

  return state.labels
}

/**
 * Which of `ids` have their whole row inside the list: below the group head stuck at its top (or being pushed out of
 * it), and above its bottom edge.
 */
export function wholeRowsInView(body: HTMLElement, ids: ReadonlySet<string>): string[] {
  if (ids.size === 0) return []
  const view = body.getBoundingClientRect()
  let top = view.top
  for (const head of body.querySelectorAll('.q-group')) {
    const at = head.getBoundingClientRect()
    if (at.top <= view.top + 1 && at.bottom > top) top = at.bottom
  }

  return Array.from(body.querySelectorAll<HTMLElement>('[data-row-id]')).flatMap((row) => {
    const id = row.dataset.rowId!
    if (!ids.has(id)) return []
    const at = row.getBoundingClientRect()

    return at.height > 0 && at.top >= top - 0.5 && at.bottom <= view.bottom + 0.5 ? [id] : []
  })
}

/**
 * Watches the new rows nobody has seen yet and says which have been on screen for a second. Nothing counts while the
 * window is not in front or `active` is off (another screen covers the list). The rows are looked at a few times a
 * second, so one that a fast scroll only passes is never there long enough.
 */
export function useSeenNew(body: RefObject<HTMLElement | null>, unseen: ReadonlySet<string>, active: boolean, onSeen: (ids: string[]) => void): void {
  const latest = useRef({ unseen, onSeen })
  latest.current = { unseen, onSeen }
  const watching = active && unseen.size > 0

  useEffect(() => {
    if (!watching) return
    const since = new Map<string, number>()
    const timer = setInterval(() => {
      if (!body.current || document.visibilityState !== 'visible' || !document.hasFocus()) return since.clear()

      const now = Date.now()
      const visible = new Set(wholeRowsInView(body.current, latest.current.unseen))
      for (const id of since.keys()) if (!visible.has(id)) since.delete(id)
      const due: string[] = []
      for (const id of visible) {
        const from = since.get(id)
        if (from === undefined) since.set(id, now)
        else if (now - from >= SEEN_AFTER_MS) due.push(id)
      }
      if (due.length > 0) latest.current.onSeen(due)
    }, SAMPLE_MS)

    return () => clearInterval(timer)
  }, [watching, body])
}

/**
 * Whether to offer the way to the next new item: not on a list whose new rows are all in view (no button that would
 * come and go in a second), and from the first moment one is not, for as long as any is unseen. Looked at after each
 * change of the screen, once it has settled (a folded group opens first), and on every scroll.
 */
export function useNewOffer(body: RefObject<HTMLElement | null>, unseen: ReadonlySet<string>): boolean {
  const [offered, setOffered] = useState(false)
  const none = unseen.size === 0

  useEffect(() => {
    if (none) return setOffered(false)
    if (offered) return
    const look = () => {
      if (body.current && wholeRowsInView(body.current, unseen).length < unseen.size) setOffered(true)
    }
    const settled = setTimeout(look, 0)
    const scroller = body.current
    scroller?.addEventListener('scroll', look)

    return () => {
      clearTimeout(settled)
      scroller?.removeEventListener('scroll', look)
    }
  })

  return offered && !none
}


import type { Dispatch, SetStateAction } from 'react'
import { api, type ListItem, type MediaListDetail } from '../../lib/api.js'
import { copy } from '../../locale/index.js'
import { getPreferencesStore } from '../../lib/preferences/store.js'
import { useLiveRegion } from '../../components/quantum/LiveRegion/LiveRegion.js'
import { useToast } from '../../components/quantum/Toast/Toast.js'
import type { NewItemInput } from './AddItemForm.js'
import { saveAddTags } from './collapse.js'
import { putBack } from './rollback.js'

interface Deps {
  listId: string
  items: readonly ListItem[]
  setItems: Dispatch<SetStateAction<ListItem[]>>
  setError: (message: string | null) => void
  /** Closes the open popover (a row's own, when that row is deleted). */
  setPopover: (popover: null) => void
  /** Takes the server's own order and groups: placement and new groups are its call. */
  refresh: () => Promise<MediaListDetail>
  /** Opens a collapsed group, so what went into it can be seen. */
  openGroup: (name: string) => void
  /** Scrolls to an item and washes it. */
  reveal: (itemId: string) => void
  /** The category's default length, for an item added without minutes. */
  defaultMinutes: number
}

/**
 * One item at a time on the list screen (BL-070): tick it, add it, delete it and take the delete back. Split out of
 * `ListView`; the behaviour is the one it had there.
 */
export function useItemActions({ listId, items, setItems, setError, setPopover, refresh, openGroup, reveal, defaultMinutes }: Deps) {
  const { showToast } = useToast()
  const { announce } = useLiveRegion()
  const actions = copy.quantum.list.itemActions

  async function toggleItem(item: ListItem) {
    const nowDone = item.consumedAt === null
    setError(null)
    setItems((current) =>
      current.map((entry) =>
        entry.id === item.id
          ? { ...entry, consumedAt: nowDone ? new Date().toISOString() : null }
          : entry,
      ),
    )

    try {
      await api.setConsumed(listId, item.id, nowDone)
    } catch {
      // This item only: a snapshot of the whole list taken at the click would put back rows that changed since (another tick, a Reset's Undo).
      setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, consumedAt: item.consumedAt } : entry)))
      setError(copy.quantum.list.saveFailed)
    }
  }

  async function addItem(input: NewItemInput) {
    const known = input.minutes !== null
    const group = input.group === '' ? null : input.group
    const created = await api.addItem(listId, {
      title: input.title,
      timeToConsumeMinutes: input.minutes ?? defaultMinutes,
      timeToConsumeIsEstimated: !known,
      group,
      ...(input.year ? { year: input.year.year, yearUnk: input.year.yearUnk } : {}),
      ...(input.tags ? { tags: input.tags } : {}),
    })
    // The next item on this list starts with what this one used (docs/chips §4).
    if (input.tags) void saveAddTags(getPreferencesStore(), listId, input.tags)

    const fresh = await refresh()
    // A collapsed group the item went into opens, or the pulse would mark nothing.
    const placed = fresh.items.find((entry) => entry.id === created.id)
    if (placed?.group) openGroup(placed.group)
    reveal(created.id)
    announce(actions.added(input.title, placed?.group ?? group))
  }

  async function removeItem(item: ListItem) {
    const before = items
    setError(null)
    setPopover(null)
    setItems((current) => current.filter((entry) => entry.id !== item.id))

    try {
      const restore = await api.deleteItem(listId, item.id)
      showToast({
        text: actions.removed(item.title),
        actionLabel: actions.undo,
        onAction: () => void undoRemove(restore, item),
      })
    } catch {
      // This row only (BL-109): a snapshot of the whole list taken at the click would put back rows that changed since.
      setItems((current) => putBack(current, before, [item]))
      setError(actions.removeFailed(item.title))
    }
  }

  async function undoRemove(restore: Parameters<typeof api.restoreItem>[1], item: ListItem) {
    try {
      await api.restoreItem(listId, restore)
      const fresh = await refresh()
      const placed = fresh.items.find((entry) => entry.id === item.id)
      if (placed?.group) openGroup(placed.group)
      reveal(item.id)
      announce(actions.restored(item.title))
    } catch {
      setError(actions.undoFailed)
    }
  }

  return { toggleItem, addItem, removeItem }
}

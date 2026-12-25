import { useRef, type Dispatch, type SetStateAction } from 'react'
import { ApiError, api, type ListGroup, type ListItem, type MediaListDetail } from '../../lib/api.js'
import { copy } from '../../locale/index.js'
import { getPreferencesStore } from '../../lib/preferences/store.js'
import { useLiveRegion } from '../../components/quantum/LiveRegion/LiveRegion.js'
import { useToast } from '../../components/quantum/Toast/Toast.js'
import { saveCollapsed } from './collapse.js'
import { putBack } from './rollback.js'

interface Deps {
  listId: string
  items: readonly ListItem[]
  groups: readonly ListGroup[]
  setItems: Dispatch<SetStateAction<ListItem[]>>
  setGroups: Dispatch<SetStateAction<ListGroup[]>>
  setError: (message: string | null) => void
  /** Closes the "delete this group and its items?" confirmation. */
  setGroupDelete: (confirmation: null) => void
  /** Takes the server's own order and groups: placement and new groups are its call. */
  refresh: () => Promise<MediaListDetail>
  /** Scrolls to a row or a group head and washes it. */
  reveal: (id: string) => void
  /** Washes a row or a group head, without scrolling. */
  pulse: (id: string) => void
  /** Whether text is typed in the filter: the group box's toast says "shown" items then. */
  filtering: boolean
  /** The groups the reader folded (remembered by name). */
  collapsed: ReadonlySet<string>
  setCollapsed: Dispatch<SetStateAction<ReadonlySet<string>>>
  /** The folds that typing text made: not remembered, carried across a rename all the same. */
  setTextFolds: Dispatch<SetStateAction<ReadonlyMap<string, boolean>>>
}

/**
 * Groups on the list screen (BL-070): the box on a group head, a new group, a rename, and deleting a group with or without its items, each
 * with its Undo. Split out of `ListView`; the behaviour is the one it had there.
 */
export function useGroupActions({
  listId,
  items,
  groups,
  setItems,
  setGroups,
  setError,
  setGroupDelete,
  refresh,
  reveal,
  pulse,
  filtering,
  collapsed,
  setCollapsed,
  setTextFolds,
}: Deps) {
  const { showToast } = useToast()
  const { announce } = useLiveRegion()
  const actions = copy.quantum.list.itemActions
  // A toast's Undo is the handler of the render that made the toast. It must see the folds as they are when it is pressed (BL-259).
  const latestCollapsed = useRef(collapsed)
  latestCollapsed.current = collapsed

  /**
   * The box on a group head (H-026): every shown item of the group done or not done, in one call. The rows change at once; a failed save
   * puts back only the items it changed (a snapshot taken at the click would put back rows that changed since), then reads the list again.
   * The toast counts what the server says changed, and its Undo hands that back.
   */
  async function setShownDone(shown: readonly ListItem[], done: boolean) {
    const changing = new Map(shown.filter((entry) => (entry.consumedAt === null) === done).map((entry) => [entry.id, entry.consumedAt]))
    if (changing.size === 0) return

    setError(null)
    const at = new Date().toISOString()
    setItems((current) => current.map((entry) => (changing.has(entry.id) ? { ...entry, consumedAt: done ? at : null } : entry)))

    try {
      const { restore } = await api.setConsumedMany(listId, shown.map((entry) => entry.id), done)
      if (restore.items.length === 0) return

      const count = restore.items.length
      showToast({
        text: done ? actions.groupMarkedDone(count, filtering) : actions.groupMarkedNotDone(count, filtering),
        actionLabel: actions.undo,
        onAction: () => void undoShownDone(restore),
      })
    } catch {
      setItems((current) => current.map((entry) => (changing.has(entry.id) ? { ...entry, consumedAt: changing.get(entry.id) ?? null } : entry)))
      setError(copy.quantum.list.saveFailed)
      // The call is not all-or-nothing (the desktop has no transactions): some items may have been changed before it failed, so the screen
      // reads the server's own state. If that cannot be read either, the rows put back above stay.
      await refresh().catch(() => undefined)
    }
  }

  /** Each item back as the bulk mark found it, its done date included: put on the rows from what the call handed back, not read again. */
  async function undoShownDone(restore: Parameters<typeof api.restoreConsumed>[1]) {
    try {
      await api.restoreConsumed(listId, restore)
      const before = new Map(restore.items.map((entry) => [entry.id, entry.consumedAt]))
      setItems((current) => current.map((entry) => (before.has(entry.id) ? { ...entry, consumedAt: before.get(entry.id) ?? null } : entry)))
      showToast({ text: actions.groupMarkUndone(restore.items.length) })
    } catch {
      setError(actions.undoFailed)
    }
  }

  /** An empty group from the add band: at the end of the list, and named in the live region. */
  async function createGroup(name: string) {
    const created = await api.createGroup(listId, name)
    await refresh()
    reveal(created.id)
    announce(actions.groupCreated(created.name))
  }

  /** An empty group only (the server refuses otherwise): gone at once, Undo puts it back where it was. */
  async function removeGroup(group: ListGroup) {
    const before = groups
    setError(null)
    setGroups((current) => current.filter((entry) => entry.id !== group.id))

    try {
      const restore = await api.deleteGroup(listId, group.id)
      showToast({
        text: actions.groupRemoved(group.name),
        actionLabel: actions.undo,
        onAction: () => void undoRemoveGroup(restore, group),
      })
    } catch {
      setGroups((current) => putBack(current, before, [group]))
      setError(actions.groupRemoveFailed(group.name))
    }
  }

  /** Carries a folded group's fold across its rename (the folds are remembered by name). */
  function renameFold(from: string, to: string) {
    setTextFolds((current) => {
      if (!current.has(from)) return current
      const next = new Map(current)
      next.set(to, next.get(from)!)
      next.delete(from)

      return next
    })
    const folded = latestCollapsed.current
    if (!folded.has(from)) return
    const next = new Set(folded)
    next.delete(from)
    next.add(to)
    setCollapsed(next)
    void saveCollapsed(getPreferencesStore(), listId, next)
  }

  /** The group's new name, from its editor: the items relabel with it; Undo names it back. Rejects when refused. */
  async function renameGroup(group: ListGroup, name: string) {
    setError(null)

    try {
      const renamed = await api.renameGroup(listId, group.id, name)
      renameFold(group.name, renamed.name)
      await refresh()
      pulse(group.id)
      showToast({
        text: actions.groupRenamed(group.name, renamed.name),
        actionLabel: actions.undo,
        onAction: () => void undoRenameGroup(group, renamed.name),
      })
    } catch (cause) {
      // A name another group has is said under the group's own header by its editor (H-006), not by the strip.
      if (!(cause instanceof ApiError && cause.code === 'group.nameTaken')) {
        setError(cause instanceof Error ? cause.message : actions.groupRenameFailed(group.name))
      }
      throw cause
    }
  }

  async function undoRenameGroup(group: ListGroup, current: string) {
    try {
      await api.renameGroup(listId, group.id, group.name)
      renameFold(current, group.name)
      await refresh()
      pulse(group.id)
      announce(actions.groupRenamed(current, group.name))
    } catch {
      setError(actions.undoFailed)
    }
  }

  /** A group with items, after its confirmation: the group and its items go at once; Undo brings all back. */
  async function removeGroupWithItems(group: ListGroup) {
    const before = { items, groups }
    const gone = items.filter((entry) => entry.group === group.name)
    const inside = gone.length
    setGroupDelete(null)
    setError(null)
    setItems((current) => current.filter((entry) => entry.group !== group.name))
    setGroups((current) => current.filter((entry) => entry.id !== group.id))

    try {
      const restore = await api.deleteGroup(listId, group.id, { withItems: true })
      showToast({
        text: actions.groupRemovedWithItems(group.name, inside),
        actionLabel: actions.undo,
        onAction: () => void undoRemoveGroup(restore, group),
      })
    } catch {
      setItems((current) => putBack(current, before.items, gone))
      setGroups((current) => putBack(current, before.groups, [group]))
      setError(actions.groupRemoveFailed(group.name))
    }
  }

  async function undoRemoveGroup(restore: Parameters<typeof api.restoreGroup>[1], group: ListGroup) {
    try {
      await api.restoreGroup(listId, restore)
      await refresh()
      reveal(group.id)
      announce(actions.groupRestored(group.name))
    } catch {
      setError(actions.undoFailed)
    }
  }

  return { setShownDone, createGroup, removeGroup, renameGroup, removeGroupWithItems }
}

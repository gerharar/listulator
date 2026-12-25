import { useState, type Dispatch, type SetStateAction } from 'react'
import { api, type ListItem } from '../../lib/api.js'
import { copy } from '../../locale/index.js'
import { useLiveRegion } from '../../components/quantum/LiveRegion/LiveRegion.js'
import { useToast } from '../../components/quantum/Toast/Toast.js'
import type { PendingUpdates } from '../../lib/pendingUpdates.js'
import { applyUpdate, checkList } from '../../lib/updateCheck.js'

interface Deps {
  listId: string
  /** The shared store of what each list's check has found. */
  pending: PendingUpdates
  setError: (message: string | null) => void
  setItems: Dispatch<SetStateAction<ListItem[]>>
  /** Reads the list again from the server, after Update List has added what was found. */
  refresh: () => Promise<unknown>
}

/**
 * A list's own update check (BL-070): asking the source what is new, Update List, and Mark all seen. Split out of
 * `ListView`; the behaviour is the one it had there.
 */
export function useUpdatesCheck({ listId, pending, setError, setItems, refresh }: Deps) {
  const text = copy.quantum.list.updates
  const { showToast } = useToast()
  const { announce } = useLiveRegion()
  const [checking, setChecking] = useState(false)
  const [applying, setApplying] = useState(false)

  /**
   * Asks the source what it has that the list does not and records it; writes
   * nothing to the list. What it finds appears as a band with Update List and
   * Dismiss, so nothing is added until the reader says so.
   *
   * `quiet`: the check that follows a Reset says nothing when it finds nothing. It used to take seconds, so the
   * Reset message stayed readable; now it takes a moment and its "No updates found" would replace the message
   * about what was just done, with its Undo, at once (Checkpoint C). A found band and a failure still show.
   */
  async function checkForUpdates({ quiet = false }: { quiet?: boolean } = {}) {
    setChecking(true)
    setError(null)

    try {
      const count = await checkList(listId, { api, pending })
      if (count === 0 && !quiet) showToast({ text: text.nothingNew })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : text.checkFailed)
    } finally {
      setChecking(false)
    }
  }

  /** Update List: what is new arrives flagged NEW, under the usual Mark all seen band. */
  async function applyFound() {
    setApplying(true)
    setError(null)

    try {
      const added = await applyUpdate(listId, { api, pending })
      await refresh()
      showToast({ text: added === 0 ? text.nothingNew : text.appliedToast(added) })
    } catch {
      setError(text.addFailed)
    } finally {
      setApplying(false)
    }
  }

  async function markAllSeen() {
    setError(null)

    try {
      await api.markSeen(listId)
      setItems((current) => current.map((entry) => ({ ...entry, isNew: false })))
      announce(text.markedSeen)
    } catch {
      setError(text.markSeenFailed)
    }
  }

  return { checking, applying, checkForUpdates, applyFound, markAllSeen }
}

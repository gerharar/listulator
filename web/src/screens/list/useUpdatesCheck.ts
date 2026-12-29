import { useState, type Dispatch, type SetStateAction } from 'react'
import { api, type ListItem } from '../../lib/api.js'
import { copy } from '../../locale/index.js'
import { useLiveRegion } from '../../components/quantum/LiveRegion/LiveRegion.js'
import { useToast } from '../../components/quantum/Toast/Toast.js'
import { checkList } from '../../lib/updateCheck.js'
import type { UpdateState } from '../../lib/updateState.js'

interface Deps {
  listId: string
  /** What checks share across screens: one run per list. */
  updates: UpdateState
  setError: (message: string | null) => void
  setItems: Dispatch<SetStateAction<ListItem[]>>
  /** Reads the list again from the server, after a check has added items. */
  refresh: () => Promise<unknown>
}

/**
 * A list's own update check (BL-070): asking the source what is new and adding it (H-062), and Mark all seen.
 */
export function useUpdatesCheck({ listId, updates, setError, setItems, refresh }: Deps) {
  const text = copy.quantum.list.updates
  const { showToast } = useToast()
  const { announce } = useLiveRegion()
  const [checking, setChecking] = useState(false)

  /**
   * Asks the source what it has that the list does not and adds it, flagged NEW.
   *
   * `quiet`: the check that follows a Reset says nothing at all, so that the message about what was just done, with its
   * Undo, stays. A failure still shows.
   */
  async function checkForUpdates({ quiet = false }: { quiet?: boolean } = {}) {
    setChecking(true)
    setError(null)

    try {
      const added = await checkList(listId, { api, updates })
      if (added > 0) await refresh()
      if (!quiet) showToast({ text: added === 0 ? text.nothingNew : text.appliedToast(added) })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : text.checkFailed)
    } finally {
      setChecking(false)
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

  return { checking, checkForUpdates, markAllSeen }
}

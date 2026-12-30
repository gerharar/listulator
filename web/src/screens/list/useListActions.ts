import { useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { api, type ListGroup, type ListItem, type MediaListDetail } from '../../lib/api.js'
import { copy } from '../../locale/index.js'
import { downloadText } from '../../lib/downloadText.js'
import { exportFileName, exportList } from '../../lib/exportList.js'
import { notifyListsChanged } from '../../lib/listsChanged.js'
import { useLiveRegion } from '../../components/quantum/LiveRegion/LiveRegion.js'
import { useNavigationHold, type NavigationRun } from '../../components/quantum/layerStack/LayerStackContext.js'
import { useToast } from '../../components/quantum/Toast/Toast.js'
import { invertListPatch, type ListFields, type ListPatch } from './listActions.js'
import type { MoreMode, PreviewState } from './ListMorePopover.js'

/** The list's "more" menu: where it hangs and which body it shows. */
type MoreState = { anchor: HTMLElement; mode: MoreMode } | null

interface Deps {
  listId: string
  /** The list as it was loaded: the export and the busy hold start from it. */
  loaded: MediaListDetail
  /** The list's own name, description and status, as edited on this screen. */
  meta: ListFields
  setMeta: Dispatch<SetStateAction<ListFields>>
  items: ListItem[]
  groups: ListGroup[]
  setError: (message: string | null) => void
  /** Closes the Edit list window. */
  setEditingList: (anchor: null) => void
  more: MoreState
  setMore: Dispatch<SetStateAction<MoreState>>
  /** The first-run sample list's band: Keep It takes it away. */
  setIsSample: (isSample: boolean) => void
  /** Takes the server's own order and groups: placement and new groups are its call. */
  refresh: () => Promise<MediaListDetail>
  /** The check against the list's source; `quiet` says nothing when it finds nothing. */
  checkForUpdates: (options?: { quiet?: boolean }) => Promise<void>
  /** Leaves the screen (a deleted list has nothing to show). */
  onLeave?: (() => void) | undefined
}

/**
 * The list's own actions (BL-070): its name, description and status, the sort and the reset with their Undo, the export, and delete. Whole-list
 * rewrites go through one busy run that holds the list. Split out of `ListView`; the behaviour is the one it had there.
 */
export function useListActions({
  listId,
  loaded,
  meta,
  setMeta,
  items,
  groups,
  setError,
  setEditingList,
  more,
  setMore,
  setIsSample,
  refresh,
  checkForUpdates,
  onLeave,
}: Deps) {
  const actions = copy.quantum.list.itemActions
  const editText = copy.quantum.list.editPopover
  const moreText = copy.quantum.list.moreMenu
  const orderText = copy.quantum.list.orderMenu
  const sampleText = copy.quantum.list.sample
  const { showToast, hideToast } = useToast()
  const { announce } = useLiveRegion()
  const [preview, setPreview] = useState<PreviewState>({ state: 'loading' })
  const previewRequest = useRef(0)
  const keeping = useRef(false)
  // A whole-list rewrite (Reset, Restore source order, and their Undo) takes seconds at 50,000 items, and an edit made meanwhile lands on rows
  // about to go (BL-103, BL-106): one busy state holds the list and says what is happening in a toast that stays until the run ends (H-012).
  const [busy, setBusy] = useState(false)
  // Which run it is, for what the disabled controls say (H-015).
  const [busyKind, setBusyKind] = useState<NavigationRun['kind']>('reset')
  const busyNow = useRef(false)
  const holdNavigation = useNavigationHold()

  /** Saves the list's own fields; the header changes at once and is put back if the server refuses. */
  async function saveListEdit(patch: ListPatch, via: 'save' | 'clickaway') {
    const before = meta
    setEditingList(null)
    setError(null)
    setMeta((current) => ({ ...current, ...patch }))

    try {
      await api.updateList(listId, patch)
    } catch {
      setMeta(before)
      setError(editText.saveFailed)
      return
    }

    // One change is named; several are just "updated" — never only the first of them.
    const changed = [patch.title, patch.description, patch.status].filter((value) => value !== undefined).length
    const message =
      changed > 1
        ? editText.listSaved
        : patch.title !== undefined
          ? editText.renamed(patch.title)
          : patch.description !== undefined
            ? editText.descriptionUpdated
            : patch.status
              ? editText.statusMarked(patch.status)
              : editText.statusCleared
    // The click-away is the safety net, so it is the one that offers Undo.
    if (via === 'clickaway') {
      showToast({
        text: message,
        actionLabel: actions.undo,
        onAction: () => void undoListEdit(before, patch),
      })
    } else {
      showToast({ text: message })
    }
  }

  /** Takes the fresh list's own name, description and status: a Reset changes them. */
  function adoptMeta(fresh: MediaListDetail) {
    setMeta({ title: fresh.title, description: fresh.description, status: fresh.status })
  }

  /**
   * Runs a whole-list rewrite with the list held and `text` in a toast that stays until it ends (H-012): the result (the caller's own toast) replaces
   * it, and a failure takes it away. One at a time: a second run is refused while one goes on. Returns false when it was refused.
   */
  async function runBusy(kind: NavigationRun['kind'], text: string, work: () => Promise<void>): Promise<boolean> {
    if (busyNow.current) return false
    busyNow.current = true
    setBusy(true)
    setBusyKind(kind)
    // The layers are frozen for the run: a screen that is left mid-run is drawn again without the run's state, and the toast's Undo is then the
    // gone screen's, so the list on screen would not be the one in the database (owner, A11, 2026-10-18).
    const hold = holdNavigation({ kind, listName: loaded.title })
    showToast({ text, sticky: true })

    try {
      await work()
    } finally {
      hold.release()
      busyNow.current = false
      setBusy(false)
      hideToast()
    }

    return true
  }

  /** Sort chronologically: one in-place re-sort, undone by putting the old positions back. */
  async function sortNow(message: string) {
    setMore(null)
    setError(null)

    try {
      const { restore } = await api.sortList(listId)
      await refresh()
      showToast({ text: message, actionLabel: actions.undo, onAction: () => void undoSort(restore) })
    } catch {
      setError(orderText.sortFailed)
    }
  }

  /** Reset the order: the source's own order back, in place; the same Undo as the sort. */
  async function resetOrder() {
    setMore(null)
    setError(null)

    await runBusy('order', orderText.restoringOrder, async () => {
      try {
        const { restore } = await api.resetOrder(listId)
        await refresh()
        showToast({ text: orderText.orderRestored, actionLabel: actions.undo, onAction: () => void undoSort(restore) })
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : orderText.resetFailed)
      }
    })
  }

  async function undoSort(restore: Parameters<typeof api.restoreOrder>[1]) {
    await runBusy('undo', orderText.undoingOrder, async () => {
      try {
        await api.restoreOrder(listId, restore)
        await refresh()
        showToast({ text: orderText.orderUndone })
      } catch {
        setError(orderText.undoFailed)
      }
    })
  }

  /** Opens the Reset question and works out its cost while it is on screen. */
  function openReset() {
    if (!more) return
    setMore({ ...more, mode: 'reset' })
    setPreview({ state: 'loading' })
    previewRequest.current += 1
    const mine = previewRequest.current

    api
      .resetPreview(listId)
      .then((data) => {
        if (previewRequest.current === mine) setPreview({ state: 'ready', data })
      })
      .catch((cause: unknown) => {
        if (previewRequest.current === mine) {
          setPreview({ state: 'failed', message: cause instanceof Error ? cause.message : orderText.resetFailed })
        }
      })
  }

  async function resetEverything() {
    if (!more || busyNow.current) return
    setMore(null)
    setError(null)

    await runBusy('reset', orderText.resetting, async () => {
      try {
        const result = await api.resetList(listId)
        adoptMeta(await refresh())
        showToast({
          text: orderText.resetDone,
          actionLabel: actions.undo,
          onAction: () => void undoReset(result.restore),
        })
        // An API list is checked against its source straight away; the community
        // library's and a file's were just read live.
        if (result.followUpCheck) void checkForUpdates({ quiet: true })
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : orderText.resetFailed)
      }
    })
  }

  async function undoReset(restore: Parameters<typeof api.restoreItems>[1]) {
    await runBusy('undo', orderText.undoingReset, async () => {
      try {
        await api.restoreItems(listId, restore)
        adoptMeta(await refresh())
        showToast({ text: orderText.undone })
      } catch {
        setError(orderText.undoFailed)
      }
    })
  }

  /** The list as the file format sees it: its current name, status and items. */
  function asExport(): MediaListDetail {
    return { ...loaded, ...meta, items, groups }
  }

  function downloadExport() {
    const fileName = exportFileName(meta.title)

    try {
      downloadText(fileName, exportList(asExport()))
      setMore(null)
      showToast({ text: moreText.saved(fileName, items.length) })
    } catch {
      setError(moreText.exportFailed)
    }
  }

  async function copyExport() {
    try {
      await navigator.clipboard.writeText(exportList(asExport()))
      setMore(null)
      showToast({ text: moreText.copied })
    } catch {
      showToast({ text: moreText.copyFailed })
    }
  }

  /** Two steps in the popover, then it acts at once: the payload it hands back is what Undo restores. */
  async function deleteThisList() {
    const title = meta.title
    setMore(null)
    setError(null)

    try {
      const restore = await api.deleteList(listId)
      onLeave?.()
      // The toast outlives this screen: Undo works from Home.
      showToast({
        text: moreText.deleted(title),
        actionLabel: actions.undo,
        onAction: () => void undoDelete(restore, title),
      })
    } catch {
      setError(moreText.deleteFailed)
    }
  }

  /** Keep It: the list stays as the reader's own; only the mark and the band go, and nothing is navigated. */
  async function keepSample() {
    // A double click is one Keep It.
    if (keeping.current) return
    keeping.current = true
    try {
      await api.updateList(listId, { isSample: false })
      setIsSample(false)
      showToast({ text: sampleText.kept(meta.title) })
    } catch {
      showToast({ text: sampleText.keepFailed })
    } finally {
      keeping.current = false
    }
  }

  async function undoDelete(restore: Parameters<typeof api.restoreList>[0], title: string) {
    try {
      await api.restoreList(restore)
      notifyListsChanged()
      announce(moreText.restored(title))
    } catch {
      showToast({ text: moreText.restoreFailed })
    }
  }

  async function undoListEdit(before: ListFields, patch: ListPatch) {
    const back = invertListPatch(before, patch)

    try {
      await api.updateList(listId, back)
      setMeta((current) => ({ ...current, ...back }))
      announce(editText.reverted(before.title))
    } catch {
      setError(editText.undoFailed)
    }
  }

  return {
    busy,
    busyKind,
    preview,
    saveListEdit,
    sortNow,
    resetOrder,
    openReset,
    resetEverything,
    downloadExport,
    copyExport,
    deleteThisList,
    keepSample,
  }
}

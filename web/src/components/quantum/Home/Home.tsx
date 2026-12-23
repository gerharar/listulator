import './Home.css'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { RefreshCw } from 'lucide-react'
import { api, type MediaList, type MediaType } from '../../../lib/api.js'
import { formatDuration } from '../../../formatDuration.js'
import { buildBuckets, findOrphanedLists, listMark } from '../../../lib/buckets.js'
import { categoryLabel, copy } from '../../../locale/index.js'
import { Button, IconButton } from '../Button/Button.js'
import { ThemedIcon } from '../PixelIcon/PixelIcon.js'
import { HeaderPlate } from '../HeaderPlate/HeaderPlate.js'
import { HomeRow } from '../HomeRow/HomeRow.js'
import { useTimeLeftSetting } from './TimeLeftSetting.js'
import { Banner } from '../Banner/Banner.js'
import { ErrorBlock } from '../ErrorBlock/ErrorBlock.js'
import { ExternalLink } from '../ExternalLink/ExternalLink.js'
import { getBackupsInfo, type BackupsInfo } from '../../../lib/backupsInfo.js'
import { restoreBackupGuideUrl } from '../../../lib/guides.js'
import { useToast } from '../Toast/Toast.js'
import { useLayerStack } from '../layerStack/LayerStackContext.js'
import { loadLastOpened } from '../../../lib/lastOpened.js'
import { subscribeListsChanged } from '../../../lib/listsChanged.js'
import { usePolling } from '../../../lib/usePolling.js'
import { previewPath } from '../../../lib/preview.js'
import { getPreferencesStore } from '../../../lib/preferences/store.js'
import { forgetDeletedListsOnce } from '../../../lib/preferences/forgetLists.js'
import { FinalizerSheet } from '../HelperSheet/FinalizerSheet.js'
import { JustOneFixSheet } from '../HelperSheet/JustOneFixSheet.js'
import { SurpriseSheet } from '../HelperSheet/SurpriseSheet.js'
import { TiredBossSheet } from '../HelperSheet/TiredBossSheet.js'
import { getPendingUpdates, useChecking, usePendingMap, type PendingUpdates } from '../../../lib/pendingUpdates.js'
import { applyUpdate, checkLists, runStartCheck } from '../../../lib/updateCheck.js'
import type { LibraryEntry } from '../../../../../server/src/ingestion/customLists.js'
import type { LayerDescriptor } from '../layerStack/layerStack.js'

type Phase = 'loading' | 'ready' | 'error'

function categoryPickerLayer(): LayerDescriptor<string> {
  return {
    id: 'category-picker',
    kind: 'category-picker',
    tabLabel: () => copy.quantum.categoryPicker.title,
    content: '/',
  }
}

function listLayer(list: MediaList): LayerDescriptor<string> {
  return { id: `list-${list.id}`, kind: 'list', tabLabel: list.title, content: `/lists/${list.id}` }
}

/** How far the helper sheet hangs below the help row, before it starts. */
const SHEET_DROP = 18
/** How often the lists are read again while some list's lengths are still being looked up (15.7). */
const HOME_RUNTIME_POLL_MS = 3000

/** At most this many update bands at once; handling one lets the next take its place. */
const MAX_UPDATE_BANDS = 3

export interface HomeProps {
  /** For a test; the app's own store otherwise. */
  pendingUpdates?: PendingUpdates
  /**
   * Run the check at start (58.6): once, after the first load that has lists, silently, in the background. Off by default, so a test of Home is not
   * a start; the app's own shell turns it on.
   */
  startupCheck?: boolean
  /** Lifts the loaded registry up to `AppShellBody` — the hosted legacy screens (List detail, New list) need it too, and only Home fetches it (task 10.10). */
  onMediaTypesLoaded: (mediaTypes: MediaType[]) => void
}

/** The pointer to the backups folder under the failed-start message, with the guide's title as the link (task 52.3). */
function BackupsNote({ folder }: { folder: string }) {
  const { before, link, after } = copy.quantum.home.backupsNote(folder)

  return (
    <>
      {before}
      <ExternalLink href={restoreBackupGuideUrl()}>{link}</ExternalLink>
      {after}
    </>
  )
}

/**
 * My Lists (design-system, task 10.10) — replaces the old hosted `Overview`.
 * A real Quantum screen, not routed: it talks to `useLayerStack()` directly
 * instead of going through `LegacyRouteHost`'s path-based navigation.
 */
export function Home({ onMediaTypesLoaded, pendingUpdates, startupCheck = false }: HomeProps) {
  const layerStack = useLayerStack()
  const { showToast } = useToast()
  const isTop = layerStack.stack.length === 1
  // Settings → Screen → Show time left in My Lists (H-024): the time column, and the total in the summary line.
  const { on: showTimeLeft } = useTimeLeftSetting()

  const [phase, setPhase] = useState<Phase>('loading')
  const [lists, setLists] = useState<MediaList[]>([])
  const [mediaTypes, setMediaTypes] = useState<MediaType[]>([])
  const [error, setError] = useState<string | null>(null)
  // The desktop app's copies of the database, asked for only when the lists would not load (task 52.3).
  const [backups, setBackups] = useState<BackupsInfo | null>(null)
  const [retryToken, setRetryToken] = useState(0)
  // The open helper sheet, if any; it starts on the list opened last.
  const [helper, setHelper] = useState<
    { kind: 'tired'; initialTarget: string | undefined } | { kind: 'finalizer' | 'justOneFix' | 'surprise' } | null
  >(null)
  // The room the sheet has: from just under the help row to the bottom of the card that clips it.
  const homeRef = useRef<HTMLDivElement>(null)
  const anchorRef = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState<number | undefined>(undefined)

  useLayoutEffect(() => {
    if (!helper) return undefined

    function measure() {
      const home = homeRef.current
      const anchor = anchorRef.current
      if (!home || !anchor) return
      // A banner appearing above moves the anchor, so this runs after every render as well as on resize.
      const next = Math.max(120, Math.floor(home.getBoundingClientRect().bottom - anchor.getBoundingClientRect().top - SHEET_DROP))
      setRoom((current) => (current === next ? current : next))
    }

    measure()
    window.addEventListener('resize', measure)

    return () => window.removeEventListener('resize', measure)
  })

  // What checks have found and nobody has applied or dismissed yet
  // (persisted; owner rulings, 10.22c). Only the reader's ⟳ and the one check at start (58.6) look.
  const [pending] = useState(() => pendingUpdates ?? getPendingUpdates())
  const pendingMap = usePendingMap(pending)
  const checkingUpdates = useChecking(pending)
  const [applying, setApplying] = useState<ReadonlySet<string>>(new Set())

  // Refetches every time Home becomes the top layer again (not just on first
  // mount) — Home is never unmounted while covered, so a mount-only effect
  // would show stale counts after creating a list and returning
  // (docs/DECISIONS.md, "Hosted old screens don't refetch when a layer is
  // popped back to" — the gap 10.10 exists to close for Home itself).
  //
  // Stale-while-revalidating, not a loading flash: only the *first* fetch
  // (nothing loaded yet, or the previous one errored) shows the loading
  // state. Every later one — the whole point of refetching on return —
  // fetches quietly behind the already-rendered rows, swapping them only
  // once the new data actually arrives. Without this, `.q-home-body` swaps
  // to a different child on every return and React remounts it, so the
  // banner and help row would flash away and back on every single pop —
  // not "stale scroll position" like the hosted legacy screens' known gap,
  // a strictly worse regression of it.
  const hasLoadedRef = useRef(false)

  useEffect(() => {
    if (!isTop) return
    let cancelled = false
    if (!hasLoadedRef.current) setPhase('loading')

    Promise.all([api.mediaTypes(), api.lists()])
      .then(([fetchedTypes, fetchedLists]) => {
        if (cancelled) return
        hasLoadedRef.current = true
        onMediaTypesLoaded(fetchedTypes)
        // A list that is gone takes its pending update with it.
        void pending.prune(fetchedLists.map((entry) => entry.id))
        // What the app remembered per list (shut groups, last row, rail) goes too, once per start (BL-150).
        void forgetDeletedListsOnce(getPreferencesStore(), fetchedLists.map((entry) => entry.id))

        if (fetchedLists.length === 0) {
          // First run: the Category picker *is* the base layer (matches the
          // design prototype's own boot stack, `[{kind:'cats', first:true}]`).
          // No way back, because there is nothing yet to go back to. Also
          // reachable by deleting the last remaining list and returning —
          // accepted, not special-cased (docs/DECISIONS.md).
          layerStack.replaceTop(categoryPickerLayer())
          return
        }

        setMediaTypes(fetchedTypes)
        setLists(fetchedLists)
        setPhase('ready')
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        // A revalidation failure (already showing good data) keeps that
        // data on screen rather than replacing it with an error — the same
        // "degrade quietly" call already made for the update check below.
        // Only a first-ever failure gets the real ErrorBlock.
        if (hasLoadedRef.current) return
        // Asked before the error is drawn, so the pointer to the backups folder is there from the first frame (it never rejects).
        void getBackupsInfo().then((info) => {
          if (cancelled) return
          setBackups(info)
          setError(cause instanceof Error ? cause.message : copy.quantum.home.loadFailed)
          setPhase('error')
        })
      })

    return () => {
      cancelled = true
    }
  }, [isTop, retryToken])

  // Something elsewhere added or removed a list while Home was covered (the
  // Undo of a delete, say): the ordinary top-layer refetch will not fire.
  useEffect(() => subscribeListsChanged(() => setRetryToken((token) => token + 1)), [])

  // While some list is still having its lengths looked up (15.7), read the lists again every few seconds: the
  // same quiet revalidation, so the time left and the counts follow. Only from the top layer, and it stops by
  // itself when nothing is pending.
  const anyRuntimesPending = lists.some((entry) => (entry.stats.runtimesPending ?? 0) > 0)
  usePolling(isTop && anyRuntimesPending, () => setRetryToken((token) => token + 1), HOME_RUNTIME_POLL_MS)

  /** Opens a helper sheet (I'm Tired, Boss on the list opened last), or closes it if it is the one already open. One at a time. */
  async function toggleHelper(kind: 'tired' | 'finalizer' | 'justOneFix' | 'surprise') {
    if (helper?.kind === kind) {
      setHelper(null)
      return
    }
    setHelper(kind === 'tired' ? { kind, initialTarget: await loadLastOpened(getPreferencesStore()) } : { kind })
  }

  /** Surprise Me's This One: the same preview a search result opens, from where you are; nothing is created until Add list. */
  const previewLibraryEntry = (entry: LibraryEntry) => {
    setHelper(null)
    layerStack.push({
      id: `preview-${entry.externalRef}`,
      kind: 'preview',
      tabLabel: () => copy.quantum.search.previewTab(entry.title),
      content: previewPath({ mediaType: entry.category, externalRef: entry.externalRef, title: entry.title, options: {} }),
    })
  }

  const openHelperList = (listId: string) => {
    const target = lists.find((entry) => entry.id === listId)
    setHelper(null)
    if (target) layerStack.push(listLayer(target))
  }

  // Lists of different sources are checked together (BL-054), never two of one: a community-library
  // list by the library, any other by its category's source.
  const sourceOf = (entry: MediaList): string =>
    entry.source === 'canonical' ? 'library' : (mediaTypes.find((type) => type.key === entry.mediaType)?.sourceName ?? entry.mediaType)

  // The check at start: once per Home, the first time lists are shown. A later return to Home (a covered layer popped) refetches but does not check.
  const startCheckDone = useRef(false)
  useEffect(() => {
    if (!startupCheck || startCheckDone.current || phase !== 'ready' || lists.length === 0) return
    startCheckDone.current = true
    void runStartCheck(lists, { api, pending, sourceOf })
    // `lists` and `mediaTypes` are the state of the load that made the phase ready; the guard keeps this to one run.
  }, [startupCheck, phase, lists])

  /** Home's explicit check: every list with a source that is not Complete (BL-130), a band appearing as each is answered. */
  async function checkUpdatesNow() {
    try {
      const summary = await checkLists(lists, { api, pending, sourceOf })
      if (!summary) return

      if (summary.failed.length > 0) {
        showToast({ text: copy.quantum.home.checkPartial(summary.failed.map((entry) => entry.title)) })
      } else if (summary.found === 0) {
        showToast({ text: copy.quantum.home.noNewUpstream })
      }
    } catch (cause) {
      showToast({
        text: cause instanceof Error ? cause.message : copy.quantum.home.checkUpdatesFailed,
      })
    }
  }

  /** Update List from its band: adds what is new as arrivals, right here, without opening the list. */
  async function applyFromBand(target: MediaList) {
    setApplying((current) => new Set(current).add(target.id))

    try {
      const added = await applyUpdate(target.id, { api, pending })
      showToast({
        text:
          added === 0
            ? copy.quantum.home.noNewUpstream
            : copy.quantum.home.updateApplied(added, target.title),
      })
      // The row's N NEW badge comes from a fresh read.
      setRetryToken((token) => token + 1)
    } catch (cause) {
      showToast({ text: cause instanceof Error ? cause.message : copy.quantum.home.updateFailed })
    } finally {
      setApplying((current) => {
        const next = new Set(current)
        next.delete(target.id)
        return next
      })
    }
  }

  if (phase === 'loading') {
    return (
      <div className="q-home">
        <HomeHeader onCheckUpdates={undefined} checking={false} />
        <div className="q-home-body">
          <p>{copy.app.loading}</p>
        </div>
      </div>
    )
  }

  if (phase === 'error') {
    return (
      <div className="q-home">
        <HomeHeader onCheckUpdates={undefined} checking={false} />
        <div className="q-home-body">
          <ErrorBlock
            headline={copy.quantum.home.loadFailed}
            explanation={error ?? copy.quantum.home.loadFailed}
            note={backups ? <BackupsNote folder={backups.folder} /> : undefined}
            action={{ label: copy.quantum.home.retry, onClick: () => setRetryToken((n) => n + 1) }}
          />
        </div>
      </div>
    )
  }

  const { used } = buildBuckets(lists, mediaTypes)
  const orphaned = findOrphanedLists(lists, mediaTypes)
  const totals = lists.reduce(
    (sum, entry) => ({
      done: sum.done + entry.stats.consumedItems,
      total: sum.total + entry.stats.totalItems,
      left: sum.left + entry.stats.timeRemainingMinutes,
    }),
    { done: 0, total: 0, left: 0 },
  )

  function openList(list: MediaList) {
    layerStack.push(listLayer(list))
  }

  // The lists in the order they are shown, so "the first three" is what the reader sees first.
  const shownOrder = [...used.flatMap((bucket) => bucket.lists), ...orphaned]
  const bandIds = pending.visible(
    shownOrder.map((entry) => entry.id),
    MAX_UPDATE_BANDS,
  )

  return (
    <div className="q-home" ref={homeRef}>
      <HomeHeader
        onCheckUpdates={() => void checkUpdatesNow()}
        checking={checkingUpdates}
        summary={copy.quantum.home.summary(
          copy.quantum.home.listCount(lists.length),
          totals.done,
          totals.total,
          showTimeLeft && totals.left > 0 ? formatDuration(totals.left) : null,
        )}
        onNew={() => layerStack.push(categoryPickerLayer())}
      />

      {bandIds.map((id) => {
        const target = shownOrder.find((entry) => entry.id === id)!
        const count = pendingMap[id]!.count

        return (
          <Banner
            key={id}
            dismissLabel={copy.quantum.home.dismissUpdate}
            onDismiss={() => void pending.dismiss(id)}
            action={{
              label: copy.quantum.home.updateList,
              onClick: () => void applyFromBand(target),
              busy: applying.has(id),
            }}
          >
            <b>{target.title}</b>
            {copy.quantum.home.pendingBand(count)}
          </Banner>
        )
      })}

      <div className="q-help-row">
        <span className="q-kicker section">{copy.quantum.home.needHelp}</span>
        {/* The lit button says which sheet is open; a press on it must not also count as "outside" and close the sheet first. */}
        {(
          [
            ['tired', copy.quantum.home.helpButtons.tiredBoss],
            ['finalizer', copy.quantum.home.helpButtons.finalizer],
            ['justOneFix', copy.quantum.home.helpButtons.justOneFix],
            ['surprise', copy.quantum.home.helpButtons.surpriseMe],
          ] as const
        ).map(([kind, label]) => (
          <Button
            key={kind}
            variant="quiet"
            size="sm"
            className={helper?.kind === kind ? 'on' : undefined}
            aria-pressed={helper?.kind === kind}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => void toggleHelper(kind)}
          >
            {label}
          </Button>
        ))}
      </div>
      {helper && (
        <div className="q-help-anchor" ref={anchorRef} style={{ '--help-room': room === undefined ? undefined : `${room}px` } as CSSProperties}>
          {/* H-028: the veil over the list under the help row. First in the anchor, so it is under the sheet; it stays while one sheet replaces another (no new fade). */}
          <div className="q-scrim" aria-hidden="true" />
          {helper.kind === 'tired' ? (
            <TiredBossSheet
              open
              onClose={() => setHelper(null)}
              lists={lists}
              initialTarget={helper.initialTarget}
              onOpenList={openHelperList}
              mediaTypes={mediaTypes}
            />
          ) : helper.kind === 'finalizer' ? (
            <FinalizerSheet open onClose={() => setHelper(null)} onOpenList={openHelperList} mediaTypes={mediaTypes} />
          ) : helper.kind === 'justOneFix' ? (
            <JustOneFixSheet open onClose={() => setHelper(null)} onOpenList={openHelperList} mediaTypes={mediaTypes} />
          ) : (
            <SurpriseSheet open onClose={() => setHelper(null)} mediaTypes={mediaTypes} onTake={previewLibraryEntry} />
          )}
        </div>
      )}

      <div className={showTimeLeft ? 'q-home-body with-time' : 'q-home-body'}>
        {used.map((bucket) => (
          <section key={bucket.mediaType.key} className="q-bucket">
            <div className="q-kicker-bar">
              <span className="q-kicker strong">{categoryLabel(bucket.mediaType)}</span>
            </div>
            {bucket.lists.map((list) => (
              <HomeRow
                key={list.id}
                title={list.title}
                description={list.description}
                mark={listMark(list)}
                status={list.status}
                done={list.stats.consumedItems}
                total={list.stats.totalItems}
                minutesLeft={list.stats.timeRemainingMinutes}
                newCount={list.stats.newItems}
                {...(list.stats.runtimesPending ? { runtimesPending: list.stats.runtimesPending } : {})}
                onOpen={() => openList(list)}
              />
            ))}
          </section>
        ))}

        {orphaned.length > 0 && (
          <section className="q-bucket">
            <div className="q-kicker-bar">
              <span className="q-kicker strong">{copy.quantum.home.orphanedTitle}</span>
              <span className="q-kicker">{copy.quantum.home.orphanedNote}</span>
            </div>
            {orphaned.map((list) => (
              <HomeRow
                key={list.id}
                title={list.title}
                description={list.description}
                mark={listMark(list)}
                status={list.status}
                done={list.stats.consumedItems}
                total={list.stats.totalItems}
                minutesLeft={list.stats.timeRemainingMinutes}
                newCount={list.stats.newItems}
                {...(list.stats.runtimesPending ? { runtimesPending: list.stats.runtimesPending } : {})}
                onOpen={() => openList(list)}
              />
            ))}
          </section>
        )}
      </div>
    </div>
  )
}

interface HomeHeaderProps {
  summary?: string
  checking: boolean
  onCheckUpdates: (() => void) | undefined
  onNew?: () => void
}

function HomeHeader({ summary, checking, onCheckUpdates, onNew }: HomeHeaderProps) {
  return (
    <div className="q-home-head">
      <HeaderPlate side="left" seed={0} />
      <div>
        <h1 className="q-home-title">{copy.quantum.home.title}</h1>
        {summary !== undefined && <div className="q-home-summary">{summary}</div>}
      </div>
      {onCheckUpdates && onNew && (
        <div className="q-home-actions">
          <IconButton
            size="lg"
            label={checking ? copy.quantum.home.checkingUpdates : copy.quantum.home.checkForUpdates}
            onClick={onCheckUpdates}
            disabled={checking}
          >
            <ThemedIcon
              name="refresh"
              {...(checking ? { className: 'q-spin' } : {})}
              fallback={<RefreshCw width={17} height={17} strokeWidth={1.9} aria-hidden="true" className={checking ? 'q-spin' : undefined} />}
            />
          </IconButton>
          <Button variant="primary" onClick={onNew}>
            {copy.quantum.home.newList}
          </Button>
        </div>
      )}
    </div>
  )
}

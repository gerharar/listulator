import './PreviewLayer.css'
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { X } from 'lucide-react'
import { formatDuration } from '../../../formatDuration.js'
import { api, type MediaType, type SourcePreview } from '../../../lib/api.js'
import {
  createFromSourceInput,
  groupPreviewRows,
  summarizePreview,
  type PreviewSource,
} from '../../../lib/preview.js'
import { loadVirtualization } from '../../../lib/listVirtualization.js'
import { getPreferencesStore } from '../../../lib/preferences/store.js'
import { copy, sourceLabel } from '../../../locale/index.js'
import { useTheme } from '../DocumentTheme/ThemeContext.js'
import { kindColumnChars } from '../Marks/kindColumn.js'
import { buildRowModel, offsetOf, scrollAfterChange, shouldVirtualize, type VirtualizationMode } from '../../../screens/list/rowModel.js'
import { loadPreviewRail, savePreviewRailHidden, savePreviewRailWidth } from '../../../screens/list/collapse.js'
import { RAIL_WIDTH_UNSET } from '../../../screens/list/railLimits.js'
import { JumpRail, JumpRailStub, type RailEntry } from '../../../screens/list/JumpRail.js'
import { useNarrowList, useNarrowRail } from '../../../screens/list/useNarrowList.js'
import { useRailLayout } from '../../../screens/list/useRailLayout.js'
import { DEFAULT_VIEWPORT, WindowedRows } from '../../../screens/list/WindowedRows.js'
import { Button, IconButton } from '../Button/Button.js'
import { ErrorBlock } from '../ErrorBlock/ErrorBlock.js'
import { HeaderPlate } from '../HeaderPlate/HeaderPlate.js'
import { platformChipLabel } from '../PlatformChip/PlatformChip.js'
import { PreviewRow } from '../PreviewRow/PreviewRow.js'
import { Spinner } from '../Spinner/Spinner.js'
import { StatusChip } from '../StatusChip/StatusChip.js'
import { useLayerStack } from '../layerStack/LayerStackContext.js'
import { untitledListLayer } from '../layerStack/listLayer.js'
import { useLiveRegion } from '../LiveRegion/LiveRegion.js'
import { endForKey, endScrollTop } from '../../../screens/list/listEnds.js'
import { titleLead, titleTail } from '../StatusChip/titleTail.js'
import { PREVIEW_HEIGHTS, SPECTRUM_PREVIEW_HEIGHTS, previewUnits } from './previewRows.js'
import { GroupTriangle } from '../GroupTriangle/GroupTriangle.js'
import { ThemedIcon } from '../PixelIcon/PixelIcon.js'

const CANONICAL_PREFIX = 'canonical:'

export interface PreviewLayerProps {
  source: PreviewSource
  /** For the category's default runtime, and the source's name. */
  mediaType: MediaType
  /** Called with the new list's id once Add list succeeds. */
  onBuilt: (listId: string) => void
  /** False while another layer covers this one: its rail, outside the card, would show through the veil. */
  active?: boolean
}

type Load =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'done'; preview: SourcePreview; virtualization: VirtualizationMode }

/** The switch, read while the request is in flight (the spinner is showing), so the first frame of rows is already in the right mode. Never throws: unreadable counts as `auto`. */
async function readVirtualization(): Promise<VirtualizationMode> {
  try {
    return await loadVirtualization(getPreferencesStore(), () => api.serverSettings())
  } catch {
    return 'auto'
  }
}

/**
 * The Preview layer (design: "Preview", task 10.15): the whole candidate list
 * in arrival order, before it exists. The header carries the count and total
 * runtime and puts Add list where the result row has it; Esc or the backdrop
 * returns to the results untouched.
 *
 * Add list sends the very request a result row sends (`createFromSourceInput`),
 * so the two make the same list.
 */
export function PreviewLayer({ source, mediaType, onBuilt, active = true }: PreviewLayerProps) {
  const text = copy.quantum.preview
  const layerStack = useLayerStack()
  const { announce } = useLiveRegion()

  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  // The jump rail's fold and width are remembered once for every Preview (it has no list of its own).
  const [rail, setRail] = useState({ hidden: false, width: RAIL_WIDTH_UNSET })
  const [jumpTo, setJumpTo] = useState<{ id: string; n: number } | null>(null)

  useEffect(() => {
    let current = true
    void loadPreviewRail(getPreferencesStore()).then((remembered) => current && setRail(remembered))

    return () => {
      current = false
    }
  }, [])

  useEffect(() => {
    let current = true
    setLoad({ state: 'loading' })

    Promise.all([api.preview(source.mediaType, source.externalRef, source.options), readVirtualization()])
      .then(([preview, virtualization]) => current && setLoad({ state: 'done', preview, virtualization }))
      .catch(
        (cause: unknown) =>
          current &&
          setLoad({
            state: 'error',
            message: cause instanceof Error ? cause.message : text.loadFailedHeadline,
          }),
      )

    return () => {
      current = false
    }
    // The source is fixed for a layer's lifetime; only Retry re-runs this.
  }, [attempt])

  const items = load.state === 'done' ? load.preview.items : []
  const rows = useMemo(() => groupPreviewRows(items), [items])
  const units = useMemo(() => previewUnits(rows), [rows])
  const theme = useTheme()
  const model = useMemo(() => buildRowModel(units, (label) => collapsed.has(label), theme === 'exzed' ? SPECTRUM_PREVIEW_HEIGHTS : PREVIEW_HEIGHTS), [units, collapsed, theme])
  // A long Preview draws only the rows near the view (Phase 26.2); under 200 rows, or with the switch off, every row, as it always did.
  const windowed = load.state === 'done' && shouldVirtualize(model.rowTops.size, load.virtualization)
  const body = useRef<HTMLDivElement>(null)
  const windowSync = useRef<(() => void) | null>(null)
  // A group head that has the focus stays drawn wherever the body is scrolled, so the focus is never lost to the window.
  const [focused, setFocused] = useState<string | null>(null)
  const pinned = useMemo(() => new Set(focused ? [focused] : []), [focused])
  // Where each row is, for a screen reader: only while windowed, which shows a fraction of the rows. Counted among the rows there are (the rows
  // of a folded group are not), the heads among the heads; the same numbers the list screen says.
  const places = useMemo(() => {
    if (!windowed) return undefined
    const itemAt = new Map<string, number>()
    const groupAt = new Map<string, number>()
    for (const { unit, members } of units) {
      if (unit.kind === 'item') itemAt.set(unit.item.id, itemAt.size + 1)
      else {
        groupAt.set(unit.group.id, groupAt.size + 1)
        if (!collapsed.has(unit.group.name)) for (const member of members) itemAt.set(member.id, itemAt.size + 1)
      }
    }

    return { itemAt, groupAt }
  }, [windowed, units, collapsed])
  // The rail is the map of the whole Preview: every group, with how many items it has (there is nothing done to count).
  const railEntries = useMemo<RailEntry[]>(
    () => units.flatMap(({ unit }) => (unit.kind === 'group' && unit.group.count > 0 ? [{ id: unit.group.id, name: unit.group.name, total: unit.group.count }] : [])),
    [units],
  )
  const railLayout = useRailLayout(railEntries.length, active)
  const placeId = useId()
  const titleId = useId()
  const summary = summarizePreview(items, mediaType.defaultDurationMinutes)
  // Under eX-Zed the kind tags are as wide as the longest in the Preview (design's Tag card); Quantum draws them at a fixed 58px and is not asked.
  const kindChars = useMemo(() => (theme === 'exzed' ? kindColumnChars(items, mediaType.facets) : undefined), [theme, items, mediaType])
  // A category whose convention names platforms gets chips, as wide as the widest label (as on the list).
  const platformWidthCh = useMemo(
    () =>
      mediaType.facets?.some((facet) => facet.key === 'platform')
        ? Math.max(5, ...items.map((entry) => platformChipLabel(entry.tags ?? [])?.length ?? 0))
        : undefined,
    [mediaType, items],
  )

  // The reader keeps their place when a group folds or opens: the group at the top of the view stays where it is.
  const modelSeen = useRef(model)
  const scrolledAt = useRef(0)
  useLayoutEffect(() => {
    const before = modelSeen.current
    modelSeen.current = model
    const element = body.current
    if (before === model || !element || !windowed) return
    const next = scrollAfterChange(before, model, scrolledAt.current, element.clientHeight || DEFAULT_VIEWPORT.height)
    if (Math.abs(element.scrollTop - next) >= 1) element.scrollTop = next
    windowSync.current?.()
  }, [model, windowed])

  // As on the list (H-050): under 960px the rail starts folded, and what the reader does with it there is not saved.
  const colsRef = useRef<HTMLDivElement>(null)
  const narrow = useNarrowList(colsRef)
  const [railShut, setRailHidden] = useNarrowRail(narrow, rail.hidden, (hidden) => {
    setRail((current) => ({ ...current, hidden }))
    void savePreviewRailHidden(getPreferencesStore(), hidden)
  })

  function jump(entry: RailEntry) {
    setCollapsed((current) => {
      if (!current.has(entry.name)) return current
      const next = new Set(current)
      next.delete(entry.name)

      return next
    })
    setJumpTo((current) => ({ id: entry.id, n: (current?.n ?? 0) + 1 }))
  }

  // After the rows of an opened group exist: the group's head goes to the top. Declared after the effect that keeps the reader's place, so this one wins.
  useLayoutEffect(() => {
    if (!jumpTo) return
    const element = body.current
    const top = offsetOf(model, jumpTo.id)
    if (element && top !== undefined) {
      element.scrollTop = Math.round(top)
      scrolledAt.current = element.scrollTop
      windowSync.current?.()
    }
    setJumpTo(null)
  }, [jumpTo])

  /**
   * Home / End (H-019): the rows go to the very top or bottom at once, as on the list. The Preview's rows are read-only, so there is no row to
   * move focus to; focus goes to the scroller itself. A group head that kept it would stay pinned at the other end, and WebKit then
   * sometimes scrolls back to it as the rows are redrawn (seen in the e2e, about one run in forty under load).
   */
  function onBodyKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const end = endForKey(event.key)
    const element = body.current
    if (end === null || !element || load.state !== 'done') return
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return

    event.preventDefault()
    element.scrollTop = Math.round(endScrollTop(end, element.scrollHeight))
    scrolledAt.current = element.scrollTop
    windowSync.current?.()
    element.focus({ preventScroll: true })
    announce(end === 'top' ? copy.quantum.list.ends.top : copy.quantum.list.ends.bottom)
  }

  function toggle(label: string) {
    // Where the reader is now, before the rows change under them (the browser may clamp the position once they do).
    scrolledAt.current = body.current?.scrollTop ?? 0
    setCollapsed((current) => {
      const next = new Set(current)
      if (next.has(label)) next.delete(label)
      else next.add(label)
      return next
    })
  }

  async function add() {
    setAdding(true)
    setAddError(null)

    try {
      const list = await api.createFromSource(createFromSourceInput(source))
      onBuilt(list.id)
    } catch (cause) {
      setAddError(cause instanceof Error ? cause.message : text.loadFailedHeadline)
      setAdding(false)
    }
  }

  const curated = source.externalRef.startsWith(CANONICAL_PREFIX)
  const provenance = curated
    ? copy.quantum.search.curatedProvenance
    : copy.quantum.search.sourceProvenance(sourceLabel(mediaType) ?? mediaType.label)
  const canAdd = load.state === 'done' && load.preview.items.length > 0

  return (
    <div className="q-preview">
      <div className="q-preview-head">
        <HeaderPlate side="right" seed={4} marks />
        <div className="q-preview-top">
          <div className="q-preview-titles">
            <p className="q-kicker">{text.title}</p>
            <h1 id={titleId} className="q-preview-title">
              {load.state === 'done' ? (
                <>
                  {titleLead(source.title)}
                  {/* The last word and the chip stand together (BL-250): where the words fill a line the chip does not wrap alone below them, the last word goes down with it. */}
                  <span className="q-title-tail">
                    {titleTail(source.title)}
                    <StatusChip status={load.preview.status ?? null} />
                  </span>
                </>
              ) : (
                source.title
              )}
            </h1>
            {load.state === 'done' && (
              <p className="q-preview-summary">
                {text.summary(summary.count, formatDuration(summary.minutes), summary.estimated)}
              </p>
            )}
          </div>
          <div className="q-preview-actions">
            {source.trackedListId ? (
              // A list the person already has (the List Vault browser): open it on top of this, never add a second copy.
              <Button variant="primary" onClick={() => layerStack.push(untitledListLayer(source.trackedListId!))}>
                {text.openMyList}
              </Button>
            ) : (
              <Button
                variant="primary"
                disabled={!canAdd}
                busy={adding}
                busyLabel={text.adding}
                onClick={() => void add()}
              >
                {text.addButton}
              </Button>
            )}
            <IconButton size="lg" label={text.closeLabel} onClick={() => layerStack.pop()}>
              <ThemedIcon name="close" fallback={<X width={17} height={17} strokeWidth={1.9} aria-hidden="true" />} />
            </IconButton>
          </div>
        </div>
      </div>

      <div className="q-preview-lower">
        <div ref={colsRef} className="q-preview-cols">
          {railLayout.show && !railLayout.outside && !railShut && (
            <JumpRail
              entries={railEntries}
              onJump={jump}
              onHide={() => setRailHidden(true)}
              width={railLayout.shownWidth(rail.width)}
              onResize={railLayout.resizing((width) => setRail((current) => ({ ...current, width })))}
              onResizeEnd={(width) => void savePreviewRailWidth(getPreferencesStore(), width)}
            />
          )}
          {railLayout.show && !railLayout.outside && railShut && <JumpRailStub onShow={() => setRailHidden(false)} />}
          <div className="q-preview-body" ref={body} tabIndex={-1} role="region" aria-labelledby={titleId} onKeyDown={onBodyKeyDown} style={kindChars === undefined ? undefined : ({ '--kind-ch': kindChars } as CSSProperties)}>
            {load.state === 'loading' && (
              <div className="q-preview-progress">
                <Spinner label={text.loading} />
                <span>{text.loading}</span>
              </div>
            )}
            {load.state === 'error' && (
              <ErrorBlock
                headline={text.loadFailedHeadline}
                explanation={load.message}
                action={{ label: text.retry, onClick: () => setAttempt((count) => count + 1) }}
              />
            )}
            {addError && (
              <ErrorBlock headline={text.loadFailedHeadline} explanation={addError} />
            )}
            {load.state === 'done' && load.preview.items.length === 0 && (
              <ErrorBlock headline={text.nothingToAdd} />
            )}
            {places && <p className="q-place">{text.place.note(places.itemAt.size)}</p>}
            {load.state === 'done' && (
              <WindowedRows
                shown={units}
                model={model}
                enabled={windowed}
                pinned={pinned}
                scroller={body}
                syncRef={windowSync}
                renderItem={(entry) => (
                  <PreviewRow
                    key={entry.id}
                    item={entry.item}
                    grouped={entry.grouped}
                    facets={mediaType.facets}
                    platformWidthCh={platformWidthCh}
                    place={places?.itemAt.has(entry.id) ? text.place.item(places.itemAt.get(entry.id)!, places.itemAt.size) : undefined}
                  />
                )}
                renderGroup={({ unit }, members) => {
                  if (unit.kind !== 'group') return null
                  const isCollapsed = collapsed.has(unit.group.name)

                  // A fragment, not a block: the Preview's markup is flat, a head and then its rows, as it always was.
                  return (
                    <Fragment key={unit.group.id}>
                      <button
                        type="button"
                        className="q-preview-group"
                        aria-expanded={!isCollapsed}
                        aria-label={isCollapsed ? text.expandGroup(unit.group.name) : text.collapseGroup(unit.group.name)}
                        onClick={() => toggle(unit.group.name)}
                        onFocus={() => setFocused(unit.group.id)}
                        aria-describedby={places ? `${placeId}${unit.group.id}` : undefined}
                      >
                        {/* One glyph, turned a quarter in CSS when folded: the list screen's group rows and the design's PreviewRow do the same (H-022: or the drawn triangle and its line). */}
                        <GroupTriangle />
                        <span className="name">{unit.group.name}</span>
                        <span className="count">{text.groupItems(unit.group.count)}</span>
                        {places?.groupAt.has(unit.group.id) && (
                          <span className="q-place" id={`${placeId}${unit.group.id}`}>
                            {text.place.group(places.groupAt.get(unit.group.id)!, places.groupAt.size)}
                          </span>
                        )}
                      </button>
                      {members}
                    </Fragment>
                  )
                }}
              />
            )}
          </div>
        </div>
        {railLayout.show && railLayout.outside && (
          <JumpRail
            entries={railEntries}
            onJump={jump}
            onHide={() => setRailHidden(true)}
            width={railLayout.shownWidth(rail.width)}
            maxWidth={railLayout.maxWidth}
            onResize={(width) => setRail((current) => ({ ...current, width }))}
            onResizeEnd={(width) => void savePreviewRailWidth(getPreferencesStore(), width)}
            placement="outside"
            folded={railShut}
            onShow={() => setRailHidden(false)}
          />
        )}

        <p className="q-preview-footer t-small">{text.footer(provenance)}</p>
      </div>
    </div>
  )
}

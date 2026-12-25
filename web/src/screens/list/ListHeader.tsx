import { EllipsisVertical, RefreshCw, X } from 'lucide-react'
import type { MediaType } from '../../lib/api.js'
import type { listMark } from '../../lib/buckets.js'
import { categoryLabel, copy } from '../../locale/index.js'
import { CategoryBanner } from '../../components/quantum/art/CategoryBanner.js'
import { IconButton } from '../../components/quantum/Button/Button.js'
import { useTheme } from '../../components/quantum/DocumentTheme/ThemeContext.js'
import { HeaderPlate } from '../../components/quantum/HeaderPlate/HeaderPlate.js'
import type { NavigationRun } from '../../components/quantum/layerStack/LayerStackContext.js'
import { ByHandMark, CuratedStar } from '../../components/quantum/Marks/Marks.js'
import { ThemedIcon } from '../../components/quantum/PixelIcon/PixelIcon.js'
import { ProgressSentence } from '../../components/quantum/ProgressSentence/ProgressSentence.js'
import { StatusChip } from '../../components/quantum/StatusChip/StatusChip.js'
import { titleLead, titleTail } from '../../components/quantum/StatusChip/titleTail.js'
import type { ListFields } from './listActions.js'
import { ListDescription } from './ListDescription.js'
import type { ListTotals } from './spine.js'

export interface ListHeaderProps {
  listId: string
  /** The list's category key: the banner's art, and the kicker's words when the category is not known. */
  registryKey: string
  mediaType: MediaType | undefined
  /** Whether the list was built from a source, so there is something to check it against. */
  canCheck: boolean
  mark: ReturnType<typeof listMark>
  /** The list's own name, description and status, as edited on this screen. */
  meta: ListFields
  totals: ListTotals
  runtimesPending: number
  checking: boolean
  /** A whole-list rewrite is running: the buttons are held and say why (H-012, H-015). */
  busy: boolean
  busyKind: NavigationRun['kind']
  moreOpen: boolean
  onCheck: () => void
  /** Opens the list's menu, hung on the button that was pressed. */
  onMore: (anchor: HTMLElement) => void
  onClose?: (() => void) | undefined
}

/**
 * The list screen's header (BL-070): the category, the title with its status chip, the description, the progress sentence, and the check, menu and
 * close buttons. Split out of `ListView`; it draws the same elements it drew there.
 */
export function ListHeader({
  listId,
  registryKey,
  mediaType,
  canCheck,
  mark,
  meta,
  totals,
  runtimesPending,
  checking,
  busy,
  busyKind,
  moreOpen,
  onCheck,
  onMore,
  onClose,
}: ListHeaderProps) {
  const text = copy.quantum.list
  const updatesText = text.updates
  const moreText = text.moreMenu
  const theme = useTheme()

  return (
    <div className="q-list-head">
      <HeaderPlate side="right" seed={1} marks />
      {/* X-006, eX-Zed only: the category's banner at the header's bottom right, behind the header's own content. */}
      {theme === 'exzed' && <CategoryBanner registryKey={registryKey} where="header" finished={totals.total > 0 && totals.done >= totals.total} />}
      <div className="q-list-top">
        <div className="q-list-titles">
          <p className="q-kicker">{mediaType ? categoryLabel(mediaType) : registryKey}</p>
          <h1 className="q-list-title">
            {mark === 'curated' && <CuratedStar large />}
            {mark === 'byHand' && <ByHandMark large />}
            {/* The words up to the last, then the last word and the chip as one unit (BL-256): where the words fill a line the chip does not wrap alone below them, the last word goes down with it. */}
            {/* eX-Zed (50.15): the title's words sit on paper over the banner, each wrapped line its own cell, so they are inline runs in a box of their own. */}
            {theme === 'exzed' ? (
              <>
                {titleLead(meta.title) && (
                  <span className="q-run-box">
                    <span className="q-run">{titleLead(meta.title)}</span>
                  </span>
                )}
                <span className="q-title-tail">
                  <span className="q-run-box">
                    <span className="q-run">{titleTail(meta.title)}</span>
                  </span>
                  <StatusChip status={meta.status} />
                </span>
              </>
            ) : (
              <>
                {titleLead(meta.title)}
                <span className="q-title-tail">
                  {titleTail(meta.title)}
                  <StatusChip status={meta.status} />
                </span>
              </>
            )}
          </h1>
          {/* Keyed by the list: the fold is not kept, so every time a list opens its description is folded again (H-037). */}
          {meta.description && <ListDescription key={listId} text={meta.description} />}
          <ProgressSentence
            done={totals.done}
            total={totals.total}
            minutesLeft={totals.minutesLeft}
            status={meta.status}
            size="header"
            runtimesPending={runtimesPending}
          />
        </div>
        <div className="q-list-actions">
          {/* Only a list built from a source has anything to check against. */}
          {canCheck && (
            <IconButton
              size="list"
              className="q-check-btn"
              label={checking ? updatesText.checking : text.checkForUpdates}
              {...(busy ? { title: copy.quantum.hold.wait[busyKind] } : {})}
              disabled={checking || busy}
              onClick={onCheck}
            >
              <span className={checking ? 'q-spin' : undefined} style={{ display: 'flex' }}>
                <ThemedIcon name="refresh" fallback={<RefreshCw width={16} height={16} strokeWidth={1.9} aria-hidden="true" />} />
              </span>
            </IconButton>
          )}
          <IconButton size="list" label={moreText.kicker} aria-expanded={moreOpen} {...(busy ? { title: copy.quantum.hold.wait[busyKind] } : {})} disabled={busy} onClick={(event) => onMore(event.currentTarget)}>
            <ThemedIcon name="more" fallback={<EllipsisVertical width={17} height={17} strokeWidth={1.9} aria-hidden="true" />} />
          </IconButton>
          <IconButton size="list" label={text.close} {...(busy ? { title: copy.quantum.hold.wait[busyKind] } : {})} disabled={busy} onClick={() => onClose?.()}>
            <ThemedIcon name="close" fallback={<X width={16} height={16} strokeWidth={1.9} aria-hidden="true" />} />
          </IconButton>
        </div>
      </div>
    </div>
  )
}

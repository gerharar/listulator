import { useRef } from 'react'
import { Tip } from '../Tooltip/Tip.js'
import './PreviewRow.css'
import { formatDuration } from '../../../formatDuration.js'
import { copy } from '../../../locale/index.js'
import type { PreviewItem } from '../../../lib/api.js'
import { tagChip, type FacetConvention } from '../../../../../server/src/catalog/facets.js'
import { formatYear } from '../../../../../server/src/catalog/years.js'
import { KindTag } from '../Marks/Marks.js'
import { PlatformChip } from '../PlatformChip/PlatformChip.js'
import { useYearFit } from '../Marks/yearFit.js'

export interface PreviewRowProps {
  item: PreviewItem
  /** Inside a group: indented under its head. */
  grouped: boolean
  /** The category's tag conventions: the chip says what the created list's row will say (Mini, Comp, Live). */
  facets?: FacetConvention
  /** A category whose tags name platforms: the widest chip label (`ch`), so the column lines up. */
  platformWidthCh?: number
  /** On a Preview drawn as a window: where this row is, as hidden text for a screen reader ("4212 of 10000", Phase 26.3). Absent on a short one. */
  place?: string
}

/**
 * A read-only 40px row in the Preview layer (design-system/components/
 * PreviewRow): optional kind tag, title, year, minutes (`-` where the source gave none, 15.8). No handle, no done
 * box, no buttons — nothing here is actionable. The tag column is the list row's,
 * read-only (11.8), so the preview and the list it makes agree.
 */
export function PreviewRow({ item, grouped, facets, platformWidthCh, place }: PreviewRowProps) {
  const chip = tagChip(item.tags, facets)
  const kind = chip?.label ?? item.tags?.[0]
  const row = useRef<HTMLDivElement>(null)
  const yearShown = useYearFit(row)
  const year = item.year ? formatYear({ year: item.year, yearUnk: item.yearUnk ?? 0 }) : null
  const titleHover = (element: HTMLElement) => (!yearShown ? `${item.title} (${year})` : element.scrollWidth > element.clientWidth ? item.title : undefined)

  return (
    <div ref={row} className={['q-preview-row', grouped && 'in-group'].filter(Boolean).join(' ')}>
      {platformWidthCh !== undefined ? (
        <PlatformChip tags={item.tags ?? []} widthCh={platformWidthCh} itemTitle={item.title} />
      ) : (
        kind && <KindTag label={kind} flags={chip?.flags} />
      )}
      <span className="tt">
        <Tip className="title" text={titleHover}>
          {item.title}
        </Tip>
        {year && <span className={yearShown ? 'q-year' : 'q-year dropped'}>({year})</span>}
      </span>
      {item.timeToConsumeMinutes === undefined ? (
        <span className="mins none">{copy.quantum.preview.noRuntime}</span>
      ) : (
        <span className="mins">{formatDuration(item.timeToConsumeMinutes)}</span>
      )}
      {place && <span className="q-place">{place}</span>}
    </div>
  )
}

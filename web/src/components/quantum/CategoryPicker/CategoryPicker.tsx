import { Tip } from '../Tooltip/Tip.js'
import './CategoryPicker.css'
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { api, type MediaType } from '../../../lib/api.js'
import { categoryLabel, copy, sortCategories, sourceLabel } from '../../../locale/index.js'
import { CategoryArt } from '../art/CategoryArt.js'
import { CategoryBanner } from '../art/CategoryBanner.js'
import { MoebiusTileArt } from '../art/MoebiusTileArt.js'
import { IconButton } from '../Button/Button.js'
import { HeaderPlate } from '../HeaderPlate/HeaderPlate.js'
import { useLayerStack } from '../layerStack/LayerStackContext.js'
import { newListPath } from '../layerStack/layerPath.js'
import { isDesktop } from '../../../lib/platform.js'
import { subscribeListsChanged } from '../../../lib/listsChanged.js'
import { KeyCard } from '../KeyCard/KeyCard.js'
import { VaultShelf } from '../VaultShelf/VaultShelf.js'
import { tmdbCalloutSetting } from '../../../lib/onboardingConfig.js'
import { keyNeeded, tmdbKeyNeeded } from './keyNeeded.js'
import { BottomScene } from './BottomScene.js'
import { useTheme } from '../DocumentTheme/ThemeContext.js'
import { ThemedIcon } from '../PixelIcon/PixelIcon.js'

export interface CategoryPickerProps {
  /** The live registry, lifted up from Home (task 10.10) — the tile grid is exactly this, A–Z by the name shown. */
  mediaTypes: readonly MediaType[]
  /** True when the picker is the base layer (nothing tracked yet): no close button, no counts, first-run headline. */
  first: boolean
  /** Whether the first-run TMDB key callout may show: `config/onboarding.json`, off since 2026-10-26 (H-018). A test turns it on. */
  tmdbCallout?: boolean
}

/**
 * Pick a Category (design-system/components/CategoryTile, task 10.11).
 * Driven entirely by the registry: a category added there renders a tile
 * with the fallback art and its registry label, with no code change. The
 * footer is the registry's real source name — "by hand" only when the
 * registry has no search source — never the design handoff's own table,
 * which is stale where they disagree (Wrestling and MMA read Wikipedia).
 */
export function CategoryPicker({ mediaTypes, first, tmdbCallout = tmdbCalloutSetting }: CategoryPickerProps) {
  const layerStack = useLayerStack()
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>(new Map())

  // Nothing exists on first run, so there is nothing to count or fetch. A
  // failure elsewhere degrades to no counts rather than blocking the picker:
  // the tiles are the point, the chips are a nicety.
  useEffect(() => {
    if (first) return
    let cancelled = false

    api
      .lists()
      .then((lists) => {
        if (cancelled) return
        const next = new Map<string, number>()
        for (const list of lists) next.set(list.mediaType, (next.get(list.mediaType) ?? 0) + 1)
        setCounts(next)
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [first])

  // On a first run the picker is the base layer because there are no lists. When one comes back (the Undo of Remove Sample, or of a delete of
  // the last list) My Lists is the base again (H-018). Subscribed once for as long as this is a first-run picker: the stack changes under it
  // (`layerStack` is a new object each time), and a check that is under way must not be dropped for that, so the latest `landOnHome` is held in a ref.
  const landOnHome = useRef(layerStack.landOnHome)
  landOnHome.current = layerStack.landOnHome
  useEffect(() => {
    if (!first) return
    let present = true
    const stop = subscribeListsChanged(() => {
      api
        .lists()
        .then((lists) => {
          if (present && lists.length > 0) landOnHome.current()
        })
        .catch(() => {})
    })

    return () => {
      present = false
      stop()
    }
  }, [first])

  const theme = useTheme()
  const ordered = sortCategories(mediaTypes)
  const text = copy.quantum.categoryPicker
  const desktop = isDesktop()

  return (
    <div className="q-picker">
      <div className="q-picker-head">
        <HeaderPlate side="left" seed={2} />
        <div className="q-picker-titles">
          <h1 className="q-picker-title">{first ? text.firstRunTitle : text.title}</h1>
          <p className="q-picker-sub">{first ? text.firstRunSubline : text.subline}</p>
        </div>
        {!first && (
          <IconButton label={text.closeLabel} onClick={() => layerStack.pop()}>
            <ThemedIcon name="close" fallback={<X width={17} height={17} strokeWidth={1.9} aria-hidden="true" />} />
          </IconButton>
        )}
      </div>

      <div className="q-picker-body">
        {first && tmdbCallout && tmdbKeyNeeded(mediaTypes, desktop) && (
          <div className="q-picker-callout">
            <KeyCard source="tmdb" title={text.tmdbCallout.title}>
              {text.tmdbCallout.body}
            </KeyCard>
          </div>
        )}
        <div className="q-tiles">
          {ordered.map((mediaType) => {
            const count = counts.get(mediaType.key) ?? 0

            return (
              <button
                key={mediaType.key}
                type="button"
                className={count > 0 ? 'q-tile used' : 'q-tile'}
                onClick={() =>
                  layerStack.push({
                    id: 'new-list',
                    kind: 'new-list',
                    tabLabel: () => copy.newList.title,
                    // The Create layer (task 10.12) reads the chosen category
                    // from its own path's query string.
                    content: newListPath({ mediaType: mediaType.key }),
                  })
                }
              >
                {/* Quantum's line art in the corner; eX-Zed's banner (X-006) and Moebius's mask (M-013), where a registry key with none draws nothing. */}
                {theme === 'exzed' ? (
                  <CategoryBanner registryKey={mediaType.key} where="tile" />
                ) : theme === 'moebius' ? (
                  <MoebiusTileArt registryKey={mediaType.key} />
                ) : (
                  <CategoryArt registryKey={mediaType.key} />
                )}
                <span className="q-tile-name">
                  <b>{categoryLabel(mediaType)}</b>
                  {count > 0 && (
                    <Tip className="q-count-chip" text={text.countTitle}>
                      {count}
                    </Tip>
                  )}
                </span>
                <span className="q-tile-foot">
                  <span className="q-tile-src">{sourceLabel(mediaType) ?? text.byHand}</span>
                  {keyNeeded(mediaType, desktop) && (
                    <Tip className="q-key-chip" text={text.keyNeededTip(sourceLabel(mediaType) ?? '')} describe>
                      {text.keyNeeded}
                    </Tip>
                  )}
                </span>
              </button>
            )
          })}
        </div>
        {/* One screen for the first run and New List (H-018, 2026-10-26): the shelf shows in both, the sample button only with no lists. */}
        <VaultShelf mediaTypes={mediaTypes} sample={first} />
        {/* X-006, eX-Zed only: the bottom scene, the last thing in the scroll area; on the window's bottom edge when there is room, else under the shelf. */}
        {theme === 'exzed' && <BottomScene />}
      </div>
    </div>
  )
}

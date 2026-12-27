import type { CSSProperties } from 'react'

/** Moebius's Category art (M-013): one single-ink mask a category, the file named by the registry key. A new category's art is a new file here. */
const MASKS = import.meta.glob<string>('../../../styles/theme/art/moebius-category/*.png', { eager: true, query: '?url', import: 'default' })

const BY_KEY = new Map(Object.entries(MASKS).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -'.png'.length), url]))

export interface MoebiusTileArtProps {
  /** The category's registry key (`movie`, `tv`, …) — never a display label. */
  registryKey: string
}

/** A tile's art, filled by `moebius-screens.css`; a key with no file draws nothing, and the tile is plain. */
export function MoebiusTileArt({ registryKey }: MoebiusTileArtProps) {
  const url = BY_KEY.get(registryKey)
  if (url === undefined) return null

  return <span className="q-tile-mask" aria-hidden="true" style={{ '--art': `url("${url}")` } as CSSProperties} />
}

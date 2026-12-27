import type { CSSProperties } from 'react'
import { useMoebiusOptions } from '../DocumentTheme/MoebiusOptions.js'
import { tapeStrips } from './tapeShape.js'

/** Masking tape across a window's four corners, drawn by `moebius-windows.css`. Decoration only: hidden from a screen reader and takes no press. */
export function Tape({ seed }: { seed: number }) {
  if (!useMoebiusOptions().options.tape) return null

  return (
    <div className="q-tape" aria-hidden="true">
      {tapeStrips(seed).map(({ corner, length, thickness, angle, x, y }) => (
        <span key={corner} className="q-tape-corner" data-corner={corner}>
          <span
            className="q-tape-strip"
            style={{ width: length, height: thickness, '--tape-rot': `${angle}deg`, '--tape-x': `${x}px`, '--tape-y': `${y}px` } as CSSProperties}
          >
            <i className="fill" />
            <i className="ink" />
          </span>
        </span>
      ))}
    </div>
  )
}

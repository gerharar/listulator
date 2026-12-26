import './Atmosphere.css'

/**
 * The fixed field behind the app shell: a wash, two grids, a coprime
 * hatch, two rings and a ruler (design-system/components/Atmosphere,
 * ported verbatim from bundle.css). Fixed at "rich" (Q4) — there's no
 * preference and no Settings control for it. `prefers-reduced-transparency:
 * reduce` drops it to the plain treatment automatically, in
 * `Atmosphere.css` alone; no JS media-query handling needed.
 *
 * `cover` (H-058): the same field again, over the skin's picture and under the windows, kept to the top and bottom of the screen, so no thin slice of
 * the picture shows above or below a window. It is part of the app, not of the background: it fades with it during the hold.
 */
export function Atmosphere({ cover = false }: { cover?: boolean }) {
  return (
    <div className={cover ? 'q-atmo q-atmo-cover' : 'q-atmo'} aria-hidden="true">
      <i className="wash" />
      <i className="fine" />
      <i className="coarse" />
      <i className="hatch" />
      <i className="ring1" />
      <i className="ring2" />
      <i className="ruler" />
    </div>
  )
}

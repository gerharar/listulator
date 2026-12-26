import { usePeekArt } from './usePeekArt.js'
import dish from '../../../styles/theme/art/xen-dish.png'
import dome from '../../../styles/theme/art/xen-dome.png'
import heart6 from '../../../styles/theme/art/lode-heart-6.png'
import heart8 from '../../../styles/theme/art/lode-heart-8.png'
import balloon from '../../../styles/theme/art/ikigai-balloon.png'
import ikigai from '../../../styles/theme/art/ikigai-island.png'
import join from '../../../styles/theme/art/ikigai-sea-join.png'
import serpent from '../../../styles/theme/art/ikigai-serpent.png'
import seaLeft from '../../../styles/theme/art/island-sea-left.png'
import shoreLeft from '../../../styles/theme/art/island-shore-left.png'
import shoreRight from '../../../styles/theme/art/island-shore-right.png'
import planet from '../../../styles/theme/art/xen-planet.png'
import rocket from '../../../styles/theme/art/xen-rocket.png'
import stripes from '../../../styles/theme/art/side-stripes.png'
import ground from '../../../styles/theme/art/space-ground-right.png'
import columnLeft from '../../../styles/theme/art/space-left.png'
import parapet from '../../../styles/theme/art/space-parapet.png'
import columnRight from '../../../styles/theme/art/space-right.png'
import stars from '../../../styles/theme/art/star-tile.png'

interface Art {
  /** The files its rules in `exzed-art.css` name, to be there before the first hold. */
  files: readonly string[]
  /** A whole scene's pieces, in the order they are painted; a wall has none, only the layer's own two pseudo-elements. */
  pieces?: readonly string[]
}

/** What each skin's layer draws. A skin that is not here has no layer. */
const ART: Partial<Record<string, Art>> = {
  'exzed-1d': { files: [heart8, heart6] },
  'exzed-1a': { files: [stripes] },
  'exzed-1b': { files: [stripes] },
  'exzed-1c': {
    files: [stars, parapet, ground, columnLeft, columnRight, planet, dome, dish, rocket],
    pieces: ['parapet', 'ground', 'left', 'right', 'planet', 'dome', 'dish', 'rocket'],
  },
  'exzed-1e': {
    files: [stars, seaLeft, join, shoreLeft, shoreRight, serpent, ikigai, balloon],
    pieces: ['sea', 'join', 'left', 'right', 'serpent', 'island', 'balloon'],
  },
}

/** X-056: eX-Zed's layer over the backdrop, during the hold only. It is empty boxes; what a skin draws in them, and where, is CSS. */
export function PeekScene({ skin }: { skin: string }) {
  const art = ART[skin]
  const { drawn, ref } = usePeekArt<HTMLDivElement>(art?.files)

  return drawn ? (
    <div ref={ref} className="q-peek-art" aria-hidden="true">
      {art?.pieces ? (
        <div className="q-peek-scene">
          {art.pieces.map((piece) => (
            <i key={piece} data-piece={piece} />
          ))}
        </div>
      ) : null}
    </div>
  ) : null
}

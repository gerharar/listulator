import { usePeekArt } from './usePeekArt.js'
import heart6 from '../../../styles/theme/art/lode-heart-6.png'
import heart8 from '../../../styles/theme/art/lode-heart-8.png'
import stripes from '../../../styles/theme/art/side-stripes.png'

/** What each skin's layer draws, to be there before the first hold: the files its rules in `exzed-art.css` name. A skin that is not here has no layer. */
const FILES: Partial<Record<string, readonly string[]>> = {
  'exzed-1d': [heart8, heart6],
  'exzed-1a': [stripes],
  'exzed-1b': [stripes],
}

/** X-056: eX-Zed's layer over the backdrop, during the hold only. It is one empty box; what a skin draws in it is CSS. */
export function PeekScene({ skin }: { skin: string }) {
  const { drawn, ref } = usePeekArt<HTMLDivElement>(FILES[skin])

  return drawn ? <div ref={ref} className="q-peek-art" aria-hidden="true" /> : null
}

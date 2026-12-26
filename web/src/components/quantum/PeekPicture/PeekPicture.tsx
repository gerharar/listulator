import './PeekPicture.css'
import { usePeekArt } from './usePeekArt.js'
import darkBlue from './art/peek-dark-blue.webp'
import darkGreen from './art/peek-dark-green.webp'
import darkOrange from './art/peek-dark-orange.webp'
import darkViolet from './art/peek-dark-violet.webp'
import lightBone from './art/peek-light-bone.webp'

/** By `data-theme`, as the files are named. A skin that is not here has no picture. */
const PICTURES: Partial<Record<string, string>> = {
  'dark-orange': darkOrange,
  'dark-green': darkGreen,
  'dark-blue': darkBlue,
  'dark-violet': darkViolet,
  'light-bone': lightBone,
}

/**
 * H-056: the skin's picture behind everything, during the hold only (`usePeekArt` says when it is loaded and drawn). Nothing is in the page before the first one.
 */
export function PeekPicture({ skin }: { skin: string }) {
  const url = PICTURES[skin]
  const { drawn, ref } = usePeekArt<HTMLImageElement>(url === undefined ? undefined : [url])

  return drawn ? <img ref={ref} className="q-peek" src={url} alt="" aria-hidden="true" /> : null
}

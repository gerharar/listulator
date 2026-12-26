import './SkinPicture.css'
import { useDecoded } from '../../../lib/useDecoded.js'
import darkBlue from './art/peek-dark-blue.webp'
import darkGreen from './art/peek-dark-green.webp'
import darkOrange from './art/peek-dark-orange.webp'
import darkViolet from './art/peek-dark-violet.webp'
import lightBone from './art/peek-light-bone.webp'
import lightGrey from './art/peek-light-grey.webp'

/** By `data-theme`, as the files are named. A skin that is not here has no picture. */
const PICTURES: Partial<Record<string, string>> = {
  'dark-orange': darkOrange,
  'dark-green': darkGreen,
  'dark-blue': darkBlue,
  'dark-violet': darkViolet,
  'light-bone': lightBone,
  'light-grey': lightGrey,
}

/**
 * H-056 as H-058 changed it: the skin's picture is part of the background at all times, behind the windows. The hold does nothing to it; it only takes
 * away what is in front. It is loaded when the app is idle, the current skin's only, and fades in once when it is there.
 */
export function SkinPicture({ skin }: { skin: string }) {
  const url = PICTURES[skin]
  const ready = useDecoded(url === undefined ? undefined : [url])

  return ready ? <img key={url} className="q-skin-picture" src={url} alt="" aria-hidden="true" /> : null
}

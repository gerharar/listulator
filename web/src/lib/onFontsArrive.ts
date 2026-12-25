/**
 * Calls `measure` when a font face arrives, for anything that sized itself on text; returns the unsubscribe. WebKit can load a face the page's own
 * CSS asked for and never send `loadingdone` (BL-261: a group bar kept the width measured without the list's mono face), so every load is also
 * followed to the end through `fonts.ready`, which it does resolve. `measure` may run twice for one face, and must not mind.
 */
export function onFontsArrive(measure: () => void): () => void {
  const fonts = document.fonts as FontFaceSet | undefined
  if (!fonts) return () => {}

  let live = true
  const follow = () => void fonts.ready?.then(() => live && measure())
  fonts.addEventListener('loadingdone', measure)
  fonts.addEventListener('loading', follow)
  // A load already under way sent its `loading` before anyone listened here.
  if (fonts.status === 'loading') follow()

  return () => {
    live = false
    fonts.removeEventListener('loadingdone', measure)
    fonts.removeEventListener('loading', follow)
  }
}

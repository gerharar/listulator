import type { Theme } from './theme.js'

/**
 * The skin the page carries as `data-theme`: the active theme’s own, never another’s. Each theme keeps a skin (`skin`, `exzedSkin`, `moebiusSkin`), and
 * a key of one theme on a page of another would match none of its token blocks.
 */
export function activeSkin<Q extends string, E extends string, M extends string>(theme: Theme, skins: { quantum: Q; exzed: E; moebius: M }): Q | E | M {
  return skins[theme]
}

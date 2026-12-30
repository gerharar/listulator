import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EXZED_SKINS } from '../../lib/preferences/exzedSkins.js'
import { CATEGORY_BANNERS } from '../../components/quantum/art/categoryBanners.js'
import { decodePng } from '../../../e2e/pngPixels.js'
import { read, drawnUnderExzed } from './cssGuard.js'

/**
 * eX-Zed's skin art (Phase 50, X-006). Each skin's pictures are drawn by CSS rules under that skin's `data-theme`, so the browser requests only the active skin's
 * files (the others' `url()`s never match), and every picture is a committed file the geometry doc (`docs/design/exzed-art-geometry.md`) lists with its checksum.
 * A skin is either built (its rules and files are here) or pending (it has none yet): one that is neither fails, so adding a skin cannot leave it without art by accident,
 * and each art task moves its skins from `PENDING` to `BUILT`.
 */
const ART = join(import.meta.dirname, 'art')
const css = read('styles/theme/exzed-art.css')

const BUILT: readonly string[] = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l']
const PENDING: readonly string[] = []

/**
 * The sha256 of each committed file (the design system's, `1794405214-5c6f`; the geometry doc's table). Thirteen of Xen's and Ikigai's differ from it since 2026-12-30:
 * the see-through black inside their shapes is solid, so the star field no longer shows through rock, sea and ground (the owner).
 */
const CHECKSUMS: Record<string, string> = {
  'red-bricks-wall.png': '66bbb9b143925916ddd94c5d0f40d35d8ae25d62a00158d8f141e6d28829298e',
  'red-bricks-cornice.png': 'b1e453e0984bc24c5cc422c431da0b9aac87c85bdf9f3897ce592c52da536c44',
  // X-056: the middle pieces of Xen's and Ikigai's scenes, seen during the hold.
  'xen-planet.png': 'e520cf461ae0f50ff8a6cb28c106569655563aead7c57259ada220329eb11def',
  'xen-dome.png': '4b28dd57a287262cf9b2740a7ae4f203a675073ca95bdade4cc176335d1c98b9',
  'xen-dish.png': 'd2cb12e886facdfd38503ff98827ad99d2cc7bbb0580473932bb11dbf9be639f',
  'xen-rocket.png': 'b4faae9f38d458670c280cc3d116e2f4a3f9fa70fb0e2f94165983cf1e75d30a',
  'ikigai-sea-join.png': 'b9afbf92d8499a06f4a66a17c263c11b9ccd4de592e70de2a092fb15d4037915',
  'ikigai-serpent.png': 'eb94e1d7a25c82e7da438c3369d1bc94d9a5a4a27cf12615ee0b5bef4bb04272',
  'ikigai-island.png': 'ebaac8c4476674ddfd17fa498ebf535c3616cd233080c6abe4baa7734b2689fc',
  'ikigai-balloon.png': '3073fa238aa73a44f52c7c43fcef412b25c32b30d3ecdae696188421a4d6acfa',
  // X-056: Lode's heart, seen during the hold (`design/peek/exzed/`).
  'lode-heart-6.png': 'ae65ba4018faf99815c769ccd7591cbc16868fce91481c1b3084b2d446ab825c',
  'lode-heart-8.png': '88615fe9c5d818e32f96391ccb467cab6f9cb887f5c1dd008bd4d4d5b0858847',
  // D73 (2026-12-02): Focal's own wall, 1448x1086, replacing the 2004x1542 drawing Glemt's was made from.
  'blue-stones-wall.png': '06a16ff1f6f1385aef008f42254c45c4648bf9959be4df1fc6c2b0f7da06870c',
  'blue-stones-separator.png': '00a3d5520ab2b999d01e118979aaae74f728107b0e44f3454cdc343f2df4025a',
  // Rebuilt by design on 2026-11-12 (design system `1794491700-cd51`) from the blue wall's stone mask, so Glemt's is Focal's drawing: it was 28c72433…83d7 (its shape differed, about 4 to 5px shifted).
  'grey-stones-wall.png': '84d941d2a9a7eef8c4f35a818ec2d52aebca1345a9e98fb0cc4ed473a017c063',
  'grey-stones-separator.png': 'ba465841378928e93f0dee2993e25966c5dda97f4c949edcef06a19813585012',
  'side-stripes.png': '3f84960812faaf381a3bb952814a5efd6474cf961a9323626e8a770acaebf909',
  'star-tile.png': 'f7ae1278c261e40b2e742f28f1373830951e476d71b39b713df1e2f6d5d91833',
  'space-left.png': 'dff2d8afb5d3265d5d091f872de33177ec929b939faf677afe90ea785c2df8d2',
  'space-right.png': '4e4df19afb3d1ea74b6aa8aa474cb88edf0e9f71cdf8cde72a07a3ecf2d1362e',
  'space-parapet.png': '9db6134a9c433f7fe50d2f9cfdf74bed5938819fa3d31868a3259647c1e25d9b',
  // The bridge tiles (50.14, design's answer 11 of 2026-11-12, design system `1794480646-542f`): the ground and the sea out to the app's box edge.
  // X-061: one ground for both sides, at rest and in the hold (`design/peek/exzed/`).
  'space-ground.png': '833c76250f7e5170775c7e4fafe20663ed60a44c5d8dc026e14576d1b3a047fa',
  'island-sea-left.png': 'd485942464c203daedf8943974afdd3c62606d0c18dd38e53eb4e133b8dd0e12',
  'island-sea-right.png': '1d10a12431b10d74526a02eb4d7c4db51f7329861d89dcc44cb117827bad5195',
  'island-shore-left.png': 'd3d3fe67e2493f5c93a8416225a8b6bf03a17cbf1322a1b142141f7695e15daa',
  'island-shore-right.png': 'e1a0042f6c988da2862bd509f9efdea9a68acc1172c05759bc4194782691fa49',
  'island-cornice.png': '8d45ece53bbb4dc0a67a79e5a7a1f52cbcbddf9b280b84699c487f2554b40ec2',
  'island-waves.png': '2079cc02557879dcf9dc9551d4e8f4d2f5996f52143f565c1732723773cc79f0',
  // The Spectrum border beyond the app (50.6): not a skin's picture, the five dark skins' alike.
  'border-stripes.png': '483dee562bc8cb1f8365b57edcf4e83c8c6d1f8babea632daf4f4b44fff62904',
  // Choose Your Fighter's bottom scene (50.8): the picker's, not a skin's.
  '80s-desk.png': '5ede34e19c1ae40f464fb91ae4e00bfbf9d04bf10f87c68791b823b59a057ded',
  'fantasy-landscape.png': '8764d06d8affafa944eaa60c125a7712928509d6e815cc44559c8ab6064a46f4',
  // The vault door (50.10): the List Vault's empty pane, not a skin's.
  'vault-door.png': '7549826d513f1e99f4f75369eda9e954381db07e7d4ef17d62abedf535e6cfc3',
  // The category banners (50.9): the list header's and the picker's tiles', not a skin's.
  'movies.png': '2582b9bbc0de7b2e1cd70f419b1c7a0218d60d8b8e8cfeab5a5f229acf92a524',
  'tv-series.png': '6aa5772764ee3a8696adab44848c959dca1fb0db89d47f53d1bd638a9aa5935e',
  'animation.png': '75d54e9e6df152fe3b617f3d9bb286281b9a2f6af301a3702a4fbec4a2bd8c47',
  'documentaries.png': 'fe29341538b38a14bb2ce93ee10c88a26d63e642c30281e9f8a1d80174e2cbc7',
  'pro-wrestling.png': 'd2f93427f61c1f7a0a3b784f8e7fe14b70fbb79e703ac139908deacd24203f84',
  'pro-wrestling-tile.png': 'afa70fa7ab298353212bd365718302086ccb90adb362e445ed299491413ab282',
  'mma.png': '1a745e68f9bb3107138f68ef389962e15a1a6bdf3eadc13e21a0c2b14621d8ba',
  'games.png': 'ada2d35e5a6d22fe8c550daa8d02d54662bcf9bedc985f8987e2631a216fb466',
  'comics.png': '9e79311b88306e30ea84cef03351bab0db72d2874cf4b191579d2d4caaded8b2',
  'books.png': '069435f1d023a4b670112bf2fb3356126b01e974b957b7048c0459e250f53e9f',
  'music.png': 'e0197b6173b9a0d5b515a3d432cb7ba89ac651be5c2a58ee3541b9ec509632bf',
  'youtube.png': 'd6c6031e243a5faca9144ec4ced68cc39ad50a2362fdb4e9d30e69aa85bf505f',
  'mega.png': '136d029b9b24fccc158243e33df2a0e2a06f1df0cdd6a4d1ff200cbe1d6e0b0f',
}

/** The files each built skin's rules name, and no others (the side stripes are the two stone skins' alike). */
const FILES: Record<string, readonly string[]> = {
  'exzed-1d': ['lode-heart-6.png', 'lode-heart-8.png', 'red-bricks-cornice.png', 'red-bricks-wall.png'],
  'exzed-1a': ['blue-stones-separator.png', 'blue-stones-wall.png', 'side-stripes.png'],
  'exzed-1b': ['grey-stones-separator.png', 'grey-stones-wall.png', 'side-stripes.png'],
  'exzed-1c': ['space-ground.png', 'space-left.png', 'space-parapet.png', 'space-right.png', 'star-tile.png', 'xen-dish.png', 'xen-dome.png', 'xen-planet.png', 'xen-rocket.png'],
  'exzed-1e': ['ikigai-balloon.png', 'ikigai-island.png', 'ikigai-sea-join.png', 'ikigai-serpent.png', 'island-cornice.png', 'island-sea-left.png', 'island-sea-right.png', 'island-shore-left.png', 'island-shore-right.png', 'island-waves.png', 'star-tile.png'],
  // Lotus has no art: plain paper, and a status line that is text.
  'exzed-1l': [],
}

/** The sizes as design gives them, at 100%: without X-057's factors, and without the rounding of an offset to a whole screen pixel. */
const atFull = (rules: string) =>
  rules
    .replace(/round\(nearest, \(([^()]+)\) \* var\(--zx-f[1-4]\), var\(--zx-px\)\)/g, '$1')
    .replace(/round\(nearest, (\d+px) \* var\(--zx-f[1-4]\), var\(--zx-px\)\)/g, '$1')
    .replace(/calc\((-?\d+px) \* var\(--zx-f[1-4]\)\)/g, '$1')
    .replace(/(\d+px) \* var\(--zx-f[1-4]\)/g, '$1')
const written = (skin: string) => [...css.matchAll(new RegExp(`html\\[data-theme='${skin}'\\][^{]*{[^}]*}`, 'g'))].map((match) => match[0])
const rulesFor = (skin: string) => written(skin).map(atFull)
const urls = [...css.matchAll(/url\(['"]?\.\/art\/([^'")]+)['"]?\)/g)].map((match) => match[1]!)

describe('the skin art', () => {
  it('every eX-Zed skin is built or pending, and none is both', () => {
    expect([...BUILT, ...PENDING].sort()).toEqual([...EXZED_SKINS].sort())
  })

  it.each(BUILT)('%s has its rules in exzed-art.css', (skin) => {
    expect(rulesFor(skin).length).toBeGreaterThan(0)
  })

  it('no skin is pending any more: every one has its rules', () => {
    expect(PENDING).toEqual([])
  })

  it('every picture a rule names is a committed file with the design system’s checksum', () => {
    expect(urls.length).toBeGreaterThan(0)
    for (const name of new Set(urls)) {
      const file = join(ART, name)
      expect(existsSync(file), `${name} exists`).toBe(true)
      expect(createHash('sha256').update(readFileSync(file)).digest('hex'), `${name} is the design system’s file`).toBe(CHECKSUMS[name])
    }
  })

  it('Focal’s wall is its own drawing since D72 and D73 (2026-12-02): 1448x1086 in black and #0030F8; Glemt’s is still 2004x1542 in black and #A09F9E', () => {
    const colours = (picture: ReturnType<typeof decodePng>) => {
      const seen = new Set<string>()
      for (let at = 0; at < picture.width * picture.height; at++) seen.add([0, 1, 2].map((c) => picture.data[at * 4 + c]!.toString(16).padStart(2, '0')).join(''))
      return [...seen].sort()
    }
    const blue = decodePng(readFileSync(join(ART, 'blue-stones-wall.png')))
    const grey = decodePng(readFileSync(join(ART, 'grey-stones-wall.png')))

    expect([blue.width, blue.height]).toEqual([1448, 1086])
    expect(colours(blue)).toEqual(['000000', '0030f8'])
    expect([grey.width, grey.height]).toEqual([2004, 1542])
    expect(colours(grey)).toEqual(['000000', 'a09f9e'])
  })

  it('every committed picture is used by a rule: no orphan', () => {
    expect(readdirSync(ART).filter((name) => name.endsWith('.png')).sort()).toEqual([...new Set(urls)].sort())
  })

  it.each(BUILT)('%s’s rules name its own files and no other skin’s', (skin) => {
    const named = [...new Set([...rulesFor(skin).join('\n').matchAll(/art\/([^'")]+)/g)].map((match) => match[1]))].sort()

    expect(named).toEqual(FILES[skin])
  })

  it('draws pixel for pixel: pixelated, at each file’s own size (Focal’s wall 1448x1086, Glemt’s 2004x1542, the side stripes 2304 square)', () => {
    expect(css).toMatch(/image-rendering:\s*pixelated/)
    const lode = rulesFor('exzed-1d').join('\n')
    expect(lode).toMatch(/red-bricks-wall\.png'\) 0 0 \/ 240px 84px repeat/)
    expect(lode).toMatch(/red-bricks-cornice\.png'\) 0 0 \/ 64px 16px repeat-x/)
    for (const [skin, wall, fade, size] of [['exzed-1a', 'blue-stones-wall', 'blue-stones-separator', '1448px 1086px'], ['exzed-1b', 'grey-stones-wall', 'grey-stones-separator', '2004px 1542px']] as const) {
      const rules = rulesFor(skin).join('\n')
      expect(rules, skin).toMatch(new RegExp(`${wall}\\.png'\\) 0 0 / ${size} repeat`))
      expect(rules, skin).toMatch(new RegExp(`${fade}\\.png'\\) 0 0 / 8px 16px repeat-x`))
      expect(rules, skin).toMatch(/side-stripes\.png'\) 0 100% \/ 2304px 2304px no-repeat/)
    }
  })

  it('each picture is sized by the factor of its own art pixel (X-057): Lode’s wall 3px, its cornice 4px, the border 2px', () => {
    const lode = written('exzed-1d').join('\n')
    expect(lode).toContain('0 0 / calc(240px * var(--zx-f3)) calc(84px * var(--zx-f3)) repeat')
    expect(lode).toContain('height: calc(16px * var(--zx-f4));')
    expect(lode).toContain('0 0 / calc(64px * var(--zx-f4)) calc(16px * var(--zx-f4)) repeat-x')
    expect(css).toContain('background-size: calc(8px * var(--zx-f2)) calc(1440px * var(--zx-f2));')
  })

  it('the other skins too (X-057): stones by their own factor, stripes and stars 3px, the parapet 4px, the rest 2px, and an offset rounded to a whole screen pixel', () => {
    const [focal, glemt, xen, ikigai] = (['exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e'] as const).map((skin) => written(skin).join('\n'))

    expect(focal).toContain('0 0 / calc(1448px * var(--zx-f1)) calc(1086px * var(--zx-f1)) repeat')
    expect(glemt).toContain('0 0 / calc(2004px * var(--zx-f1)) calc(1542px * var(--zx-f1)) repeat')
    for (const stones of [focal, glemt]) {
      expect(stones).toContain('0 0 / calc(8px * var(--zx-f2)) calc(16px * var(--zx-f2)) repeat-x')
      expect(stones).toContain('round(nearest, (128px - 2304px) * var(--zx-f3), var(--zx-px))')
      expect(stones).toContain('round(nearest, 2408px * var(--zx-f3), var(--zx-px))')
      expect(stones).toContain('calc(2304px * var(--zx-f3)) calc(2304px * var(--zx-f3)) no-repeat')
    }
    for (const sky of [xen, ikigai]) expect(sky).toContain('0 0 / calc(510px * var(--zx-f3)) calc(510px * var(--zx-f3)) repeat')
    expect(xen).toContain('0 0 / calc(48px * var(--zx-f4)) calc(28px * var(--zx-f4)) repeat-x')
    expect(xen).toContain('0 0 / calc(320px * var(--zx-f2)) calc(1400px * var(--zx-f2)) no-repeat')
    // What stands on the parapet stands on its height: the parapet's factor, not the art's own.
    expect(xen).toContain('bottom: calc(28px * var(--zx-f4));')
    expect(ikigai).toContain('0 0 / calc(380px * var(--zx-f2)) calc(40px * var(--zx-f2)) repeat-x')
    expect(ikigai).toContain('bottom: calc(28px * var(--zx-f2));')
  })

  it('the side stripes are tied to the window: 128px inside its left edge and 200px inside its right, as design gives them', () => {
    // The right element starts 2208px further left than its own line: the first copy stands at its right end.
    for (const skin of ['exzed-1a', 'exzed-1b']) {
      const rules = rulesFor(skin).join('\n')

      expect(rules, skin).toMatch(/left:\s*calc\(var\(--header-gutter\) \+ 128px - 2304px\);\s*bottom:\s*-1824px/)
      expect(rules, skin).toMatch(/left:\s*calc\(100% - var\(--header-gutter\) - 2408px\);\s*top:\s*-1860px/)
    }
  })

  it('during the hold (X-056): Lode’s heart is snapped to the wall’s joints, its size and joints by the wall’s factor (X-057), the larger one only where it is said to fit', () => {
    const lode = rulesFor('exzed-1d').join('\n')

    for (const [w, h, file] of [[600, 504, 6], [840, 672, 8]]) {
      expect(lode).toMatch(new RegExp(`left:\\s*round\\(nearest, calc\\(\\(100% - ${w}px\\) / 2\\), 60px\\);\\s*top:\\s*round\\(nearest, calc\\(\\(100% - ${h}px\\) / 2\\), 42px\\);\\s*width:\\s*${w}px;\\s*height:\\s*${h}px`))
      expect(lode).toContain(`lode-heart-${file}.png`)
    }
    expect(css).toContain("html[data-theme='exzed-1d'][data-zx-big-heart] .q-backdrop > .q-peek-art::before")
    for (const joint of ['calc(60px * var(--zx-f3))', 'calc(42px * var(--zx-f3))']) expect(written('exzed-1d').join('\n')).toContain(joint)
  })

  it('during the hold Xen’s and Ikigai’s scenes are drawn at the factor of the 2px art, the stars at their own within it, at one size on every screen (X-057)', () => {
    expect(css).toMatch(/\.q-peek-scene\s*{[^}]*width:\s*round\(down, calc\(100% \/ var\(--zx-f2\) \+ 0\.001px\), 2px\);[^}]*transform:\s*scale\(var\(--zx-f2\)\);/)
    expect(css).toContain('calc(510px * var(--zx-f3) / var(--zx-f2)) calc(510px * var(--zx-f3) / var(--zx-f2)) repeat')
    expect(css).not.toContain('min-width: 2368px')
    expect(css).toContain('100cqh - 476px')
  })

  it('at all times (X-056 item 3): Focal’s and Glemt’s stripes run right across, a second copy of each 2208px along its line, in the same pseudo-element', () => {
    for (const skin of ['exzed-1a', 'exzed-1b']) {
      const rules = rulesFor(skin).join('\n')

      expect(rules.match(/width: 4512px/g), `${skin}: two squares of 2304 + 2208`).toHaveLength(2)
      expect(rules, skin).toMatch(/0 100% \/ 2304px 2304px no-repeat,\s*url\('[^']+'\) 100% 0 \/ 2304px 2304px no-repeat/)
      expect(rules, skin).toMatch(/100% 0 \/ 2304px 2304px no-repeat,\s*url\('[^']+'\) 0 100% \/ 2304px 2304px no-repeat/)
      expect(rules, `${skin} has no layer for the hold`).not.toMatch(/q-peek-art/)
    }
  })

  it('Xen: the star field at 510px, the ground strip 28px high along the bottom, and the outpost columns standing on it, 28px up, 16px clear of the window', () => {
    const rules = rulesFor('exzed-1c').join('\n')

    expect(rules).toMatch(/star-tile\.png'\) 0 0 \/ 510px 510px repeat/)
    expect(rules).toMatch(/\[data-slot='bottom'\]\s*{\s*bottom:\s*0;\s*height:\s*28px;\s*background:\s*url\('\.\/art\/space-parapet\.png'\) 0 0 \/ 48px 28px repeat-x/)
    expect(rules).toMatch(/left:\s*calc\(var\(--header-gutter\) - 16px - 320px\);\s*bottom:\s*28px[^}]*space-left\.png'\) 0 0 \/ 320px 1400px no-repeat/)
    expect(rules).toMatch(/left:\s*calc\(100% - var\(--header-gutter\) \+ 16px\);\s*bottom:\s*28px[^}]*space-right\.png'\) 0 0 \/ 320px 1400px no-repeat/)
    // No strip under the header for Xen.
    expect(rules).not.toMatch(/\[data-slot='header'\]/)
  })

  it('Ikigai: the stars, the 40px hills-and-clouds at 40 to 80 (D34: the top 24px behind the header, over its black), the waves along the bottom, the castle and the columns 16px clear of the window', () => {
    const rules = rulesFor('exzed-1e').join('\n')

    expect(rules).toMatch(/star-tile\.png'\) 0 0 \/ 510px 510px repeat/)
    expect(rules).toMatch(
      /\[data-slot='header'\]\s*{\s*top:\s*calc\(var\(--header-h\) - 24px\);\s*height:\s*40px;\s*background:\s*url\('\.\/art\/island-cornice\.png'\) 0 0 \/ 380px 40px repeat-x,\s*linear-gradient\(var\(--zx-hdr\), var\(--zx-hdr\)\) 0 0 \/ 100% 24px no-repeat/,
    )
    // The bar paints its own black only above the strip, so the strip's top 24px (which carry the bar's black themselves) are what shows there.
    expect(rules).toMatch(/\.q-appheader\s*{\s*background:\s*linear-gradient\(var\(--zx-hdr\), var\(--zx-hdr\)\) 0 0 \/ 100% calc\(var\(--header-h\) - 24px\) no-repeat/)
    expect(rules).toMatch(/\[data-slot='bottom'\]\s*{\s*bottom:\s*0;\s*height:\s*28px;\s*background:\s*url\('\.\/art\/island-waves\.png'\) 0 0 \/ 444px 28px repeat-x/)
    expect(rules).toMatch(/left:\s*calc\(var\(--header-gutter\) - 16px - 332px\);\s*bottom:\s*28px[^}]*island-shore-left\.png'\) 0 0 \/ 332px 1400px no-repeat/)
    expect(rules).toMatch(/left:\s*calc\(100% - var\(--header-gutter\) \+ 16px\);\s*bottom:\s*28px[^}]*island-shore-right\.png'\) 0 0 \/ 352px 1400px no-repeat/)
  })

  it('no skin sets the ledge shift (D34, 57.5): Ikigai’s taller strip stands behind the header, so everything under the header starts where it does in every other skin', () => {
    expect(css).not.toMatch(/--ledge-shift\s*:\s*(?!0)/)
    for (const skin of BUILT) expect(rulesFor(skin).join('\n'), skin).not.toMatch(/--ledge-shift/)
  })

  it('Lotus draws no picture: no background image under its key, and the ground is the plain paper of its role', () => {
    const rules = rulesFor('exzed-1l').join('\n')

    expect(rules).not.toMatch(/url\(/)
    expect(rules).not.toMatch(/\[data-slot='window'\]/)
  })

  it('Lotus’s window ends 44px above the bottom of the screen, which the status line fills; the other skins keep 24px', () => {
    expect(css).toMatch(/html\[data-theme='exzed-1l'\]\s*{\s*--stage-bottom:\s*44px;\s*}/)
    for (const skin of ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e']) expect(rulesFor(skin).join('\n'), skin).not.toMatch(/--stage-bottom/)
  })

  it('Lotus’s status line is text in the bottom slot: `0 OK, 0:1`, then a 16px gap and an inverse K, 12px up, from the window’s left edge, in 16px type', () => {
    const rules = rulesFor('exzed-1l').join('\n')

    expect(rules).toMatch(/\[data-slot='bottom'\]\s*{\s*bottom:\s*0;\s*height:\s*44px;\s*}/)
    expect(rules).toMatch(/\[data-slot='bottom'\]::before\s*{[^}]*content:\s*'0 OK, 0:1';[^}]*left:\s*var\(--header-gutter\);[^}]*bottom:\s*12px;[^}]*font-size:\s*16px;[^}]*line-height:\s*16px;/)
    expect(rules).toMatch(/\[data-slot='bottom'\]::after\s*{[^}]*content:\s*'K';[^}]*left:\s*calc\(var\(--header-gutter\) \+ 160px\);[^}]*bottom:\s*12px;[^}]*background:\s*var\(--zx-ink\);[^}]*color:\s*var\(--zx-paper\)/)
    // The text is the Spectrum's own report line, not copy: no word of it is translated, and none of it is in the DOM (the backdrop is aria-hidden besides).
    expect(css.match(/content:\s*'0 OK, 0:1'/g)).toHaveLength(1)
  })

  it('the Spectrum border: the stripes tile at its own size behind the app, only on a screen wider than the app (2560px), and nothing of it in a skin’s own rules', () => {
    expect(atFull(css)).toMatch(/@media \(min-width: 2561px\)\s*{\s*html\.theme-exzed \.q-backdrop\s*{\s*background-image:\s*url\('\.\/art\/border-stripes\.png'\);\s*background-size:\s*8px 1440px;\s*background-repeat:\s*repeat;/)
    // The ground under it is the stage's own colour (plain black in the dark skins), so no picture means a plain ground.
    expect(css).toMatch(/html\.theme-exzed \.q-backdrop\s*{\s*background-color:\s*var\(--zx-stage\);[^}]*}/)
    for (const skin of BUILT) expect(rulesFor(skin).join('\n'), skin).not.toMatch(/border-stripes/)
  })

  it('the bridge tiles (50.14) close the gap between the side art and the app’s box edge: repeat-x, 28px up, flush against the side art’s outer edge, in the bottom slot (under the side art, over the stars), only on a screen wide enough to have a gap', () => {
    const xen = rulesFor('exzed-1c').join('\n')
    const ikigai = rulesFor('exzed-1e').join('\n')

    for (const [rules, side, w, h, art] of [[xen, 'left', 244, 30, 'space-ground'], [xen, 'right', 244, 30, 'space-ground'], [ikigai, 'left', 96, 132, 'island-sea-left'], [ikigai, 'right', 96, 132, 'island-sea-right']] as const) {
      const pattern = new RegExp(`url\\('\\./art/${art}\\.png'\\) ${side === 'left' ? 'right' : 'left'} bottom / ${w}px ${h}px repeat-x`)
      expect(rules, `${art}: ${w}x${h}, repeat-x, anchored against the side art`).toMatch(pattern)
    }
    expect(css).toMatch(/@media \(min-width: 2165px\)/)
    expect(css).toMatch(/@media \(min-width: 2184px\)/)
    expect(xen).toMatch(/\[data-slot='bottom'\]::before/)
    expect(ikigai).toMatch(/\[data-slot='bottom'\]::after/)
    expect(xen + ikigai).toMatch(/bottom:\s*28px/)
  })

  it('Lotus has no border: the paper runs to the screen’s edges, the stripes never drawn, setting or no setting; the other skins’ stripes go plain with it off (`data-border="off"` on <html>, set by 50.7)', () => {
    expect(css).not.toMatch(/html\[data-theme='exzed-1l'\] \.q-backdrop\s*{[^}]*#ffffff/)
    expect(css).toMatch(/html\[data-theme='exzed-1l'\] \.q-backdrop\s*{\s*background-image:\s*none;\s*}/)
    expect(css).toMatch(/html\.theme-exzed\[data-border='off'\] \.q-backdrop\s*{\s*background-image:\s*none;\s*}/)
    // Lotus's rule comes after the picture's, so the stripes are never lost to it.
    expect(css.indexOf("html[data-theme='exzed-1l'] .q-backdrop {")).toBeGreaterThan(css.indexOf('border-stripes.png'))
  })

  it('the app’s box is opaque over the border: the ground slot paints the stage’s colour under its picture', () => {
    expect(css).toMatch(/html\.theme-exzed \.q-backdrop > \[data-slot='window'\]\s*{\s*background-color:\s*var\(--zx-stage\);\s*}/)
    // After every skin's rule, whose `background` shorthand would otherwise reset it to transparent.
    expect(css.lastIndexOf("[data-slot='window'] {\n  background-color: var(--zx-stage);")).toBeGreaterThan(css.lastIndexOf("html[data-theme='exzed-1l']"))
  })

  it('the picker’s bottom scene: a mask of the desk or the landscape at 3 screen px to an art pixel, filled with the skin’s progress colour, in no skin’s rules', () => {
    // 553x135 and 583x122 art pixels, times 3.
    expect(css).toMatch(/\.q-scene-art\[data-scene='desk'\]\s*{[^}]*height:\s*405px;/)
    expect(css).toMatch(/\.q-scene-art\[data-scene='landscape'\]\s*{[^}]*height:\s*366px;/)
    expect(css).toMatch(/\.q-scene-art\[data-scene='desk'\]::before\s*{[^}]*width:\s*1659px;[^}]*height:\s*405px;[^}]*background:\s*var\(--zx-prog-dim\);[^}]*mask:\s*url\('\.\/art\/80s-desk\.png'\) 0 0 \/ 100% 100% no-repeat;/)
    expect(css).toMatch(/\.q-scene-art\[data-scene='landscape'\]::before\s*{[^}]*width:\s*1749px;[^}]*height:\s*366px;[^}]*background:\s*var\(--zx-prog-dim\);[^}]*mask:\s*url\('\.\/art\/fantasy-landscape\.png'\) 0 0 \/ 100% 100% no-repeat;/)
    expect(css).toMatch(/-webkit-mask:\s*url\('\.\/art\/80s-desk\.png'\)/)
    // The desk's edge line runs the full width, 18px up and 9px high; the landscape has none.
    expect(css).toMatch(/\.q-scene-art\[data-scene='desk'\]::after\s*{[^}]*left:\s*0;[^}]*right:\s*0;[^}]*bottom:\s*18px;[^}]*height:\s*9px;[^}]*background:\s*var\(--zx-prog-dim\);/)
    expect(css).not.toMatch(/\.q-scene-art\[data-scene='landscape'\]::after/)
    for (const skin of BUILT) expect(rulesFor(skin).join('\n'), skin).not.toMatch(/80s-desk|fantasy-landscape/)
  })

  it('the category banners: each is a mask filled with the skin’s progress colour at two screen px to an art pixel, named by one rule per file and asked for by no skin’s rules', () => {
    const files = [...new Set(Object.values(CATEGORY_BANNERS).flatMap((set) => [set.header.file, set.tile.file]))]

    expect(files).toHaveLength(13)
    for (const file of files) {
      expect(css, file).toMatch(new RegExp(`\\.q-catbanner\\[data-art='${file}'\\]\\s*{\\s*-webkit-mask:\\s*url\\('\\./art/${file}\\.png'\\) var\\(--banner-x\\) 100% / var\\(--banner-w\\) var\\(--banner-h\\) no-repeat;\\s*mask:\\s*url\\('\\./art/${file}\\.png'\\) var\\(--banner-x\\) 100% / var\\(--banner-w\\) var\\(--banner-h\\) no-repeat;`))
    }
    expect(css).toMatch(/\.q-catbanner\s*{\s*--banner-x:\s*100%;\s*background:\s*var\(--zx-prog-dim\);\s*image-rendering:\s*pixelated;/)
    for (const skin of BUILT) expect(rulesFor(skin).join('\n'), skin).not.toMatch(/\.q-catbanner|movies|tv-series|pro-wrestling/)
  })

  it('the list header’s banner: 24px from the header’s right edge, on its bottom, never wider than the header less 24px, in a clip box over the whole header', () => {
    expect(css).toMatch(/\.q-list-head > \.q-catbanner-clip\s*{\s*position:\s*absolute;\s*inset:\s*0;\s*overflow:\s*hidden;/)
    expect(css).toMatch(/\.q-catbanner\[data-where='header'\]\s*{\s*position:\s*absolute;\s*right:\s*24px;\s*bottom:\s*0;\s*width:\s*var\(--banner-w\);\s*height:\s*var\(--banner-h\);\s*max-width:\s*calc\(100% - 24px\);/)
  })

  it('a finished list’s banner holds the bands’ drawing at the art’s size on the mask’s corner (right, bottom), so the mask cuts it and a narrow header crops it from the left, as the mask is cropped (57.11c, D64)', () => {
    expect(css).toMatch(/\.q-catbanner\[data-where='header'\] \.q-catbanner-bands\s*{\s*position:\s*absolute;\s*right:\s*0;\s*bottom:\s*0;\s*display:\s*block;\s*}/)
  })

  it('a tile’s banner fills the tile; on hover the tile is the accent and the art is its ink', () => {
    expect(css).toMatch(/\.q-catbanner\[data-where='tile'\]\s*{\s*position:\s*absolute;\s*inset:\s*0;\s*}/)
    expect(drawnUnderExzed('.q-tile:hover', 'background'), '.q-tile:hover background').toBe('var(--zx-acc)')
    expect(drawnUnderExzed('.q-tile:hover', 'border-color'), '.q-tile:hover border-color').toBe('var(--zx-acc)')
    expect(drawnUnderExzed('.q-tile:hover', 'color'), '.q-tile:hover color').toBe('var(--zx-acc-ink)')
    expect(css).toMatch(/\.q-tile:hover \.q-catbanner\s*{\s*background:\s*var\(--zx-acc-ink\);\s*}/)
  })

  it('the vault door: a mask of the file at 3 screen px to an art pixel (306x300), in the progress colour, 16px above the words, in no skin’s rules', () => {
    expect(css).toMatch(/\.q-vb-door\s*{\s*flex:\s*none;\s*display:\s*block;\s*width:\s*306px;\s*height:\s*300px;\s*background:\s*var\(--zx-prog-dim\);\s*-webkit-mask:\s*url\('\.\/art\/vault-door\.png'\) 0 0 \/ 306px 300px no-repeat;\s*mask:\s*url\('\.\/art\/vault-door\.png'\) 0 0 \/ 306px 300px no-repeat;\s*image-rendering:\s*pixelated;/)
    expect(css).toMatch(/\.q-vb-empty\s*{\s*gap:\s*16px;\s*}/)
    for (const skin of BUILT) expect(rulesFor(skin).join('\n'), skin).not.toMatch(/vault-door|q-vb/)
  })

  it('the build never inlines a picture of the art folder into the stylesheet (a data URI every Quantum user would download): the banners are 1 to 3 KB, under Vite’s 4 KB default', () => {
    const config = readFileSync(join(import.meta.dirname, '../../../vite.config.ts'), 'utf8')

    expect(config).toMatch(/assetsInlineLimit:\s*\(file\)\s*=>\s*\(file\.includes\('\/styles\/theme\/art\/'\)[^?]*\?\s*false\s*:\s*undefined\)/)
  })

  it('the layers stand in design’s order: the ground, the stripes over it, the strip under the header over them', () => {
    const z = (slot: string) => Number(new RegExp(`\\[data-slot='${slot}'\\][^{]*{[^}]*z-index:\\s*(\\d+)`).exec(css)?.[1])

    expect(z('window')).toBeLessThan(z('sides'))
    expect(z('sides')).toBeLessThan(z('header'))
  })

  it('nothing here is Quantum’s: every rule is under the eX-Zed class or an eX-Zed skin key', () => {
    const selectors = [...css.matchAll(/(^|})\s*([^{}@]+){/g)].map((match) => match[2]!.trim())

    for (const selector of selectors) expect(selector, selector).toMatch(/^html(\.theme-exzed|\[data-theme='exzed-1[dabcel]'\])/)
  })
})

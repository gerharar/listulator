import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { decodePng, type Pixels } from './pngPixels.js'

/**
 * eX-Zed's skin art (Phase 50, X-006), in both engines. 50.1 Lode (`exzed-1d`): the brick wall behind the window and the cornice under the header. 50.2 Focal
 * (`exzed-1a`) and Glemt (`exzed-1b`): a stone wall (Focal’s 1448 by 1086 since D73, Glemt’s 2004 by 1542, repeated), the 16px dither fade under the header and, over the wall and under the window,
 * its rings and the fade, one long four-band diagonal on each side (`side-stripes`, 2304px square, at 1:1: the left one comes out from under the window 128px in and runs
 * down and left, the right one from 200px inside the window's right edge and runs up and right; the app's box clips both). The art covers the app's screen, which stops
 * growing at 2560px and is centred. Read as pixels, not as styles: each skin's picture is composited here from its own PNG files at the places design gives, and the
 * ground beside the window, the strips under the header and the stripes' own pixels in a screenshot must equal it, device pixel by device pixel. Only the active skin's
 * files are requested; Quantum requests none.
 */
const ART = new URL('../src/styles/theme/art/', import.meta.url).pathname
const png = (name: string) => decodePng(readFileSync(`${ART}${name}.png`))

type Colour = [number, number, number]

/** One picture at a place: its top left on the page, whether it repeats along each axis, and the box that clips it. */
interface Layer {
  image: Pixels
  x: number
  y: number
  repeatX: boolean
  repeatY: boolean
  clip: { left: number; top: number; right: number; bottom: number }
  /** CSS px to a pixel of the file: 1 unless X-057 makes the art pixel another number of screen pixels. */
  scale?: number
}

/**
 * The layer's pixel at a screen pixel (its centre, in screen pixels) as `[r, g, b, alpha]`, or `null` where it is not drawn. A picture's corner is on a whole
 * screen pixel, as the engine puts it.
 */
function sample(layer: Layer, rx: number, ry: number, ratio: number): [number, number, number, number] | null {
  const { image, clip } = layer
  if (rx < clip.left * ratio || rx >= clip.right * ratio || ry < clip.top * ratio || ry >= clip.bottom * ratio) return null
  const size = (layer.scale ?? 1) * ratio
  let u = Math.floor((rx - Math.round(layer.x * ratio)) / size)
  let v = Math.floor((ry - Math.round(layer.y * ratio)) / size)
  if (layer.repeatX) u = ((u % image.width) + image.width) % image.width
  if (layer.repeatY) v = ((v % image.height) + image.height) % image.height
  if (u < 0 || u >= image.width || v < 0 || v >= image.height) return null
  const at = (v * image.width + u) * 4

  return [image.data[at]!, image.data[at + 1]!, image.data[at + 2]!, image.data[at + 3]!]
}

/** What the page shows at a position: the layers from the bottom up, each over what is under it, on the stage's black. */
function expectedAt(layers: readonly Layer[], rx: number, ry: number, ratio: number, ground: Colour = [0, 0, 0]): { colour: Colour; touchedBy: Set<Layer> } {
  let colour: Colour = ground
  const touchedBy = new Set<Layer>()
  for (const layer of layers) {
    const pixel = sample(layer, rx, ry, ratio)
    if (!pixel || pixel[3] === 0) continue
    touchedBy.add(layer)
    const alpha = pixel[3] / 255
    colour = [0, 1, 2].map((channel) => Math.round(pixel[channel]! * alpha + colour[channel]! * (1 - alpha))) as Colour
  }

  return { colour, touchedBy }
}

async function boot(page: Page, stored: Record<string, string>, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', ...stored }))
}

async function open(page: Page, art = true) {
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  if (!art) return
  // The pictures are CSS backgrounds: wait for the ground's to be decoded before a screenshot reads it.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const slot = document.querySelector('.q-backdrop > [data-slot="window"]')
        const url = slot ? /url\("?([^")]+)"?\)/.exec(getComputedStyle(slot).backgroundImage)?.[1] : undefined
        if (!url) return 0
        const image = new Image()
        image.src = url
        await image.decode().catch(() => undefined)
        return image.naturalWidth
      }),
    )
    .toBeGreaterThan(0)
}

/**
 * How many screen pixels of `clip` (page coordinates) differ from the expected picture, and which layers the clip really shows. A screenshot has `devicePixelRatio`
 * screen pixels to a CSS pixel (WebKit's runs at 2), and the art is drawn pixelated.
 */
async function compare(page: Page, layers: readonly Layer[], clip: { x: number; y: number; width: number; height: number }, ground: Colour = [0, 0, 0], near = false) {
  const ratio = await page.evaluate(() => window.devicePixelRatio)
  const seen = decodePng(await page.screenshot({ clip }))
  expect([seen.width, seen.height], 'the screenshot is the clip at the device ratio').toEqual([clip.width * ratio, clip.height * ratio])
  // Not the last column or the first row at a fractional scale: there WebKit's screenshot draws the clip's own edge a pixel out, wherever the clip is.
  const [columns, firstRow] = Number.isInteger(ratio) ? [seen.width, 0] : [seen.width - 1, 1]
  const shown = new Set<Layer>()
  /** How many of the screenshot's pixels are not those of `drawn`. */
  const mismatches = (drawn: readonly Layer[]) => {
    let count = 0
    for (let y = firstRow; y < seen.height; y++) {
      for (let x = 0; x < columns; x++) {
        const { colour, touchedBy } = expectedAt(drawn, clip.x * ratio + x + 0.5, clip.y * ratio + y + 0.5, ratio, ground)
        if (drawn === layers) touchedBy.forEach((layer) => shown.add(layer))
        const at = (y * seen.width + x) * 4
        if (seen.data[at] !== colour[0] || seen.data[at + 1] !== colour[1] || seen.data[at + 2] !== colour[2]) count++
      }
    }

    return count
  }
  let different = mismatches(layers)
  // `near`, at a fractional scale: an engine may place a picture a screen pixel off and half-shade its edge rows. So each picture (all its copies together) may
  // settle one screen pixel from its place, and then up to 3% of the clip may differ. A picture of the wrong size differs in far more of it; at a whole scale
  // nothing may differ.
  const allowed = 0.03 * seen.width * seen.height
  if (near && !Number.isInteger(ratio) && different > 0) {
    let drawn = layers
    for (const image of new Set(layers.map((layer) => layer.image))) {
      // Once within the allowance the verdict cannot change, as the search only lowers the count; each try is a pass over every pixel (BL-282).
      if (different <= allowed) break
      let best = drawn
      for (const dx of [-1, 0, 1]) {
        for (const dy of [-1, 0, 1]) {
          const moved = drawn.map((layer) => (layer.image === image ? { ...layer, x: layer.x + dx / ratio, y: layer.y + dy / ratio } : layer))
          const count = mismatches(moved)
          if (count < different) [different, best] = [count, moved]
        }
      }
      drawn = best
    }
    if (different <= allowed) different = 0
  }

  return { different, shown }
}

/** The widest stretch of the header bar with neither wordmark nor button on it, where the strip behind it can be read. */
async function freeStretch(page: Page) {
  return page.evaluate(() => {
    const bar = document.querySelector('.q-appheader')!
    const used = [...bar.querySelectorAll('*')]
      .filter((el) => el.children.length === 0 || el.matches('button, a, img, svg'))
      .map((el) => el.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0)
      .sort((a, b) => a.left - b.left)
    let best = { left: 0, width: 0 }
    let from = bar.getBoundingClientRect().left
    for (const rect of [...used, { left: bar.getBoundingClientRect().right } as DOMRect]) {
      if (rect.left - from > best.width) best = { left: from, width: rect.left - from }
      from = Math.max(from, (rect as DOMRect).right ?? from)
    }

    return best
  })
}

const SCREENS = [[1440, 900], [2560, 1600], [3440, 1440]] as const

/** Where the app's box and the window are on this page. */
const places = (page: Page, width: number, height: number) =>
  page.evaluate(
    ([w, h]) => {
      const layer = document.querySelector('.q-layer')!.getBoundingClientRect()
      const boxWidth = Math.min(w!, 2560)

      return { boxLeft: (w! - boxWidth) / 2, boxWidth, height: h!, layerLeft: layer.left, layerRight: layer.right }
    },
    [width, height],
  )

for (const [width, height] of SCREENS) {
  test(`Lode at ${width}x${height}: the ground beside the window is the brick wall, and the cornice runs under the header, pixel for pixel`, async ({ page }) => {
    await boot(page, { theme: 'exzed', exzedSkin: 'exzed-1d' }, width, height)
    await open(page)
    const at = await places(page, width, height)
    const box = { left: at.boxLeft, top: 0, right: at.boxLeft + at.boxWidth, bottom: height }
    const wall: Layer = { image: png('red-bricks-wall'), x: at.boxLeft, y: 0, repeatX: true, repeatY: true, clip: box }
    const cornice: Layer = { image: png('red-bricks-cornice'), x: at.boxLeft, y: 64, repeatX: true, repeatY: false, clip: { ...box, top: 64, bottom: 80 } }
    const layers = [wall, cornice]
    const right = at.boxLeft + at.boxWidth

    // One whole tile high of ground in the gap left of the window (its ring starts 84px from the app's edge at 1440) and again at the app's right edge, where a tile that
    // is a pixel too wide or too narrow has drifted: clear of the header and the cornice. The cornice: three tiles of it at each end of the strip.
    expect((await compare(page, layers, { x: at.boxLeft, y: 100, width: 60, height: 84 })).different, 'wall pixels at the left edge').toBe(0)
    expect((await compare(page, layers, { x: right - 60, y: 100, width: 60, height: 84 })).different, 'wall pixels at the right edge').toBe(0)
    expect((await compare(page, layers, { x: at.boxLeft, y: 64, width: 192, height: 16 })).different, 'cornice pixels at the left end').toBe(0)
    expect((await compare(page, layers, { x: right - 192, y: 64, width: 192, height: 16 })).different, 'cornice pixels at the right end').toBe(0)
  })
}

for (const [skin, key, wallName, separatorName] of [
  ['Focal', 'exzed-1a', 'blue-stones-wall', 'blue-stones-separator'],
  ['Glemt', 'exzed-1b', 'grey-stones-wall', 'grey-stones-separator'],
] as const) {
  for (const [width, height] of SCREENS) {
    test(`${skin} at ${width}x${height}: the stone wall, the stripes running right across behind the window and the dither fade under the header, pixel for pixel`, async ({ page }) => {
      await boot(page, { theme: 'exzed', exzedSkin: key }, width, height)
      await open(page)
      const at = await places(page, width, height)
      const box = { left: at.boxLeft, top: 0, right: at.boxLeft + at.boxWidth, bottom: height }
      const stripes = png('side-stripes')
      // X-057: a stone is one screen pixel up to 200%, so on a 2x screen the wall is half the size it was.
      const stone = 1 / (await page.evaluate(() => window.devicePixelRatio))
      const wall: Layer = { image: png(wallName), x: at.boxLeft, y: 0, repeatX: true, repeatY: true, clip: box, scale: stone }
      // The window's border box is where the stripes are tied: the left one 128px inside its left edge, its bottom 1824px below the screen's; the right one 200px inside its right
      // edge, its top 1860px above the screen's.
      const left: Layer = { image: stripes, x: at.layerLeft + 128 - 2304, y: height + 1824 - 2304, repeatX: false, repeatY: false, clip: box }
      const right: Layer = { image: stripes, x: at.layerRight - 200, y: -1860, repeatX: false, repeatY: false, clip: box }
      const fade: Layer = { image: png(separatorName), x: at.boxLeft, y: 64, repeatX: true, repeatY: false, clip: { ...box, top: 64, bottom: 80 } }
      // X-056 item 3: a second copy of each carries it on, 2208px along its own line, under the first.
      const leftOn: Layer = { ...left, x: left.x + 2208, y: left.y - 2208 }
      const rightOn: Layer = { ...right, x: right.x - 2208, y: right.y + 2208 }
      const layers = [wall, leftOn, rightOn, left, right, fade]
      const edge = at.boxLeft + at.boxWidth

      // The ground in the gap left of the window (a ring and 4px clear of it), down to the screen's bottom end where the left stripe runs out, and the gap right of it,
      // at the top where the right one does: each must show its own stripe, or the position is not being tested.
      const top = Math.max(100, height - 700)
      const gapLeft = { x: at.boxLeft, y: top, width: Math.min(at.layerLeft - 16 - at.boxLeft, 300), height: height - 40 - top }
      const gapRight = { x: Math.max(at.layerRight + 16, edge - 300), y: 100, width: Math.min(edge - at.layerRight - 16, 300), height: 700 }
      const seenLeft = await compare(page, layers, gapLeft)
      const seenRight = await compare(page, layers, gapRight)
      expect(seenLeft.different, 'pixels at the left of the window that differ').toBe(0)
      expect(seenLeft.shown.has(left), 'the left stripe is in the left clip').toBe(true)
      expect(seenRight.different, 'pixels at the right of the window that differ').toBe(0)
      expect(seenRight.shown.has(right), 'the right stripe is in the right clip').toBe(true)

      // What the window used to cover up: the left stripe goes on up between the header and the window, the right one down under the window.
      const across = { x: at.layerLeft, width: at.layerRight - at.layerLeft }
      const above = await compare(page, layers, { ...across, y: 82, height: 12 })
      const below = await compare(page, layers, { ...across, y: height - 10, height: 10 })
      expect(above.different, 'pixels above the window that differ').toBe(0)
      expect(above.shown.has(leftOn), 'the left stripe goes on above the window').toBe(true)
      expect(below.different, 'pixels below the window that differ').toBe(0)
      expect(below.shown.has(rightOn), 'the right stripe goes on below the window').toBe(true)

      // The dither fade: 16px high under the header, over the wall (and over a stripe where one crosses it, at the right).
      expect((await compare(page, layers, { x: at.boxLeft, y: 64, width: 192, height: 16 })).different, 'fade pixels at the left end').toBe(0)
      expect((await compare(page, layers, { x: edge - 192, y: 64, width: 192, height: 16 })).different, 'fade pixels at the right end').toBe(0)
    })
  }
}

for (const [width, height] of SCREENS) {
  test(`Xen at ${width}x${height}: the star field, the ground strip and the outpost columns on it, pixel for pixel`, async ({ page }) => {
    await boot(page, { theme: 'exzed', exzedSkin: 'exzed-1c' }, width, height)
    await open(page)
    const at = await places(page, width, height)
    const box = { left: at.boxLeft, top: 0, right: at.boxLeft + at.boxWidth, bottom: height }
    const columns = png('space-left')
    const stars: Layer = { image: png('star-tile'), x: at.boxLeft, y: 0, repeatX: true, repeatY: true, clip: box }
    const strip: Layer = { image: png('space-parapet'), x: at.boxLeft, y: height - 28, repeatX: true, repeatY: false, clip: { ...box, top: height - 28 } }
    // The two columns stand on the strip (28px up, at 1:1) with their inner edges 16px from the window's border box: the left one ends 16px left of it, the right one starts
    // 16px right of it. They are over the star field and under the window.
    const left: Layer = { image: columns, x: at.layerLeft - 16 - 320, y: height - 28 - 1400, repeatX: false, repeatY: false, clip: box }
    const right: Layer = { image: png('space-right'), x: at.layerRight + 16, y: height - 28 - 1400, repeatX: false, repeatY: false, clip: box }
    // The bridge tiles (50.14): the rubble ground, 244x30 (X-061), repeated from the outer edge of each outpost out to the app's box edge, 28px up, over the stars, under the outposts.
    const bridgeLeft: Layer = { image: png('space-ground'), x: at.layerLeft - 16 - 320 - 244, y: height - 28 - 30, repeatX: true, repeatY: false, clip: { left: at.boxLeft, top: height - 28 - 30, right: at.layerLeft - 16 - 320, bottom: height - 28 } }
    const bridgeRight: Layer = { image: png('space-ground'), x: at.layerRight + 16 + 320, y: height - 28 - 30, repeatX: true, repeatY: false, clip: { left: at.layerRight + 16 + 320, top: height - 28 - 30, right: at.boxLeft + at.boxWidth, bottom: height - 28 } }
    const layers = [stars, strip, bridgeLeft, bridgeRight, left, right]
    const edge = at.boxLeft + at.boxWidth

    // The ground left of the window (clear of its ring), from the screen's bottom up through the strip and the column's foot; and again from near the top, where on a tall
    // screen the column's head is (it is 1400px high and stands on the bottom: a taller screen shows more sky above it, never more column). Then the same on the right,
    // out at the app's edge where a star tile that is a pixel off has drifted.
    const bottom = Math.max(100, height - 800)
    const gap = (x: number, w: number, y: number, h: number) => ({ x, y, width: w, height: h })
    const clips = [
      ['left, bottom', gap(at.boxLeft, Math.min(at.layerLeft - 16 - at.boxLeft, 300), bottom, height - bottom), left],
      ['left, top', gap(at.boxLeft, Math.min(at.layerLeft - 16 - at.boxLeft, 300), 100, 300), left],
      ['right, bottom', gap(Math.max(at.layerRight + 16, edge - 300), Math.min(edge - at.layerRight - 16, 300), bottom, height - bottom), right],
      ['right, top', gap(Math.max(at.layerRight + 16, edge - 300), Math.min(edge - at.layerRight - 16, 300), 100, 300), right],
    ] as const
    for (const [name, clip, column] of clips) {
      const seen = await compare(page, layers, clip)
      expect(seen.different, `pixels that differ, ${name}`).toBe(0)
      // Where there is a gap between the outpost and the box's edge (a screen wider than 2292px) the ground is drawn in it; where there is none, nothing of it is.
      const bridge = name.startsWith('left') ? bridgeLeft : bridgeRight
      if (name.endsWith('bottom')) expect(seen.shown.has(bridge), `the ${name} bridge ground is drawn exactly where there is a gap`).toBe(width >= 2560)
      if (name.endsWith('bottom')) {
        expect(seen.shown.has(column), `the column is in the ${name} clip`).toBe(true)
        expect(seen.shown.has(strip), `the strip is in the ${name} clip`).toBe(true)
      }
    }
  })
}

test('Xen: the strip is 28px high at the bottom of the app’s box, the columns’ box is the whole box, there is no strip under the header, and the window has not moved', async ({ page }) => {
  await boot(page, { theme: 'exzed', exzedSkin: 'exzed-1c' }, 3440, 1440)
  await open(page)
  const seen = await page.evaluate(() => {
    const box = (slot: string) => document.querySelector(`.q-backdrop > [data-slot="${slot}"]`)!.getBoundingClientRect().toJSON()
    const sides = document.querySelector('.q-backdrop > [data-slot="sides"]')!

    return {
      window: box('window'),
      bottom: box('bottom'),
      header: box('header'),
      sides: box('sides'),
      overflow: getComputedStyle(sides).overflow,
      children: sides.childNodes.length,
      layout: [document.querySelector('.q-appheader')!.getBoundingClientRect().height, document.querySelector('.q-layer')!.getBoundingClientRect().top],
    }
  })

  expect([seen.window.left, seen.window.top, seen.window.width, seen.window.height]).toEqual([440, 0, 2560, 1440])
  expect([seen.bottom.left, seen.bottom.top, seen.bottom.width, seen.bottom.height]).toEqual([440, 1440 - 28, 2560, 28])
  expect(seen.header.height, 'no strip under the header').toBe(0)
  expect([seen.sides.left, seen.sides.top, seen.sides.width, seen.sides.height]).toEqual([440, 0, 2560, 1440])
  expect([seen.overflow, seen.children]).toEqual(['hidden', 0])
  expect(seen.layout).toEqual([64, 108])
})

test('Xen: the strip never covers what stands over it: where the window overlaps it the window’s own ground is what shows', async ({ page }) => {
  await boot(page, { theme: 'exzed', exzedSkin: 'exzed-1c' }, 1440, 900)
  await open(page)
  // The window ends 24px above the bottom of the screen and the strip is 28px high, so the window's last 4px lie over the strip (the board has the same): since D54 (57.3a) those 4px are its
  // own 4px `frame-hi` border. A pixel just inside the window's bottom edge must be the window's own, the border's colour, not the strip's picture.
  const layer = await page.evaluate(() => {
    const rect = document.querySelector('.q-layer')!.getBoundingClientRect()
    const colour = /rgba?\((\d+), (\d+), (\d+)/.exec(getComputedStyle(document.querySelector('.q-layer')!).borderBottomColor)!

    // A pixel where nothing but the window itself is (a button or a line of text may stand near its bottom edge): the first such place along the band, from 40px in.
    let x = Math.round(rect.left + 40)
    while (x < rect.right - 8 && document.elementFromPoint(x, 873) !== document.querySelector('.q-layer')) x += 4

    return { x, bottom: rect.bottom, colour: [Number(colour[1]), Number(colour[2]), Number(colour[3])] }
  })
  const strip = png('space-parapet')
  const y = 900 - 27
  const under = [0, 1, 2].map((channel) => strip.data[((y - (900 - 28)) * strip.width + (layer.x % strip.width)) * 4 + channel]!)
  expect(under, 'the strip’s own pixel there differs from the window’s border, or this proves nothing').not.toEqual(layer.colour)
  expect(layer.bottom, 'the window overlaps the strip').toBe(876)

  const seen = decodePng(await page.screenshot({ clip: { x: layer.x, y, width: 1, height: 1 } }))
  expect([seen.data[0], seen.data[1], seen.data[2]]).toEqual(layer.colour)
})

for (const [width, height] of SCREENS) {
  test(`Ikigai at ${width}x${height}: the stars, the hills-and-clouds, the waves and the castle and columns on them, pixel for pixel`, async ({ page }) => {
    await boot(page, { theme: 'exzed', exzedSkin: 'exzed-1e' }, width, height)
    await open(page)
    const at = await places(page, width, height)
    const box = { left: at.boxLeft, top: 0, right: at.boxLeft + at.boxWidth, bottom: height }
    // The header bar (black, 64px) is opaque, so no star shows above 64.
    const stars: Layer = { image: png('star-tile'), x: at.boxLeft, y: 0, repeatX: true, repeatY: true, clip: { ...box, top: 64 } }
    const waves: Layer = { image: png('island-waves'), x: at.boxLeft, y: height - 28, repeatX: true, repeatY: false, clip: { ...box, top: height - 28 } }
    // The castle ruin ends 16px left of the window's border box, the columns start 16px right of it, both 28px up, at 1:1 (the files are already scaled), over the stars.
    const castle: Layer = { image: png('island-shore-left'), x: at.layerLeft - 16 - 332, y: height - 28 - 1400, repeatX: false, repeatY: false, clip: box }
    const columns: Layer = { image: png('island-shore-right'), x: at.layerRight + 16, y: height - 28 - 1400, repeatX: false, repeatY: false, clip: box }
    // The strip is 40px at 40 to 80 (D34): its top 24px lie over the header bar's black, under the wordmark and the buttons, its lower 16px over the stage, where the other
    // skins' 16px strip is (64 to 80).
    const hills: Layer = { image: png('island-cornice'), x: at.boxLeft, y: 40, repeatX: true, repeatY: false, clip: { ...box, top: 40, bottom: 80 } }
    // The bridge tiles (50.14): the shores' sea (and on the right its sand), 96x132, repeated from the outer edge of each shore out to the app's box edge, 28px up, over the stars,
    // under the shores.
    const seaLeft: Layer = { image: png('island-sea-left'), x: at.layerLeft - 16 - 332 - 96, y: height - 28 - 132, repeatX: true, repeatY: false, clip: { left: at.boxLeft, top: height - 28 - 132, right: at.layerLeft - 16 - 332, bottom: height - 28 } }
    const seaRight: Layer = { image: png('island-sea-right'), x: at.layerRight + 16 + 352, y: height - 28 - 132, repeatX: true, repeatY: false, clip: { left: at.layerRight + 16 + 352, top: height - 28 - 132, right: at.boxLeft + at.boxWidth, bottom: height - 28 } }
    const layers = [stars, waves, seaLeft, seaRight, castle, columns, hills]
    const edge = at.boxLeft + at.boxWidth
    const bottom = Math.max(110, height - 800)
    const gapLeft = { x: at.boxLeft, width: Math.min(at.layerLeft - 16 - at.boxLeft, 300) }
    const gapRight = { x: Math.max(at.layerRight + 16, edge - 300), width: Math.min(edge - at.layerRight - 16, 300) }

    for (const [name, gap, layer] of [['left', gapLeft, castle], ['right', gapRight, columns]] as const) {
      const seen = await compare(page, layers, { ...gap, y: bottom, height: height - bottom })
      expect(seen.different, `pixels that differ, ${name}, from the bottom`).toBe(0)
      expect(seen.shown.has(layer), `the ${name} shore is in the clip`).toBe(true)
      expect(seen.shown.has(waves), `the waves are in the ${name} clip`).toBe(true)
      expect(seen.shown.has(name === 'left' ? seaLeft : seaRight), `the ${name} sea is drawn exactly where there is a gap`).toBe(width >= 2560)
      expect((await compare(page, layers, { ...gap, y: 110, height: 300 })).different, `pixels that differ, ${name}, near the top`).toBe(0)
    }
    // The hills-and-clouds: more than one 380px tile of them at each end of the strip, below the header bar (64 to 80)...
    expect((await compare(page, layers, { x: at.boxLeft, y: 64, width: 400, height: 16 })).different, 'hills at the left end').toBe(0)
    expect((await compare(page, layers, { x: edge - 400, y: 64, width: 400, height: 16 })).different, 'hills at the right end').toBe(0)
    // ...and the strip's top 24px behind the header: a stretch of the bar with neither wordmark nor button on it, the whole 40px of the strip.
    const free = await freeStretch(page)
    expect(free.width, 'the header has a stretch of at least 120px with nothing on it').toBeGreaterThanOrEqual(120)
    const stretch = { x: Math.ceil(free.left) + 4, width: Math.min(Math.floor(free.width) - 8, 380) }
    expect((await compare(page, layers, { ...stretch, y: 40, height: 40 })).different, 'the strip, whole, behind the header').toBe(0)
  })
}

test('Ikigai: the strip is behind the header’s words and buttons, and a hovered button is a solid block over it', async ({ page }) => {
  await boot(page, { theme: 'exzed', exzedSkin: 'exzed-1e' }, 1440, 900)
  await open(page)
  const button = page.locator('.q-appheader .q-icon-btn').first()
  await button.hover()
  const hover = await button.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    const strip = document.querySelector('.q-backdrop > [data-slot="header"]')!.getBoundingClientRect()

    return { left: rect.left, bottom: rect.bottom, top: rect.top, background: getComputedStyle(el).backgroundColor, strip: [strip.top, strip.bottom] }
  })
  expect(hover.strip, 'the strip is 40 to 80').toEqual([40, 80])
  expect(hover.top, 'the button reaches into the strip’s top 24px').toBeLessThan(64)
  const [r, g, b] = /(\d+), (\d+), (\d+)/.exec(hover.background)!.slice(1).map(Number)
  const seen = await shot(page, { x: Math.floor(hover.left), y: 40, width: 8, height: 24 })
  // The block's lower left corner, inside its border: the button's own colour, no hills through it.
  expect(seen.at(Math.floor(hover.left) + 4, Math.min(60, Math.floor(hover.bottom) - 4)), 'the hovered button’s fill over the strip').toEqual([r, g, b])
})

/** Where the header, the strip under it and every layer are, as the page has them. */
const tops = (page: Page) =>
  page.evaluate(() => ({
    header: document.querySelector('.q-appheader')!.getBoundingClientRect().height,
    strip: document.querySelector('.q-backdrop > [data-slot="header"]')!.getBoundingClientRect().toJSON(),
    layers: Array.from(document.querySelectorAll('.q-layer')).map((layer) => layer.getBoundingClientRect().top),
  }))

test('Ikigai: the header is as tall as in every skin and the window starts where it does there, over one layer and two, under a strip that ends at 80 and touches nothing', async ({ page }) => {
  await boot(page, { theme: 'exzed', exzedSkin: 'exzed-1e' }, 1440, 900)
  await open(page)

  // D34: the header bar is 64px; the strip is 40px at 40 to 80, its top 24px behind the bar; `ledge-shift` is 0, so the window is at 108, the covered layers' tops at 96 and
  // 136 and 176, as in Lode.
  const alone = await tops(page)
  expect([alone.header, alone.strip.top, alone.strip.height, alone.layers]).toEqual([64, 40, 40, [108]])

  await page.getByRole('button', { name: 'New List', exact: true }).first().click()
  await page.locator('.q-picker').waitFor()
  await expect.poll(async () => (await tops(page)).layers).toEqual([96, 136])

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.locator('.q-settings').waitFor()
  await expect.poll(async () => (await tops(page)).layers).toEqual([96, 136, 176])
  const stacked = await tops(page)
  expect(stacked.strip.top + stacked.strip.height, 'the strip ends above the first covered layer').toBeLessThanOrEqual(stacked.layers[0]!)
})

test('every skin has the same header, the same strip bottom and the same layer tops: switching skins moves nothing', async ({ page }) => {
  const seen: Record<string, unknown> = {}
  for (const skin of ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l']) {
    await boot(page, { theme: 'exzed', exzedSkin: skin }, 1440, 900)
    await open(page, false)
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.locator('.q-settings').waitFor()
    await expect.poll(async () => (await tops(page)).layers, skin).toEqual([96, 136])
    const { header, strip, layers } = await tops(page)
    // Xen and Lotus have no strip (height 0 or none); the others end at 80.
    seen[skin] = { header, layers, stripBottom: strip.height > 0 ? strip.top + strip.height : 80 }
  }
  expect(new Set(Object.values(seen).map((value) => JSON.stringify(value))).size, JSON.stringify(seen)).toBe(1)
})

/**
 * The layers' tops are read from the page as the shell renders, and the skin that sets the shift is written on `<html>` in an effect after that render, so a skin that
 * arrives that way leaves the layers where the last one put them (found in 50.4's spike). Written before the render now, at boot, on a switch of skin, on a switch of theme.
 */
test('Ikigai: the first render already has the window at 108, and a switch of skin or theme moves nothing', async ({ page }) => {
  await boot(page, { theme: 'exzed', exzedSkin: 'exzed-1e' }, 1440, 900)
  // The layer's own `top` the first time it is in the page: the value the shell computed while it rendered, before any later render could correct it (the layer has a
  // 300ms transition on `top`, so a corrected value would slide in from the stale one, 24px, at every start in Ikigai).
  await page.addInitScript(() => {
    const record = () => {
      const layer = document.querySelector<HTMLElement>('.q-layer')
      if (!layer) return
      Object.assign(window, { __firstTop: layer.style.top })
      observer.disconnect()
    }
    const observer = new MutationObserver(record)
    observer.observe(document, { childList: true, subtree: true })
  })
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  expect(await page.evaluate(() => (window as unknown as { __firstTop?: string }).__firstTop), 'the first top the layer had, 44 and no shift').toBe('44px')
  expect((await tops(page)).layers, 'at boot, with Ikigai stored').toEqual([108])

  // Ikigai to Lode and back, from Settings, without a reload: the window is where it was each time.
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.locator('.q-settings').waitFor()
  await expect.poll(async () => (await tops(page)).layers).toEqual([96, 136])
  await page.locator('.q-settings').getByRole('button', { name: 'Lode', exact: true }).click()
  await expect.poll(async () => (await tops(page)).layers, 'Lode').toEqual([96, 136])
  await page.locator('.q-settings').getByRole('button', { name: 'Ikigai', exact: true }).click()
  await expect.poll(async () => (await tops(page)).layers, 'Ikigai again').toEqual([96, 136])

  // Quantum to eX-Zed with Ikigai as its stored skin: the class goes on first, and the skin with it.
  await page.locator('.q-settings').getByRole('button', { name: 'Quantum', exact: true }).click()
  await page.locator('.q-settings').getByRole('button', { name: 'eX-Zed', exact: true }).click()
  await expect.poll(async () => (await tops(page)).layers, 'eX-Zed again, with Ikigai').toEqual([96, 136])
})

test('Ikigai: a list lays out exactly as in Lode (window, rows, scroll area, rail)', async ({ page }) => {
  const rows = Array.from({ length: 40 }, (_, n) => `  - { title: "Item ${String(n + 1).padStart(3, '0')}", minutes: 30, group: "Season ${Math.floor(n / 10) + 1}" }`)
  const title = `e2e ikigai list ${Date.now()}`
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: ${title}\ncategory: movie\nitems:\n${rows.join('\n')}\n` } })
  expect(made.status()).toBe(201)
  const id = (await made.json()).id as string

  try {
    const geometry = async (skin: string) => {
      await boot(page, { theme: 'exzed', exzedSkin: skin }, 1920, 900)
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: title }).click()
      await page.locator('.q-item').first().waitFor()
      await page.evaluate(() => document.fonts.ready)

      return page.evaluate(() => {
        const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
        const layer = rect('.q-layer')
        const body = rect('.q-layer-body')
        const rail = document.querySelector('.q-rail')?.getBoundingClientRect()
        const rowsShown = [...document.querySelectorAll('.q-item')].map((row) => row.getBoundingClientRect()).filter((row) => row.bottom > body.top && row.top < body.bottom)

        return {
          layerTop: layer.top,
          layerBottom: layer.bottom,
          bodyTop: body.top - layer.top,
          bodyHeight: body.height,
          firstRow: rect('.q-item').top - layer.top,
          railTop: rail ? rail.top - layer.top : null,
          railHeight: rail ? rail.height : null,
          // A row the scroll area clips at its bottom edge, or one that sits over its top edge.
          clipped: rowsShown.filter((row) => row.top < body.top - 0.5 || row.bottom > body.bottom + 0.5).length,
        }
      })
    }

    const lode = await geometry('exzed-1d')
    const ikigai = await geometry('exzed-1e')

    expect(ikigai, 'the same boxes in both skins').toEqual(lode)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

/** A screenshot's pixels by CSS position: `at(x, y)` is the colour of the CSS pixel, which is `ratio` device pixels square (the art and the type are pixelated). */
async function shot(page: Page, clip: { x: number; y: number; width: number; height: number }) {
  const ratio = await page.evaluate(() => window.devicePixelRatio)
  const seen = decodePng(await page.screenshot({ clip }))
  const at = (x: number, y: number): Colour => {
    const i = ((Math.floor((y - clip.y) * ratio) + Math.floor(ratio / 2)) * seen.width + Math.floor((x - clip.x) * ratio) + Math.floor(ratio / 2)) * 4

    return [seen.data[i]!, seen.data[i + 1]!, seen.data[i + 2]!]
  }

  return { at, ratio }
}

const same = (a: Colour, b: Colour) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2]
const PAPER: Colour = [215, 215, 215]
const INK: Colour = [0, 0, 0]

for (const [width, height] of SCREENS) {
  test(`Lotus at ${width}x${height}: plain paper beside the window, the status line in its place, and the window ends 44px above the bottom`, async ({ page }) => {
    await boot(page, { theme: 'exzed', exzedSkin: 'exzed-1l' }, width, height)
    await open(page, false)
    const at = await places(page, width, height)
    const edge = at.boxLeft + at.boxWidth

    // No art: the ground is the paper of the skin (normal white, #d7d7d7) at the left and at the right of the window, from under the strip to the bottom of the screen.
    const gapLeft = { x: at.boxLeft, y: 100, width: Math.min(at.layerLeft - 16 - at.boxLeft, 300), height: height - 100 }
    const gapRight = { x: Math.max(at.layerRight + 16, edge - 300), y: 100, width: Math.min(edge - at.layerRight - 16, 300), height: height - 100 }
    expect((await compare(page, [], gapLeft, PAPER)).different, 'ground pixels that are not plain paper, left').toBe(0)
    expect((await compare(page, [], gapRight, PAPER)).different, 'ground pixels that are not plain paper, right').toBe(0)

    // The status line: 16px high, its top at 28px above the bottom (12px up from it), its left at the window's left edge. The text is 9 characters of 16px, then a 16px gap
    // and the K in a 16px cell of ink: its left edge at the window's left edge + 160.
    const lineTop = height - 28
    const view = await shot(page, { x: at.layerLeft - 8, y: lineTop - 8, width: 200, height: 32 })
    const row = (y: number, from: number, to: number) => Array.from({ length: to - from }, (_, n) => view.at(from + n, y))
    const column = (x: number, from: number, to: number) => Array.from({ length: to - from }, (_, n) => view.at(x, from + n))
    const kLeft = at.layerLeft + 160
    expect(column(kLeft - 1, lineTop, lineTop + 16).every((pixel) => same(pixel, PAPER)), 'paper just left of the K').toBe(true)
    expect(column(kLeft + 16, lineTop, lineTop + 16).every((pixel) => same(pixel, PAPER)), 'paper just right of the K').toBe(true)
    expect(row(lineTop - 1, at.layerLeft - 8, at.layerLeft + 190).every((pixel) => same(pixel, PAPER)), 'paper above the line').toBe(true)
    expect(row(lineTop + 16, at.layerLeft - 8, at.layerLeft + 190).every((pixel) => same(pixel, PAPER)), 'paper under the line').toBe(true)
    // The K is the cell of ink with the letter cut out in paper: its edge pixels in ink, and both colours inside.
    const cell = Array.from({ length: 16 }, (_, y) => row(lineTop + y, kLeft, kLeft + 16)).flat()
    const ink = cell.filter((pixel) => same(pixel, INK)).length
    const paper = cell.filter((pixel) => same(pixel, PAPER)).length
    expect(ink, 'the K cell is mostly ink').toBeGreaterThan(256 / 2)
    expect(paper, 'with the letter in paper').toBeGreaterThan(8)
    expect(same(view.at(kLeft, lineTop), INK) && same(view.at(kLeft + 15, lineTop + 15), INK), 'the cell’s corners are ink').toBe(true)
    // The text: ink on paper inside 144px from the window's left edge, and the 16px gap before the K is paper.
    const text = Array.from({ length: 16 }, (_, y) => row(lineTop + y, at.layerLeft, at.layerLeft + 144)).flat()
    expect(text.filter((pixel) => same(pixel, INK)).length, 'the report line has ink in it').toBeGreaterThan(60)
    expect(Array.from({ length: 16 }, (_, y) => row(lineTop + y, at.layerLeft + 144, kLeft)).flat().every((pixel) => same(pixel, PAPER)), 'the gap before the K is paper').toBe(true)

    // The line itself, glyph for glyph: the same text drawn as real elements at the places it should stand (its left edge at the window's, 16px high at 28px above the bottom,
    // the K's cell 160px along), on paper over the generated one, must be the same picture, device pixel by device pixel. A line a pixel off in any direction is not.
    const strip = { x: at.layerLeft, y: lineTop, width: 190, height: 16 }
    const generated = decodePng(await page.screenshot({ clip: strip }))
    await page.evaluate(
      ([left, top]) => {
        const style = 'position:fixed;z-index:99999;font-size:16px;line-height:16px;white-space:pre;margin:0;padding:0;'
        const cover = document.createElement('div')
        cover.style.cssText = `${style}left:${left}px;top:${top}px;width:190px;height:16px;background:#d7d7d7;color:#000;font-family:inherit`
        const text = document.createElement('span')
        text.textContent = '0 OK, 0:1'
        const k = document.createElement('span')
        k.textContent = 'K'
        k.style.cssText = 'position:absolute;left:160px;top:0;background:#000;color:#d7d7d7'
        cover.append(text, k)
        document.body.append(cover)
      },
      [at.layerLeft, lineTop],
    )
    const drawn = decodePng(await page.screenshot({ clip: strip }))
    let apart = 0
    for (let n = 0; n < generated.data.length; n++) if (generated.data[n] !== drawn.data[n]) apart++
    expect(apart, 'bytes of the generated line that differ from the real elements at the right places').toBe(0)

    // The window ends 44px above the bottom (the line fills the gap); the header and the window's top are as in the other skins.
    const layout = await page.evaluate(() => ({ header: document.querySelector('.q-appheader')!.getBoundingClientRect().height, layer: document.querySelector('.q-layer')!.getBoundingClientRect().toJSON() }))
    expect([layout.header, layout.layer.top, layout.layer.bottom]).toEqual([64, 108, height - 44])
  })
}

test('Lotus: the bottom slot is the 44px under the window, the line is generated text in the Spectrum’s type, and it is in no other skin', async ({ page }) => {
  const line = async (key: string) => {
    await boot(page, { theme: 'exzed', exzedSkin: key }, 3440, 1440)
    await open(page, key !== 'exzed-1l')

    return page.evaluate(() => {
      const slot = document.querySelector('.q-backdrop > [data-slot="bottom"]')!
      const before = getComputedStyle(slot, '::before')
      const after = getComputedStyle(slot, '::after')

      return { box: slot.getBoundingClientRect().toJSON(), before: before.content, after: after.content, font: before.fontFamily, size: before.fontSize, kInk: after.backgroundColor, kText: after.color }
    })
  }

  const lotus = await line('exzed-1l')
  expect([lotus.box.left, lotus.box.top, lotus.box.width, lotus.box.height]).toEqual([440, 1440 - 44, 2560, 44])
  expect([lotus.before, lotus.after]).toEqual(['"0 OK, 0:1"', '"K"'])
  expect(lotus.font).toContain('ZX Spectrum')
  expect(lotus.size).toBe('16px')
  // Inverse video: the cell is the ink (black) and the letter the paper (normal white).
  expect([lotus.kInk, lotus.kText]).toEqual(['rgb(0, 0, 0)', 'rgb(215, 215, 215)'])

  for (const key of ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e']) {
    const other = await line(key)
    expect([other.before, other.after], `${key} has no status line`).not.toContain('"0 OK, 0:1"')
    expect(other.after, `${key} has no K`).not.toBe('"K"')
  }
})

test('Lotus: the line is not in the page for a screen reader and cannot be reached with the keyboard', async ({ page }) => {
  await boot(page, { theme: 'exzed', exzedSkin: 'exzed-1l' }, 1440, 900)
  await open(page, false)

  expect(await page.getByText('0 OK', { exact: false }).count(), 'no element holds it').toBe(0)
  expect(await page.evaluate(() => document.body.innerText.includes('0 OK')), 'it is not in the page’s text').toBe(false)
  expect(await page.locator('.q-backdrop').getAttribute('aria-hidden'), 'the backdrop is hidden from assistive technology').toBe('true')
  // Tab through the page: focus never lands in the backdrop.
  let inBackdrop = false
  for (let n = 0; n < 12; n++) {
    await page.keyboard.press('Tab')
    inBackdrop ||= await page.evaluate(() => !!document.activeElement?.closest('.q-backdrop'))
  }
  expect(inBackdrop).toBe(false)
})

/**
 * The Spectrum border beyond 2560px (50.6, X-006): where the app stops growing and is centred, the screen shows static tape-loading stripes in the five dark skins (an 8x1440
 * tile of normal yellow and normal blue bars, repeated from the screen's top left at its own size) and none in Lotus (50.13, design answer 12: the paper runs to the screen's edges); none of it at 2560px and under, none of it
 * over the app's box, and a setting (50.7) that turns it plain black, which is `data-border="off"` on `<html>`.
 */
const SKIN_KEYS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e'] as const

for (const [width, height] of [[3440, 1440], [3840, 2160]] as const) {
  for (const key of [...SKIN_KEYS, 'exzed-1l'] as const) {
    test(`the border at ${width}x${height} in ${key}: ${key === 'exzed-1l' ? 'no border, the paper runs on' : 'the stripes, repeated, with no line against the app'}`, async ({ page }) => {
      await boot(page, { theme: 'exzed', exzedSkin: key }, width, height)
      await open(page, key !== 'exzed-1l')
      const left = (width - 2560) / 2
      const right = left + 2560
      const stripes: Layer = { image: png('border-stripes'), x: 0, y: 0, repeatX: true, repeatY: true, clip: { left: 0, top: 0, right: width, bottom: height } }
      const layers = key === 'exzed-1l' ? [] : [stripes]
      const ground = key === 'exzed-1l' ? PAPER : ([0, 0, 0] as Colour)

      // Each side of the app, the whole height of the screen (the header's rows and past the tile's own 1440), out to the app's very edge: so a line, a gap or a stretched tile there
      // fails. On a 2160 screen the tile is repeated (the seam at 1440 is inside the clip).
      for (const [name, x] of [['left', 0], ['right', right]] as const) {
        const seen = await compare(page, layers, { x, y: 0, width: left, height }, ground)
        expect(seen.different, `${name} border pixels that differ`).toBe(0)
        if (key !== 'exzed-1l') expect(seen.shown.has(stripes), `the ${name} clip shows the stripes`).toBe(true)
      }
      // Nothing scrolls sideways.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    })
  }
}

test('Lotus has no edge at the app’s box: the paper is the same each side of it', async ({ page }) => {
  await boot(page, { theme: 'exzed', exzedSkin: 'exzed-1l' }, 3440, 1440)
  await open(page, false)
  const seen = await shot(page, { x: 430, y: 700, width: 30, height: 1 })

  expect([seen.at(439, 700), seen.at(440, 700)], 'paper up to the app’s edge and from it').toEqual([PAPER, PAPER])
  expect([seen.at(430, 700), seen.at(459, 700)]).toEqual([PAPER, PAPER])
})

test('the border is for a screen wider than the app only: none at 2560px, none requested, and a window made wider asks for it', async ({ page }) => {
  const border = (stored: Record<string, string>, width: number) => async () => {
    const fresh = await page.context().newPage()
    const urls: string[] = []
    fresh.on('request', (request) => urls.push(request.url()))
    await boot(fresh, stored, width, 1000)
    await fresh.goto('/')
    await fresh.locator('.q-home-row').first().waitFor()
    await fresh.waitForLoadState('networkidle')
    const image = await fresh.evaluate(() => getComputedStyle(document.querySelector('.q-backdrop')!).backgroundImage)
    await fresh.close()

    return { image, asked: urls.some((url) => url.includes('border-stripes')) }
  }

  expect(await border({ theme: 'exzed', exzedSkin: 'exzed-1d' }, 2560)(), 'at 2560px').toEqual({ image: 'none', asked: false })
  expect(await border({ theme: 'exzed', exzedSkin: 'exzed-1d' }, 1440)(), 'at 1440px').toEqual({ image: 'none', asked: false })
  const wide = await border({ theme: 'exzed', exzedSkin: 'exzed-1d' }, 2600)()
  expect([wide.image.includes('border-stripes'), wide.asked], 'at 2600px').toEqual([true, true])
  expect(await border({ theme: 'exzed', exzedSkin: 'exzed-1l' }, 2600)(), 'Lotus has no picture there either').toEqual({ image: 'none', asked: false })
})

test('with data-border="off" on <html> the border is plain black in the dark skins and Lotus still has none', async ({ page }) => {
  for (const [key, expected] of [['exzed-1d', [0, 0, 0]], ['exzed-1c', [0, 0, 0]], ['exzed-1l', PAPER]] as const) {
    await boot(page, { theme: 'exzed', exzedSkin: key }, 3440, 1440)
    await open(page, key !== 'exzed-1l')
    await page.evaluate(() => document.documentElement.setAttribute('data-border', 'off'))
    const seen = await compare(page, [], { x: 0, y: 0, width: 440, height: 1440 }, expected as Colour)

    expect(seen.different, `${key}: border pixels that are not plain`).toBe(0)
  }
})

test('Lode: the art slots are where the board has them, and the window and header have not moved', async ({ page }) => {
  await boot(page, { theme: 'exzed', exzedSkin: 'exzed-1d' }, 3440, 1440)
  await open(page)

  const seen = await page.evaluate(() => ({
    slots: Object.fromEntries(
      [...document.querySelectorAll('.q-backdrop > [data-slot]')].map((el) => {
        const box = el.getBoundingClientRect()
        return [el.getAttribute('data-slot'), { left: box.left, top: box.top, width: box.width, height: box.height }]
      }),
    ),
    header: document.querySelector('.q-appheader')!.getBoundingClientRect().height,
    window: document.querySelector('.q-layer')!.getBoundingClientRect().top,
    rendering: getComputedStyle(document.querySelector('.q-backdrop > [data-slot="window"]')!).imageRendering,
  }))

  // The ground fills the app's 2560px box, centred on the 3440px screen; the cornice is 16px high at the header's bottom edge; the slots of the other skins' art are empty.
  expect(seen.slots['window']).toEqual({ left: 440, top: 0, width: 2560, height: 1440 })
  expect(seen.slots['header']).toEqual({ left: 440, top: 64, width: 2560, height: 16 })
  for (const name of ['bottom', 'sides']) expect(seen.slots[name]!.height, `${name} takes no height`).toBe(0)
  expect(seen.rendering).toBe('pixelated')
  expect([seen.header, seen.window]).toEqual([64, 108])
})

test('Focal and Glemt: the strip under the header is 16px, the side art is the app’s whole box, and the window and header have not moved', async ({ page }) => {
  for (const key of ['exzed-1a', 'exzed-1b']) {
    await boot(page, { theme: 'exzed', exzedSkin: key }, 3440, 1440)
    await open(page)
    const seen = await page.evaluate(() => ({
      header: document.querySelector('.q-backdrop > [data-slot="header"]')!.getBoundingClientRect().toJSON(),
      sides: document.querySelector('.q-backdrop > [data-slot="sides"]')!.getBoundingClientRect().toJSON(),
      children: document.querySelector('.q-backdrop > [data-slot="sides"]')!.childNodes.length,
      overflow: getComputedStyle(document.querySelector('.q-backdrop > [data-slot="sides"]')!).overflow,
      order: [...document.querySelectorAll('.q-backdrop > [data-slot]')].map((el) => [el.getAttribute('data-slot'), getComputedStyle(el).zIndex]),
      layout: [document.querySelector('.q-appheader')!.getBoundingClientRect().height, document.querySelector('.q-layer')!.getBoundingClientRect().top],
    }))

    expect([seen.header.left, seen.header.top, seen.header.width, seen.header.height], key).toEqual([440, 64, 2560, 16])
    expect([seen.sides.left, seen.sides.top, seen.sides.width, seen.sides.height], key).toEqual([440, 0, 2560, 1440])
    // The stripes are drawn by the slot's own pseudo-elements (no DOM is added), which the box clips; they stand under the strip under the header.
    expect([seen.children, seen.overflow], key).toEqual([0, 'hidden'])
    const z = Object.fromEntries(seen.order as [string, string][])
    expect(Number(z['sides']), 'the stripes are over the ground').toBeGreaterThan(Number(z['window']))
    expect(Number(z['header']), 'the strip under the header is over the stripes').toBeGreaterThan(Number(z['sides']))
    expect(seen.layout, key).toEqual([64, 108])
  }
})

test('only the active skin’s pictures are requested: each skin asks for its own files, Lotus and Quantum for none', async ({ page }) => {
  // The art files a page asks for, in a page of its own so one skin's requests never count for another's.
  const requested = async (stored: Record<string, string>) => {
    const fresh = await page.context().newPage()
    const urls: string[] = []
    // Pictures only: the development server also serves each imported one as a module.
    fresh.on('request', (request) => request.resourceType() === 'image' && urls.push(request.url()))
    await boot(fresh, stored, 1440, 900)
    await fresh.goto('/')
    await fresh.locator('.q-home-row').first().waitFor()
    await fresh.waitForLoadState('networkidle')
    await fresh.close()

    // The two separators are tiny (114 and 118 bytes) and a production build inlines them in the stylesheet; the development server this runs against asks for them.
    return urls.filter((url) => /theme\/art\//.test(url)).map((url) => /\/art\/([^/?]+?)(?:\?.*)?$/.exec(url)![1]!).sort()
  }

  expect(await requested({ theme: 'exzed', exzedSkin: 'exzed-1d' })).toEqual(['lode-heart-6.png', 'lode-heart-8.png', 'red-bricks-cornice.png', 'red-bricks-wall.png'])
  expect(await requested({ theme: 'exzed', exzedSkin: 'exzed-1a' })).toEqual(['blue-stones-separator.png', 'blue-stones-wall.png', 'side-stripes.png'])
  expect(await requested({ theme: 'exzed', exzedSkin: 'exzed-1b' })).toEqual(['grey-stones-separator.png', 'grey-stones-wall.png', 'side-stripes.png'])
  expect(await requested({ theme: 'exzed', exzedSkin: 'exzed-1c' })).toEqual([
    ...['space-ground.png', 'space-left.png', 'space-parapet.png', 'space-right.png', 'star-tile.png'],
    ...['xen-dish.png', 'xen-dome.png', 'xen-planet.png', 'xen-rocket.png'],
  ])
  expect(await requested({ theme: 'exzed', exzedSkin: 'exzed-1e' })).toEqual([
    ...['ikigai-balloon.png', 'ikigai-island.png', 'ikigai-sea-join.png', 'ikigai-serpent.png', 'island-cornice.png', 'island-sea-left.png'],
    ...['island-shore-left.png', 'island-shore-right.png', 'island-waves.png', 'star-tile.png'],
  ])
  expect(await requested({ theme: 'exzed', exzedSkin: 'exzed-1l' }), 'Lotus has no art').toEqual([])
  expect(await requested({ theme: 'quantum' })).toEqual([])
})

test('the bridge tiles are asked for only on a screen wide enough to have a gap beside the side art, and then only in their own skin (50.14)', async ({ page }) => {
  const requestedAt = async (stored: Record<string, string>, width: number) => {
    const fresh = await page.context().newPage()
    const urls: string[] = []
    fresh.on('request', (request) => request.resourceType() === 'image' && urls.push(request.url()))
    // With the hold off (X-056 loads these tiles for its scenes whatever the width): what the backdrop itself asks for.
    await boot(fresh, { ...stored, peekBackground: 'false' }, width, 900)
    await fresh.goto('/')
    await fresh.locator('.q-home-row').first().waitFor()
    await fresh.waitForLoadState('networkidle')
    await fresh.close()

    return urls.filter((url) => /space-ground|island-sea-/.test(url)).map((url) => /\/art\/([^/?]+?)(?:\?.*)?$/.exec(url)![1]!).sort()
  }

  expect(await requestedAt({ theme: 'exzed', exzedSkin: 'exzed-1c' }, 1440), 'Xen at 1440').toEqual([])
  expect(await requestedAt({ theme: 'exzed', exzedSkin: 'exzed-1c' }, 2560), 'Xen at 2560').toEqual(['space-ground.png'])
  expect(await requestedAt({ theme: 'exzed', exzedSkin: 'exzed-1e' }, 1440), 'Ikigai at 1440').toEqual([])
  expect(await requestedAt({ theme: 'exzed', exzedSkin: 'exzed-1e' }, 2560), 'Ikigai at 2560').toEqual(['island-sea-left.png', 'island-sea-right.png'])
  expect(await requestedAt({ theme: 'exzed', exzedSkin: 'exzed-1d' }, 3440), 'Lode, wide').toEqual([])
  expect(await requestedAt({ theme: 'exzed', exzedSkin: 'exzed-1l' }, 3440), 'Lotus, wide').toEqual([])
})

/**
 * X-057: at any scale an art pixel is a whole number of real pixels, the nearest to its CSS size, halves up. The screenshot is composited again here in real
 * pixels: a file pixel is N / c real pixels (c the art pixel of the file, N what it becomes), so every block of the art is exactly N of them.
 */
const REAL: Record<number, { three: number; four: number; two: number }> = {
  1: { two: 2, three: 3, four: 4 },
  1.25: { two: 3, three: 4, four: 5 },
  1.5: { two: 3, three: 5, four: 6 },
  1.75: { two: 4, three: 5, four: 7 },
  2: { two: 4, three: 6, four: 8 },
}

for (const [ratio, real] of Object.entries(REAL).map(([key, value]) => [Number(key), value] as const)) {
  test.describe(`at a scale of ${ratio}`, () => {
    test.use({ deviceScaleFactor: ratio })

    test(`Lode’s wall, its cornice and the border are ${real.three}, ${real.four} and ${real.two} real pixels to the art pixel, and nothing else moves (X-057)`, async ({ page }) => {
      // 100px of border each side of the 2560px app, at every scale.
      await boot(page, { theme: 'exzed', exzedSkin: 'exzed-1d' }, 2760, 900)
      await open(page)
      const box = { left: 100, top: 0, right: 2660, bottom: 900 }
      const wall: Layer = { image: png('red-bricks-wall'), x: 100, y: 0, repeatX: true, repeatY: true, clip: box, scale: real.three / 3 / ratio }
      const height = (16 * real.four) / (4 * ratio)
      const cornice: Layer = { image: png('red-bricks-cornice'), x: 100, y: 64, repeatX: true, repeatY: false, clip: { ...box, top: 64, bottom: 64 + height }, scale: real.four / 4 / ratio }
      const stripes: Layer = { image: png('border-stripes'), x: 0, y: 0, repeatX: true, repeatY: true, clip: { left: 0, top: 0, right: 2760, bottom: 900 }, scale: real.two / 2 / ratio }

      expect((await compare(page, [wall], { x: 100, y: 100, width: 400, height: 400 })).different, 'the wall’s pixels that differ').toBe(0)
      expect((await compare(page, [wall, cornice], { x: 100, y: 64, width: 400, height: 28 })).different, 'the cornice’s').toBe(0)
      expect((await compare(page, [stripes], { x: 0, y: 0, width: 100, height: 900 })).different, 'the border’s').toBe(0)
      const places = await page.evaluate(() => {
        const header = document.querySelector('.q-appheader')!.getBoundingClientRect()
        const slot = document.querySelector('.q-backdrop > [data-slot="window"]')!.getBoundingClientRect()

        return [header.height, slot.left, slot.width]
      })
      expect(places, 'the header’s height and the app’s box').toEqual([64, 100, 2560])
    })
  })
}

/*
 * X-057 for the other skins. The screen is 2556 x 900: the window is 1620 wide and 468 from each edge (a whole screen pixel at all five scales), there is a gap
 * beyond the side art for the bridge tiles, and no border. `f(c, n)` is the factor of a c px art pixel that is n screen pixels.
 */
const WIDE = 2556
const WINDOW = { left: 468, right: 2088 }

for (const [ratio, real] of Object.entries(REAL).map(([key, value]) => [Number(key), value] as const)) {
  test.describe(`at a scale of ${ratio}`, () => {
    test.use({ deviceScaleFactor: ratio })
    const two = real.two / 2 / ratio
    const three = real.three / 3 / ratio
    const four = real.four / 4 / ratio
    const box = { left: 0, top: 0, right: WIDE, bottom: 900 }
    const still = (page: Page) => page.evaluate(() => [document.querySelector('.q-appheader')!.getBoundingClientRect().height, document.querySelector('.q-layer')!.getBoundingClientRect().left])

    for (const [skin, key, wallName, separatorName] of [
      ['Focal', 'exzed-1a', 'blue-stones-wall', 'blue-stones-separator'],
      ['Glemt', 'exzed-1b', 'grey-stones-wall', 'grey-stones-separator'],
    ] as const) {
      test(`${skin}: a stone is one screen pixel, the stripes ${real.three} and the fade ${real.two} to the art pixel, the stripes still tied to the window (X-057)`, async ({ page }) => {
        await boot(page, { theme: 'exzed', exzedSkin: key }, WIDE, 900)
        await open(page)
        const stripes = png('side-stripes')
        const wall: Layer = { image: png(wallName), x: 0, y: 0, repeatX: true, repeatY: true, clip: box, scale: 1 / ratio }
        const stripe = (x: number, y: number): Layer => ({ image: stripes, x, y, repeatX: false, repeatY: false, clip: box, scale: three })
        // X-057: an offset that would end between two screen pixels is rounded to a whole one.
        const whole = (css: number) => Math.round(css * ratio) / ratio
        const left = stripe(WINDOW.left + whole((128 - 2304) * three), 900 + (1824 - 2304) * three)
        const leftOn = stripe(left.x + 2208 * three, left.y - 2208 * three)
        const right = stripe(WINDOW.right - whole(2408 * three) + 2208 * three, -1860 * three)
        const rightOn = stripe(right.x - 2208 * three, right.y + 2208 * three)
        const fade: Layer = { image: png(separatorName), x: 0, y: 64, repeatX: true, repeatY: false, clip: { ...box, top: 64, bottom: 64 + 16 * two }, scale: two }
        const layers = [wall, leftOn, rightOn, left, right, fade]

        for (const [name, clip, layer] of [
          ['left of the window', { x: 0, y: 200, width: 452, height: 660 }, left],
          ['right of it', { x: 2104, y: 100, width: 452, height: 700 }, right],
          ['above it', { x: WINDOW.left, y: 84, width: 1620, height: 8 }, leftOn],
          ['below it', { x: WINDOW.left, y: 892, width: 1620, height: 8 }, rightOn],
          ['the fade', { x: 0, y: 64, width: 400, height: 24 }, fade],
        ] as const) {
          const seen = await compare(page, layers, clip, [0, 0, 0], true)
          expect(seen.different, `pixels that differ, ${name}`).toBe(0)
          expect(seen.shown.has(layer), `the picture is in the clip, ${name}`).toBe(true)
        }
        expect(await still(page)).toEqual([64, WINDOW.left])
      })
    }

    test(`Xen: the stars, the parapet, the outposts on it and the ground beyond them are whole screen pixels, the outposts 16px from the window (X-057)`, async ({ page }) => {
      await boot(page, { theme: 'exzed', exzedSkin: 'exzed-1c' }, WIDE, 900)
      await open(page)
      const up = 900 - 28 * four
      const inner = { left: WINDOW.left - 16 - 320 * two, right: WINDOW.right + 16 + 320 * two }
      const stars: Layer = { image: png('star-tile'), x: 0, y: 0, repeatX: true, repeatY: true, clip: box, scale: three }
      const parapet: Layer = { image: png('space-parapet'), x: 0, y: up, repeatX: true, repeatY: false, clip: { ...box, top: up }, scale: four }
      const art = (name: string, x: number): Layer => ({ image: png(name), x, y: up - 1400 * two, repeatX: false, repeatY: false, clip: box, scale: two })
      const ground = (name: string, x: number, from: number, to: number): Layer => ({ image: png(name), x, y: up - 30 * two, repeatX: true, repeatY: false, clip: { left: from, top: up - 30 * two, right: to, bottom: up }, scale: two })
      const left = art('space-left', inner.left)
      const right = art('space-right', WINDOW.right + 16)
      const groundLeft = ground('space-ground', inner.left - 244 * two, 0, inner.left)
      const groundRight = ground('space-ground', inner.right, inner.right, WIDE)
      const layers = [stars, parapet, groundLeft, groundRight, left, right]

      for (const [name, clip, column, bridge] of [
        ['left', { x: 0, y: 100, width: 452, height: 800 }, left, groundLeft],
        ['right', { x: 2104, y: 100, width: 452, height: 800 }, right, groundRight],
      ] as const) {
        const seen = await compare(page, layers, clip, [0, 0, 0], true)
        expect(seen.different, `pixels that differ, ${name}`).toBe(0)
        expect([column, bridge, parapet].map((layer) => seen.shown.has(layer)), `the outpost, its ground and the parapet, ${name}`).toEqual([true, true, true])
      }
      expect(await still(page)).toEqual([64, WINDOW.left])
    })

    test(`Ikigai: the stars, the waves, the shores and their sea are whole screen pixels, and the hills keep their split at the header’s bottom (X-057)`, async ({ page }) => {
      await boot(page, { theme: 'exzed', exzedSkin: 'exzed-1e' }, WIDE, 900)
      await open(page)
      const up = 900 - 28 * two
      const stars: Layer = { image: png('star-tile'), x: 0, y: 0, repeatX: true, repeatY: true, clip: { ...box, top: 64 }, scale: three }
      const waves: Layer = { image: png('island-waves'), x: 0, y: up, repeatX: true, repeatY: false, clip: { ...box, top: up }, scale: two }
      const shore = (name: string, x: number): Layer => ({ image: png(name), x, y: up - 1400 * two, repeatX: false, repeatY: false, clip: box, scale: two })
      const sea = (name: string, x: number, from: number, to: number): Layer => ({ image: png(name), x, y: up - 132 * two, repeatX: true, repeatY: false, clip: { left: from, top: up - 132 * two, right: to, bottom: up }, scale: two })
      const castle = shore('island-shore-left', WINDOW.left - 16 - 332 * two)
      const columns = shore('island-shore-right', WINDOW.right + 16)
      const seaLeft = sea('island-sea-left', castle.x - 96 * two, 0, castle.x)
      const seaRight = sea('island-sea-right', WINDOW.right + 16 + 352 * two, WINDOW.right + 16 + 352 * two, WIDE)
      const hills: Layer = { image: png('island-cornice'), x: 0, y: 64 - 24 * two, repeatX: true, repeatY: false, clip: { ...box, top: 64 - 24 * two, bottom: 64 + 16 * two }, scale: two }
      const layers = [stars, waves, seaLeft, seaRight, castle, columns, hills]

      for (const [name, clip, column, water] of [
        ['left', { x: 0, y: 100, width: 452, height: 800 }, castle, seaLeft],
        ['right', { x: 2104, y: 100, width: 452, height: 800 }, columns, seaRight],
      ] as const) {
        const seen = await compare(page, layers, clip, [0, 0, 0], true)
        expect(seen.different, `pixels that differ, ${name}`).toBe(0)
        expect([column, water, waves].map((layer) => seen.shown.has(layer)), `the shore, its sea and the waves, ${name}`).toEqual([true, true, true])
      }
      expect((await compare(page, layers, { x: 0, y: 64, width: 400, height: 24 }, [0, 0, 0], true)).different, 'the hills under the header').toBe(0)
      const free = await freeStretch(page)
      const stretch = { x: Math.ceil(free.left / 4) * 4 + 4, width: Math.min(Math.floor(free.width / 4) * 4 - 8, 380) }
      expect((await compare(page, layers, { ...stretch, y: 32, height: 52 }, [0, 0, 0], true)).different, 'the hills behind the header').toBe(0)
      expect(await still(page)).toEqual([64, WINDOW.left])
    })
  })
}

test.describe('at a scale of 1.1, where a 2px art pixel is drawn smaller than in the file (X-057)', () => {
  test.use({ deviceScaleFactor: 1.1 })

  // The side art is 0.91 of its width, so a gap opens beside it on a narrower screen: the tiles have to be there.
  for (const [skin, key, art, width] of [['Xen', 'exzed-1c', 320, 2240], ['Ikigai', 'exzed-1e', 332, 2280]] as const) {
    test(`${skin}: the bridge tiles fill the gap that opens beside the narrower side art`, async ({ page }) => {
      await boot(page, { theme: 'exzed', exzedSkin: key }, width, 900)
      await open(page)
      const gap = (width - 1620) / 2 - 16 - art * (2 / 2.2)
      expect(gap, 'there is a gap at this width').toBeGreaterThan(0)
      const drawn = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.q-backdrop > [data-slot="bottom"]')!, '::before').width))
      expect(drawn).toBeCloseTo(gap, 0)
    })
  }
})

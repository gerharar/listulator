import { readFileSync } from 'node:fs'
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import { decodePng } from './pngPixels.js'

/**
 * The progress bar in eX-Zed (57.11a; X-008 and the ProgressBar card, with D22), on the real screens, in both engines and all six skins. One fixed-width bar for every list: filled to the exact share, to the nearest 2px (X-053: `2 × round(done / total × width / 2)`, at
 * least 4px once started, at least 4px empty until done), a 2px black frame (`chip-ink`) round a 160 by 16 inside on a Home row and a group head, and 320 by 24 in the list header; the fill is solid
 * `prog`, the rest a 2px dither of `prog-dim` and `paper` (D22: Glemt's 1.4:1 is fixed by texture, not by colour). The percentage is 8px after it, 4 characters right-aligned, 16px, and stays `ink` at 100%. Read in pixels:
 * every 2px cell of the inside is named and compared. The finished bar (57.11b) is the four-band stripe, read cell by cell against design's two SVG files themselves (`art/finished-bar-*.svg`, byte for byte), in the Home row, the
 * list header and a group head; a bar that BECOMES finished is the stripe at once (its 320ms FLASH step, 57.11b, was dropped by the owner at Checkpoint H: it read as a slow load).
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const
type Rgb = [number, number, number]

async function seed(page: Page, skin: string, reducedMotion = 'true') {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
    } catch {
      return
    }
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion, theme: 'exzed', exzedSkin: skin }))
}

async function makeList(request: APIRequestContext, title: string, count: number, done: number): Promise<string> {
  const list = await (await request.post('/api/lists', { data: { title, mediaType: 'movie', status: 'ongoing' } })).json()
  await request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: Array.from({ length: count }, (_, n) => ({ title: `Item ${n + 1}`, timeToConsumeMinutes: 61, group: 'S1' })) } })
  const items = ((await (await request.get(`/api/lists/${list.id}`)).json()).items as Array<{ id: string }>).slice(0, done)
  for (let from = 0; from < items.length; from += 25) await Promise.all(items.slice(from, from + 25).map((item) => request.put(`/api/lists/${list.id}/items/${item.id}/consumed`, { data: { consumed: true } })))

  return list.id as string
}

const rgbOf = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
const token = (page: Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), name)
const luminance = ([r, g, b]: Rgb) => 0.2126 * (r / 255) ** 2.2 + 0.7152 * (g / 255) ** 2.2 + 0.0722 * (b / 255) ** 2.2
const contrast = (a: Rgb, b: Rgb) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05)

/** Every 2px cell of the bar's inside, read from a screenshot of the bar: its colour, row by row. */
async function cells(bar: Locator, frame: number, width: number, height: number): Promise<Rgb[][]> {
  const box = (await bar.boundingBox())!
  const png = decodePng(await bar.screenshot())
  const scale = png.width / box.width
  const at = (x: number, y: number): Rgb => {
    const i = (Math.round(y * scale) * png.width + Math.round(x * scale)) * 4

    return [png.data[i]!, png.data[i + 1]!, png.data[i + 2]!]
  }

  return Array.from({ length: height / 2 }, (_, row) => Array.from({ length: width / 2 }, (_, col) => at(frame + col * 2 + 1, frame + row * 2 + 1)))
}

/** WebKit draws the conic gradient's cells with a channel or two of noise (1,0,1 for black); the cells are 2px apart in colours that are at least 40 steps apart. */
const same = (a: Rgb, b: Rgb) => a.every((channel, n) => Math.abs(channel - b[n]!) <= 3)

/**
 * The runner's WebKit (Linux) draws two things a cell off that the Mac's engines and Chromium draw exactly (CI run 50888329883, BL-226): the 2px dither slips by one cell part-way along a bar
 * (156 of 640 cells read swapped from column 60 on), and the finished stripe's diagonal edges sit a cell aside near the right end (12 of 640). Neither is the app: the colours, the sizes and
 * the frame are right. There the bars are read by what they are made of rather than cell by cell; everywhere else the cell-by-cell read stays as strict as it was.
 * Run 50910873300 added a third: the last cell column (79 of 80) reads the frame's ink there, a cell's width of the frame painted over the bar's end, in every bar and every skin; the read leaves that column out.
 */
const driftingRaster = () => process.platform === 'linux' && test.info().project.name === 'webkit'

/** A read without its last cell column, where the raster paints the frame's ink over it (see `driftingRaster`). */
const withoutLastColumn = <T>(rows: T[][]): T[][] => rows.map((row) => row.slice(0, -1))

/** One letter a cell, a row: F the fill, D the dim, P the paper, ? anything else. For the message of a failed read. */
function lettered(line: Rgb[], roles: { prog: Rgb; dim: Rgb; paper: Rgb }): string {
  return line.map((got) => (same(got, roles.prog) ? 'F' : same(got, roles.dim) ? 'D' : same(got, roles.paper) ? 'P' : '?')).join('')
}

/**
 * A bar read by structure (see `driftingRaster`): the fill is solid `prog` up to its fill (its last cell may read as the dither's); past it every cell is `dim` or `paper`; every dither cell differs from the one under it; a row has at most one
 * place where two neighbours are alike (a slip of the tile); and where the tile has not slipped yet (the first 56 columns) the phase is the card's: `dim` where column plus row is odd.
 */
function expectBarByStructure(read: Rgb[][], fill: number, roles: { prog: Rgb; dim: Rgb; paper: Rgb }, what: string) {
  const bad: string[] = []
  const first = fill / 2
  read.forEach((line, row) => {
    let alike = 0
    line.forEach((got, col) => {
      if (col < first) {
        // The fill's last cell may read as the dither's: the runner's WebKit puts the edge a cell early (run 51015389029, the 19-step bar, BL-226). Any other cell of the fill is solid `prog`.
        const edge = col === first - 1 && (same(got, roles.dim) || same(got, roles.paper))
        if (!same(got, roles.prog) && !edge) bad.push(`(${col},${row}) is in the fill but got ${got}`)

        return
      }
      if (!same(got, roles.dim) && !same(got, roles.paper)) bad.push(`(${col},${row}) is in the dither but got ${got}`)
      if (col > first && same(got, line[col - 1]!)) alike++
      const below = read[row + 1]?.[col]
      if (below && same(got, below)) bad.push(`(${col},${row}) is like the cell under it`)
      if (col < 56 && !same(got, (col + row) % 2 === 1 ? roles.dim : roles.paper)) bad.push(`(${col},${row}) has the wrong phase: got ${got}`)
    })
    if (alike > 1) bad.push(`row ${row}: ${alike} places where neighbours are alike (one slip at most)`)
  })
  expect(bad.slice(0, 5), `${what}: ${bad.length} faults; row 0 reads ${lettered(read[0]!, roles)}`).toEqual([])
}

/** Names the inside of a bar whose fill is `fill` px wide (X-053): the fill solid `prog`; the rest the 2px checker of `prog-dim` (the cell right of or under a `paper` one) and `paper`, as the card's tile starts at the inside's corner. */
function expectBar(read: Rgb[][], fill: number, roles: { prog: Rgb; dim: Rgb; paper: Rgb }, what: string) {
  if (driftingRaster()) return expectBarByStructure(withoutLastColumn(read), fill, roles, what)
  const bad: string[] = []
  read.forEach((line, row) =>
    line.forEach((got, col) => {
      const want = col * 2 < fill ? roles.prog : (col + row) % 2 === 1 ? roles.dim : roles.paper
      if (!same(got, want)) bad.push(`(${col},${row}) got ${got} want ${want}`)
    }),
  )
  expect(bad.slice(0, 5), `${what}: ${bad.length} of ${read.length * read[0]!.length} cells are wrong`).toEqual([])
}

const frameOf = (bar: Locator) => bar.evaluate((el) => { const s = getComputedStyle(el); return { width: s.borderTopWidth, style: s.borderTopStyle, colour: s.borderTopColor } })

for (const skin of SKINS) {
  test(`${skin}: a Home row's bar is 160 by 16 in a 2px frame, filled to the nearest 2px: none, 4px when started, 68px for 3 of 7, 156px until done; the percentage is 8px after it`, async ({ page }) => {
    const stamp = `${skin}-${test.info().project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const made = {
      none: [`Prog none ${stamp}`, 7, 0],
      first: [`Prog first ${stamp}`, 300, 1],
      third: [`Prog third ${stamp}`, 7, 3],
      almost: [`Prog almost ${stamp}`, 300, 299],
    } as const
    const ids = await Promise.all(Object.values(made).map(([title, count, done]) => makeList(page.request, title, count, done)))
    try {
      await seed(page, skin)
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: made.none[0] }).waitFor()
      await page.evaluate(() => document.fonts.ready)
      const roles = { prog: rgbOf(await token(page, '--zx-prog')), dim: rgbOf(await token(page, '--zx-prog-dim')), paper: rgbOf(await token(page, '--zx-paper')) }
      const chipInk = rgbOf(await token(page, '--zx-chip-ink'))
      expect(contrast(roles.prog, roles.paper), 'the fill reads against the paper (D22)').toBeGreaterThanOrEqual(3)

      // 1 of 300 is 0.5px, so the 4px floor; 3 of 7 is 68.57px, so 68; 299 of 300 is 159.47px, so the 156px ceiling (4px stay empty).
      for (const [kind, fill] of [['none', 0], ['first', 4], ['third', 68], ['almost', 156]] as const) {
        const row = page.locator('.q-home-row', { hasText: made[kind][0] })
        const bar = row.locator('.q-meter')
        const box = (await bar.boundingBox())!
        expect([box.width, box.height], `${kind}: 160 by 16 inside a 2px frame`).toEqual([164, 20])
        expect(await frameOf(bar), `${kind}: the frame`).toEqual({ width: '2px', style: 'solid', colour: `rgb(${chipInk.join(', ')})` })
        expectBar(await cells(bar, 2, 160, 16), fill, roles, kind)
        const pct = (await row.locator('.q-pct').boundingBox())!
        expect(pct.x - (box.x + box.width), `${kind}: 8px between the bar and the percentage`).toBe(8)
      }
    } finally {
      await Promise.all(ids.map((id) => page.request.delete(`/api/lists/${id}`)))
    }
  })

  test(`${skin}: the list header's bar is 320 by 24 in a 2px frame, filled to the nearest 2px (138px for 3 of 7), and a group head's is the row size`, async ({ page }) => {
    const title = `Prog header ${skin}-${test.info().project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const id = await makeList(page.request, title, 7, 3)
    try {
      await seed(page, skin)
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: title }).click()
      await page.locator('.q-item').first().waitFor()
      await page.evaluate(() => document.fonts.ready)
      const roles = { prog: rgbOf(await token(page, '--zx-prog')), dim: rgbOf(await token(page, '--zx-prog-dim')), paper: rgbOf(await token(page, '--zx-paper')) }

      const header = page.locator('.q-progress.header .q-meter')
      const box = (await header.boundingBox())!
      expect([box.width, box.height], 'the header bar: 320 by 24 inside the frame').toEqual([324, 28])
      // 3 of 7 of 320 is 137.14px; the nearest 2px is 138 (it was 128 in 5% steps).
      expectBar(await cells(header, 2, 320, 24), 138, roles, 'the header bar')

      // The line is as tall as its bar (28px), so no part of it sits on a half pixel (the dot's own line was 23.188px high and its box fell on .406).
      const parts = await page.locator('.q-progress.header > *').evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return [el.className, r.top % 1, r.height % 1] }))
      expect(parts.filter(([, top, height]) => top !== 0 || height !== 0), 'every part of the header line is on whole pixels').toEqual([])

      const group = page.locator('.q-group .q-meter').first()
      const small = (await group.boundingBox())!
      expect([small.width, small.height], 'the group head: the row size').toEqual([164, 20])
      expectBar(await cells(group, 2, 160, 16), 68, roles, 'the group head')
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })

  test(`${skin}: a finished list's percentage stays ink (there is no gold in eX-Zed)`, async ({ page }) => {
    const title = `Prog done ${skin}-${test.info().project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const id = await makeList(page.request, title, 4, 4)
    try {
      await seed(page, skin)
      await page.goto('/')
      const pct = page.locator('.q-home-row', { hasText: title }).locator('.q-pct')
      await expect(pct).toHaveText('100%')
      const ink = rgbOf(await token(page, '--zx-ink'))
      expect(await pct.evaluate((el) => getComputedStyle(el).color)).toBe(`rgb(${ink.join(', ')})`)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

/** design's finished bar, read from the file the app draws: the colour of the 2px cell at (col, row). */
function stripeOf(file: string): Rgb[][] {
  const svg = readFileSync(new URL(`../src/styles/theme/art/${file}`, import.meta.url), 'utf8')
  const width = Number(/width="(\d+)"/.exec(svg)![1])
  const height = Number(/height="(\d+)"/.exec(svg)![1])
  const rects = [...svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="\d+" fill="(#[0-9a-f]{6})"><\/rect>/g)].map((m) => ({ x: +m[1]!, y: +m[2]!, width: +m[3]!, fill: rgbOf(m[4]!) }))

  return Array.from({ length: height / 2 }, (_, row) => Array.from({ length: width / 2 }, (_, col) => rects.find((rect) => rect.y === row * 2 && col * 2 >= rect.x && col * 2 < rect.x + rect.width)!.fill))
}

function expectCells(readAll: Rgb[][], wantAll: Rgb[][], what: string) {
  const bad: string[] = []
  const drawn = driftingRaster()
  const read = drawn ? withoutLastColumn(readAll) : readAll
  const want = drawn ? withoutLastColumn(wantAll) : wantAll
  // Where the raster drifts (see `driftingRaster`) an edge may sit a cell aside: a cell may then read as its left or right neighbour's colour, in at most 5% of the cells; a wrong colour, a solid bar or a missing band still fails.
  const drifting = driftingRaster()
  want.forEach((line, row) =>
    line.forEach((cell, col) => {
      const accepted = drifting ? [cell, line[col - 1], line[col + 1]] : [cell]
      if (!accepted.some((colour) => colour && same(read[row]![col]!, colour))) bad.push(`(${col},${row}) got ${read[row]![col]} want ${cell}`)
    }),
  )
  expect(bad.slice(0, 5), `${what}: ${bad.length} of ${want.length * want[0]!.length} cells are wrong`).toEqual([])
  if (drifting) {
    const off = want.reduce((sum, line, row) => sum + line.filter((cell, col) => !same(read[row]![col]!, cell)).length, 0)
    expect(off, `${what}: cells a place aside, of ${want.length * want[0]!.length}`).toBeLessThanOrEqual(want.length * want[0]!.length * 0.05)
  }
}

const SMALL = stripeOf('finished-bar-160x16.svg')
const LARGE = stripeOf('finished-bar-320x24.svg')

for (const skin of SKINS) {
  test(`${skin}: a finished list's bar is the four-band stripe, never solid ok: the Home row (160 by 16), the header (320 by 24) and the group head`, async ({ page }) => {
    const title = `Prog stripe ${skin}-${test.info().project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const id = await makeList(page.request, title, 4, 4)
    try {
      await seed(page, skin)
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: title }).waitFor()
      await page.evaluate(() => document.fonts.ready)
      const chipInk = rgbOf(await token(page, '--zx-chip-ink'))

      const home = page.locator('.q-home-row', { hasText: title }).locator('.q-meter')
      expect(await frameOf(home), 'the frame stays 2px chip-ink').toEqual({ width: '2px', style: 'solid', colour: `rgb(${chipInk.join(', ')})` })
      expectCells(await cells(home, 2, 160, 16), SMALL, 'the Home row')
      expect(await page.locator('.q-home-row', { hasText: title }).locator('.q-meter').evaluate((el) => getComputedStyle(el).animationName), 'a bar drawn finished does not flash').toBe('none')

      await page.locator('.q-home-row', { hasText: title }).click()
      await page.locator('.q-item').first().waitFor()
      await page.evaluate(() => document.fonts.ready)
      expectCells(await cells(page.locator('.q-progress.header .q-meter'), 2, 320, 24), LARGE, 'the list header')
      expectCells(await cells(page.locator('.q-group .q-meter').first(), 2, 160, 16), SMALL, 'the group head')
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

// The owner at Checkpoint H (2026-12-02): the 320ms FLASH step (57.11b, design's X-008) "does not look like a flash, it looks like a slow load". It is dropped: a bar that becomes finished is the stripe at once.
for (const skin of ['exzed-1d', 'exzed-1l'] as const) {
  test(`${skin}: the bar that becomes finished is the stripe at once, with motion on: no flash step before it`, async ({ page }) => {
    const title = `Prog flash ${skin}-${test.info().project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const id = await makeList(page.request, title, 2, 1)
    try {
      await seed(page, skin, 'false')
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: title }).click()
      await page.locator('.q-item').first().waitFor()
      await page.evaluate(() => document.fonts.ready)
      const group = page.locator('.q-group .q-meter').first()
      const header = page.locator('.q-progress.header .q-meter')

      await page.locator('.q-item', { hasText: 'Item 2' }).getByRole('checkbox').click()
      await expect(group).toHaveClass(/\bfull\b/)
      for (const bar of [group, header]) expect(await bar.evaluate((el) => ({ animation: getComputedStyle(el).animationName, running: el.getAnimations().length })), 'no step before the stripe').toEqual({ animation: 'none', running: 0 })
      expectCells(await cells(group, 2, 160, 16), SMALL, 'the stripe, at once')
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

test('the finishing step has no flash under reduced motion: the stripe at once', async ({ page }) => {
  const title = `Prog calm ${test.info().project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const id = await makeList(page.request, title, 2, 1)
  try {
    await seed(page, 'exzed-1d', 'true')
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-item').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.locator('.q-item', { hasText: 'Item 2' }).getByRole('checkbox').click()
    const group = page.locator('.q-group .q-meter').first()
    await expect(group).toHaveClass(/\bfull\b/)
    expect(await group.evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
    expectCells(await cells(group, 2, 160, 16), SMALL, 'the stripe, at once')
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})


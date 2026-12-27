import { expect, test, type Page } from '@playwright/test'
import { decodePng } from './pngPixels.js'

/**
 * H-045 (Phase 62, task 62.2): every control at rest has a `rule` edge, 3:1 on `card`; under the pointer a control changes its ground, never its edge; joined buttons draw each shared edge once,
 * in the opaque `ruleSolid`, so a facet run's inner lines are as dark as its outer edge off 100% zoom (Windows display scaling at 125% and 150%). Read from the rendered page in a real browser:
 * each control is probed as an element built for the purpose inside the page, so the app's own CSS applies to it in every skin. eX-Zed (X-022 point 2): no Quantum seam rule reaches its chips, which
 * keep their 2px `frame` border on every side.
 */
interface Control {
  name: string
  html: string
  /** The element whose edge is read, inside its cell. */
  pick: string
  /** The hover changes the ground (false where the parent carries the wash, or the control is not a button). */
  washes?: boolean
}

const CONTROLS: Control[] = [
  { name: 'secondary button', html: '<button class="q-btn">Secondary</button>', pick: 'button' },
  { name: 'quiet button', html: '<button class="q-btn quiet">Quiet</button>', pick: 'button' },
  { name: 'header icon button', html: '<button class="q-icon-btn" aria-label="x">i</button>', pick: 'button' },
  { name: 'skin button', html: '<button class="q-skin-btn" aria-label="x"><span class="q-skin-caret">v</span></button>', pick: 'button' },
  { name: 'skin menu row', html: '<div class="q-pop-menu"><button>Row</button></div>', pick: 'button' },
  { name: 'toggle chip', html: '<button class="q-chip">Chip</button>', pick: 'button' },
  { name: 'settings choice chip', html: '<button class="q-chip choice">Choice</button>', pick: 'button' },
  { name: 'facet button', html: '<div class="q-facet"><button>Facet</button></div>', pick: 'button' },
  { name: 'facet dropdown', html: '<div class="q-facet"><button class="q-facet-summary">Picks</button></div>', pick: 'button' },
  { name: 'status picker option', html: '<div class="q-status-picker"><button>Status</button></div>', pick: 'button' },
  { name: 'Hide Done', html: '<button class="q-hide-done">Hide Done</button>', pick: 'button' },
  { name: 'Collapse', html: '<button class="q-fold">Collapse</button>', pick: 'button' },
  { name: 'platform chip', html: '<button class="q-plat">PS3</button>', pick: 'button' },
  { name: 'rail toggle', html: '<button class="q-rail-toggle">«</button>', pick: 'button' },
  { name: 'platform source button', html: '<div class="q-platpanel-source"><button>Source</button></div>', pick: 'button' },
  { name: "I'm Tired's option", html: '<div class="q-tired-picker"><div class="options"><button class="option">Option</button></div></div>', pick: 'button' },
]

/** The Up / Down split button's edge is its container's; the two halves wash. */
const ENDS = '<div class="q-ends"><button class="q-ends-half">^</button><button class="q-ends-half">v</button></div>'

async function boot(page: Page, stored: Record<string, string>) {
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries({ reducedMotion: 'true', ...stored }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

/** A cell per control on a `card` ground, so each is hovered on its own. */
async function mount(page: Page, controls: { name: string; html: string }[]) {
  await page.evaluate((list) => {
    document.getElementById('edge-probe')?.remove()
    const host = document.createElement('div')
    host.id = 'edge-probe'
    host.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;flex-wrap:wrap;align-content:flex-start;gap:14px 18px;padding:20px;background:var(--card)'
    for (const control of list) {
      const cell = document.createElement('div')
      cell.dataset.probe = control.name
      cell.innerHTML = control.html
      host.append(cell)
    }
    document.body.append(host)
  }, controls)
}

interface Edge {
  colour: [number, number, number]
  contrast: number
}

/** The top border of the picked element, laid over `card`, and its contrast against `card` (WCAG's ratio). */
function edgeOf(page: Page, name: string, pick: string): Promise<Edge & { ground: string }> {
  return page.evaluate(
    ([probe, selector]) => {
      const element = document.querySelector(`[data-probe="${probe}"] ${selector}`) as HTMLElement
      const style = getComputedStyle(element)
      const read = (css: string): [number, number, number, number] => {
        const canvas = document.createElement('canvas').getContext('2d')!
        canvas.fillStyle = '#000'
        canvas.fillStyle = css
        const hex = canvas.fillStyle
        if (hex.startsWith('#')) return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 1]
        const m = /rgba?\(([^)]+)\)/.exec(hex)!.at(1)!.split(',').map((part) => parseFloat(part))

        return [m[0]!, m[1]!, m[2]!, m[3] ?? 1]
      }
      const card = read(getComputedStyle(element.closest('#edge-probe')!).backgroundColor)
      const border = read(style.borderTopColor)
      const mixed = [0, 1, 2].map((i) => border[i]! * border[3]! + card[i]! * (1 - border[3]!)) as [number, number, number]
      const lum = (c: number[]) => {
        const f = (v: number) => {
          const s = v / 255
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
        }
        return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!)
      }
      const [a, b] = [lum(mixed), lum(card)]

      return { colour: mixed, contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), ground: style.backgroundColor }
    },
    [name, pick] as const,
  )
}

const look = (page: Page, name: string, pick: string) =>
  page.evaluate(
    ([probe, selector]) => {
      const style = getComputedStyle(document.querySelector(`[data-probe="${probe}"] ${selector}`) as HTMLElement)

      return { edge: style.borderTopColor, left: style.borderLeftColor, ground: `${style.backgroundColor} | ${style.backgroundImage}`, colour: style.color, filter: style.filter }
    },
    [name, pick] as const,
  )

for (const skin of ['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone', 'light-grey']) {
  test.describe(`Quantum, ${skin}`, () => {
    test.beforeEach(async ({ page }) => {
      await boot(page, { theme: 'quantum', skin })
    })

    test('every control at rest has an edge that measures 3:1 on card', async ({ page }) => {
      await mount(page, [...CONTROLS, { name: 'Up / Down', html: ENDS }])
      for (const control of CONTROLS) {
        const edge = await edgeOf(page, control.name, control.pick)
        expect(edge.contrast, `${control.name}: its edge on card`).toBeGreaterThanOrEqual(3)
      }
      const ends = await edgeOf(page, 'Up / Down', '.q-ends')
      expect(ends.contrast, 'Up / Down: its edge on card').toBeGreaterThanOrEqual(3)
    })

    test('under the pointer a control changes its ground and keeps its edge', async ({ page }) => {
      await mount(page, CONTROLS)
      for (const control of CONTROLS) {
        const selector = `[data-probe="${control.name}"] ${control.pick}`
        await page.mouse.move(0, 0)
        const rest = await look(page, control.name, control.pick)
        await page.locator(selector).hover()
        const over = await look(page, control.name, control.pick)
        expect(over.edge, `${control.name}: its edge under the pointer`).toBe(rest.edge)
        // On light-bone `hover` is the same 5% as `fill`, the platform chip's ground: its words (ink2 to ink) are what change there.
        expect(`${over.ground} ${over.colour}`, `${control.name}: its ground or its words under the pointer`).not.toBe(`${rest.ground} ${rest.colour}`)
        expect(over.filter, `${control.name}: no brightness step`).toBe('none')
      }
    })
  })
}

/** What a token resolves to as a ground, in the skin on the page. */
const tokenGround = (page: Page, token: string) =>
  page.evaluate((name) => {
    const probe = document.createElement('i')
    probe.style.background = `var(${name})`
    document.body.append(probe)
    const colour = getComputedStyle(probe).backgroundColor
    probe.remove()

    return colour
  }, token)

for (const skin of ['dark-orange', 'light-bone']) {
  test.describe(`Quantum, ${skin}: design's answers of 2026-12-15 to H-045`, () => {
    test.beforeEach(async ({ page }) => {
      await boot(page, { theme: 'quantum', skin })
    })

    test('a tab, a Home row and a rail entry under the pointer take the hover wash, and an unchosen tab has no underline', async ({ page }) => {
      await mount(page, [
        { name: 'tab', html: `<div class="q-tabs"><button aria-selected="false">One</button><button aria-selected="true">Two</button></div>` },
        { name: 'home row', html: '<button class="q-home-row"><span class="name">A list</span></button>' },
        { name: 'rail entry', html: '<button class="q-rail-entry">Group</button>' },
      ])
      const hover = await tokenGround(page, '--hover')
      for (const [name, pick] of [
        ['tab', "button[aria-selected='false']"],
        ['home row', 'button'],
        ['rail entry', 'button'],
      ] as const) {
        await page.locator(`[data-probe="${name}"] ${pick}`).hover()
        const over = await look(page, name, pick)
        expect(over.ground, `${name}: the hover wash and nothing under it`).toBe(`${hover} | none`)
      }
    })

    test('Preview’s read-only platform chip is a fact: fill, no edge, ink2, and the pointer changes nothing', async ({ page }) => {
      await mount(page, [{ name: 'read-only chip', html: '<span class="q-plat readonly">PS3</span>' }])
      const fill = await tokenGround(page, '--fill')
      await page.mouse.move(0, 0)
      const rest = await look(page, 'read-only chip', 'span')
      expect(rest.ground, 'the fill ground').toBe(`${fill} | none`)
      expect(rest.edge, 'a transparent edge keeps the control chip’s box').toBe('rgba(0, 0, 0, 0)')
      const ink2 = await page.evaluate(() => {
        const probe = document.createElement('i')
        probe.style.color = 'var(--ink2)'
        document.body.append(probe)
        const colour = getComputedStyle(probe).color
        probe.remove()

        return colour
      })
      expect(rest.colour, 'ink2 words').toBe(ink2)
      await page.locator('[data-probe="read-only chip"] span').hover()
      expect(await look(page, 'read-only chip', 'span'), 'no hover').toEqual(rest)
    })
  })
}

/** A facet run of empty-labelled buttons narrow enough to wrap onto three rows, nothing pressed. */
async function mountRun(page: Page) {
  await page.evaluate(() => {
    document.getElementById('edge-probe')?.remove()
    const host = document.createElement('div')
    host.id = 'edge-probe'
    host.style.cssText = 'position:fixed;inset:0;z-index:99999;padding:24px;background:var(--card)'
    const buttons = Array.from({ length: 12 }, () => '<button aria-pressed="false" style="width:44px"></button>').join('')
    host.innerHTML = `<div class="q-facet" style="width:150px"><span class="q-facet-seg">${buttons}</span></div>`
    document.body.append(host)
  })
}

for (const scale of [1.25, 1.5]) {
  for (const skin of ['dark-orange', 'light-bone']) {
    test.describe(`a facet run at ${scale * 100}% display scaling, ${skin}`, () => {
      test.use({ deviceScaleFactor: scale })

      test('its inner lines are as wide and as dark as its outer edge', async ({ page }) => {
        await boot(page, { theme: 'quantum', skin })
        await mountRun(page)
        const seg = (await page.locator('.q-facet-seg').boundingBox())!
        const rows = await page.locator('.q-facet-seg button').evaluateAll((all) => [...new Set(all.map((b) => Math.round(b.getBoundingClientRect().top)))])
        expect(rows.length, 'the run wraps').toBeGreaterThanOrEqual(2)
        const shot = decodePng(await page.screenshot({ clip: { x: seg.x - 6, y: seg.y - 6, width: seg.width + 12, height: seg.height + 12 } }))
        const s = shot.width / (seg.width + 12)
        /** A device pixel of the shot. */
        const px = (x: number, y: number) => {
          const i = (y * shot.width + x) * 4

          return [shot.data[i]!, shot.data[i + 1]!, shot.data[i + 2]!] as const
        }
        const ground = px(2, 2)
        // How far `ruleSolid` itself is from the ground: nothing in the run may be darker than that (the bug was `rule`, an alpha, painted twice).
        const solid = await page.evaluate(() => {
          const probe = document.createElement('i')
          probe.style.color = 'var(--ruleSolid)'
          document.body.append(probe)
          const [r, g, b] = getComputedStyle(probe).color.match(/\d+/g)!.map(Number)
          probe.remove()

          return [r!, g!, b!]
        })
        const dark = (c: readonly number[]) => Math.abs(c[0]! - ground[0]!) + Math.abs(c[1]! - ground[1]!) + Math.abs(c[2]! - ground[2]!)
        /** The runs of pixels unlike the ground along a line (a scan across a seam), as [start, width, darkest]. */
        const runs = (line: (t: number) => readonly number[], length: number) => {
          const found: { at: number; width: number; peak: number }[] = []
          let open = null as { at: number; width: number; peak: number } | null
          for (let t = 0; t < length; t++) {
            const d = dark(line(t))
            if (d > 12) open = open ? { ...open, width: open.width + 1, peak: Math.max(open.peak, d) } : { at: t, width: 1, peak: d }
            else if (open) {
              found.push(open)
              open = null
            }
          }
          if (open) found.push(open)

          return found
        }
        // Across the first row, 4px below its top (above the empty label): the left edge, the seams between buttons, the right edge.
        const y = Math.round((6 + 4) * s)
        const across = runs((x) => px(x, y), shot.width)
        expect(across.length, 'a left edge, the seams, the right edge').toBeGreaterThanOrEqual(4)
        const outer = across[0]!
        for (const seam of across.slice(1)) {
          expect(seam.width, `a seam is as wide as the outer edge (${seam.width} against ${outer.width} device pixels)`).toBe(outer.width)
          expect(Math.abs(seam.peak - outer.peak), 'a seam is as dark as the outer edge').toBeLessThanOrEqual(6)
        }
        // Down the first button's column, from the top edge through the row seam to the next row.
        const x = Math.round((6 + 22) * s)
        const down = runs((v) => px(x, v), shot.height)
        expect(down.length, 'a top edge and a seam between rows').toBeGreaterThanOrEqual(3)
        const top = down[0]!
        // The one overlap a wrapped run keeps is its row seam (the next row starts 1px up so the seam is not doubled), whose second row lands on a fraction of a device pixel off 100%: it may spread
        // over one more pixel and so be a little lighter at its peak, but it is the opaque `ruleSolid` laid over itself, so it is never darker than the top edge (the bug was `rule` painted twice).
        const solidPeak = Math.abs(solid[0]! - ground[0]!) + Math.abs(solid[1]! - ground[1]!) + Math.abs(solid[2]! - ground[2]!)
        expect(top.peak, 'the top edge is no darker than ruleSolid').toBeLessThanOrEqual(solidPeak + 2)
        for (const seam of down.slice(1)) {
          expect(seam.peak, `a row seam is never darker than ruleSolid (${seam.peak} against ${solidPeak})`).toBeLessThanOrEqual(solidPeak + 2)
          expect(seam.width, `a row seam is at most one device pixel wider than the top edge (${seam.width} against ${top.width})`).toBeLessThanOrEqual(top.width + 1)
        }
      })
    })
  }
}

for (const skin of ['exzed-1d', 'exzed-1l']) {
  test(`eX-Zed, ${skin}: a facet run's buttons keep their 2px frame on every side and the run draws no edge of Quantum's`, async ({ page }) => {
    await boot(page, { theme: 'exzed', exzedSkin: skin })
    await mountRun(page)
    const read = await page.evaluate(() => {
      const seg = document.querySelector('.q-facet-seg') as HTMLElement
      const own = getComputedStyle(seg)
      const buttons = [...seg.querySelectorAll('button')].map((b) => {
        const style = getComputedStyle(b)

        return [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth, style.marginRight, style.marginBottom, style.marginLeft]
      })

      return { run: [own.borderLeftWidth, own.borderLeftStyle, own.paddingBottom], buttons }
    })
    expect(read.run[0], 'the run has no left edge').toBe('0px')
    expect(read.run[2], 'the run keeps no 1px of padding').toBe('0px')
    for (const button of read.buttons) expect(button, 'a chip: 2px on every side, no overlap').toEqual(['2px', '2px', '2px', '2px', '0px', '0px', '0px'])
  })
}

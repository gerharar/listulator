import { expect, test, type Page } from '@playwright/test'
import { decodePng } from './pngPixels.js'

/**
 * H-045 (Phase 62, task 62.3): a selection is never the main action's fill. In Quantum it is the `selected` tint with an accent edge and `ink` words, the `hover` wash lies over the tint under the
 * pointer, and the chosen tab grows out of the strip. In eX-Zed (X-022, option C) it is the `acc` block with a 2px `paper` gap inside its edge, and the primary button and Home's lit helper stay the
 * plain block (X-031). Each control is built inside the page so the app's own CSS applies to it, as `edges-at-rest.spec.ts` does.
 */
interface Selection {
  name: string
  html: string
  pick: string
  /** How its edge is drawn in Quantum: a border, the tab's inset shadows, or none (a list row). */
  edge: 'border' | 'shadow' | 'none'
}

const SELECTIONS: Selection[] = [
  { name: 'toggle chip', html: '<button class="q-chip" aria-pressed="true">Chip</button>', pick: 'button', edge: 'border' },
  { name: 'settings choice', html: '<button class="q-chip choice" aria-pressed="true">Choice</button>', pick: 'button', edge: 'border' },
  { name: 'current skin in Settings', html: '<button class="q-chip choice skin" aria-pressed="true">Skin</button>', pick: 'button', edge: 'border' },
  { name: 'All facet', html: '<div class="q-facet"><button aria-pressed="true">All</button></div>', pick: 'button', edge: 'border' },
  { name: 'joined facet', html: '<div class="q-facet"><span class="q-facet-seg"><button aria-pressed="true">Facet</button></span></div>', pick: 'button', edge: 'border' },
  { name: 'facet dropdown with picks', html: '<div class="q-facet"><button class="q-facet-summary" data-on="true">Picks</button></div>', pick: 'button', edge: 'border' },
  { name: 'status option', html: '<div class="q-status-picker"><button aria-pressed="true">Status</button></div>', pick: 'button', edge: 'border' },
  { name: 'current skin in the menu', html: '<div class="q-pop-menu"><button aria-current="true"><span class="q-zx-swatch"></span>Skin</button></div>', pick: 'button', edge: 'border' },
  { name: 'pressed Hide Done', html: '<button class="q-hide-done" aria-pressed="true">Hide Done</button>', pick: 'button', edge: 'border' },
  { name: 'lit helper', html: '<div class="q-help-row"><button class="q-btn quiet on" aria-pressed="true">Helper</button></div>', pick: 'button', edge: 'border' },
  { name: 'picked boss', html: '<div class="q-tired-picker"><div class="options"><button class="option current">Boss</button></div></div>', pick: 'button', edge: 'border' },
  { name: 'chosen tab', html: '<div class="q-tabs"><button aria-selected="false">One</button><button aria-selected="true">Two</button></div>', pick: "button[aria-selected='true']", edge: 'shadow' },
  { name: 'picked platform row', html: '<button class="q-platpanel-row" aria-pressed="true">PS3</button>', pick: 'button', edge: 'none' },
]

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
    document.getElementById('selection-probe')?.remove()
    const host = document.createElement('div')
    host.id = 'selection-probe'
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

const at = (control: { name: string; pick: string }) => `[data-probe="${control.name}"] ${control.pick}`

const look = (page: Page, selector: string) =>
  page.evaluate((target) => {
    const style = getComputedStyle(document.querySelector(target) as HTMLElement)

    return {
      ground: `${style.backgroundColor} | ${style.backgroundImage}`,
      edge: [style.borderTopColor, style.borderRightColor, style.borderBottomColor, style.borderLeftColor],
      colour: style.color,
      shadow: style.boxShadow,
      frame: style.borderTopWidth,
      filter: style.filter,
    }
  }, selector)

/** What a declaration computes to in the skin on the page. */
const resolved = (page: Page, css: string, property: 'background' | 'color' | 'box-shadow') =>
  page.evaluate(
    ([text, name]) => {
      const probe = document.createElement('i')
      probe.style.setProperty(name, text)
      document.body.append(probe)
      const style = getComputedStyle(probe)
      const value = name === 'background' ? `${style.backgroundColor} | ${style.backgroundImage}` : name === 'color' ? style.color : style.boxShadow
      probe.remove()

      return value
    },
    [css, property] as const,
  )

for (const skin of ['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone', 'light-grey']) {
  test.describe(`Quantum, ${skin}: a selection is a tint`, () => {
    test.beforeEach(async ({ page }) => {
      await boot(page, { theme: 'quantum', skin })
      await mount(page, SELECTIONS)
    })

    test('at rest it has the `selected` ground, an accent edge and `ink` words, and nothing has an accent ground', async ({ page }) => {
      const selected = await resolved(page, 'var(--selected)', 'background')
      const accent = await resolved(page, 'var(--accent)', 'color')
      const ink = await resolved(page, 'var(--ink)', 'color')
      for (const control of SELECTIONS) {
        const read = await look(page, at(control))
        expect(read.ground, `${control.name}: its ground`).toBe(selected)
        expect(read.colour, `${control.name}: its words`).toBe(ink)
        if (control.edge === 'border') expect(read.edge, `${control.name}: its edge`).toEqual([accent, accent, accent, accent])
        if (control.edge === 'shadow') {
          expect(read.shadow, `${control.name}: its edge`).toBe(
            await resolved(page, 'inset 0 1px 0 var(--accent), inset 1px 0 0 var(--accent), inset -1px 0 0 var(--accent), 0 2px 0 var(--accent)', 'box-shadow'),
          )
        }
      }
    })

    test('under the pointer the `hover` wash lies over the tint, with no brightness step and the same edge', async ({ page }) => {
      const washed = await resolved(page, 'linear-gradient(var(--hover), var(--hover)), var(--selected)', 'background')
      for (const control of SELECTIONS) {
        await page.mouse.move(0, 0)
        const rest = await look(page, at(control))
        await page.locator(at(control)).hover()
        const over = await look(page, at(control))
        expect(over.ground, `${control.name}: the wash over the tint`).toBe(washed)
        expect(over.colour, `${control.name}: its words`).toBe(rest.colour)
        expect(over.edge, `${control.name}: its edge`).toEqual(rest.edge)
        expect(over.shadow, `${control.name}: its shadow`).toBe(rest.shadow)
        expect(over.filter, `${control.name}: no brightness step`).toBe('none')
      }
    })

    test('the strip’s line is accent under the chosen tab and `rule` under the others', async ({ page }) => {
      await mount(page, [{ name: 'strip', html: '<div class="q-tabs"><button aria-selected="false">One</button><button aria-selected="true">Two</button></div>' }])
      const [chosen, other] = [
        (await page.locator('[data-probe="strip"] button[aria-selected="true"]').boundingBox())!,
        (await page.locator('[data-probe="strip"] button[aria-selected="false"]').boundingBox())!,
      ]
      const pixel = async (box: { x: number; y: number; width: number; height: number }) => {
        const shot = decodePng(await page.screenshot({ clip: { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height) + 1, width: 1, height: 1 } }))

        return [shot.data[0]!, shot.data[1]!, shot.data[2]!]
      }
      const hex = async (token: string) => (await resolved(page, `var(${token})`, 'color')).match(/\d+/g)!.slice(0, 3).map(Number)
      const accent = await hex('--accent')
      const under = await pixel(chosen)
      for (let i = 0; i < 3; i++) expect(Math.abs(under[i]! - accent[i]!), `under the chosen tab (${under.join()} against ${accent.join()})`).toBeLessThanOrEqual(2)
      const beside = await pixel(other)
      expect(beside, 'the strip under another tab is not accent').not.toEqual(under)
    })
  })
}

test('Quantum: pressing a joined facet moves none of its neighbours', async ({ page }) => {
  await boot(page, { theme: 'quantum', skin: 'dark-orange' })
  await mount(page, [{ name: 'run', html: '<div class="q-facet"><span class="q-facet-seg"><button aria-pressed="false">One</button><button aria-pressed="false">Two</button><button aria-pressed="false">Three</button></span></div>' }])
  const lefts = () => page.locator('[data-probe="run"] button').evaluateAll((all) => all.map((b) => [b.getBoundingClientRect().left, b.getBoundingClientRect().right]))
  const before = await lefts()
  await page.locator('[data-probe="run"] button').nth(1).evaluate((b) => b.setAttribute('aria-pressed', 'true'))
  const after = await lefts()
  expect(after[0], 'the first').toEqual(before[0])
  expect(after[2], 'the third').toEqual(before[2])
  expect(after[1]![0], 'the pressed one reaches 1px over its neighbour’s edge').toBeCloseTo(before[1]![0]! - 1, 1)
  expect(after[1]![1], 'and ends where it did').toBeCloseTo(before[1]![1]!, 1)
})

/** eX-Zed's run is chips 8px apart: a press moves and resizes nothing, its own button included (Quantum's 1px reach must not leak). */
for (const skin of ['exzed-1d', 'exzed-1l']) {
  test(`eX-Zed, ${skin}: pressing a facet of a run moves and redraws no edge`, async ({ page }) => {
    await boot(page, { theme: 'exzed', exzedSkin: skin })
    await mount(page, [{ name: 'run', html: '<div class="q-facet"><span class="q-facet-seg"><button aria-pressed="false">One</button><button aria-pressed="false">Two</button><button aria-pressed="false">Three</button></span></div>' }])
    const read = () =>
      page.locator('[data-probe="run"] button').evaluateAll((all) =>
        all.map((b) => {
          const rect = b.getBoundingClientRect()
          const style = getComputedStyle(b)

          return { left: rect.left, right: rect.right, margin: style.marginLeft, edge: `${style.borderLeftWidth} ${style.borderLeftStyle}` }
        }),
      )
    const before = await read()
    await page.locator('[data-probe="run"] button').nth(1).evaluate((b) => b.setAttribute('aria-pressed', 'true'))
    expect(await read()).toEqual(before)
  })
}

/** What eX-Zed selects with option C: the block and the gap (the picked boss since X-034). The lit helper is not a selection there (X-031), nor is a picked platform row, whose tick box says it (X-034). */
const EXZED_GAP = ['toggle chip', 'settings choice', 'current skin in Settings', 'All facet', 'joined facet', 'facet dropdown with picks', 'status option', 'current skin in the menu', 'pressed Hide Done', 'picked boss', 'chosen tab']

for (const skin of ['exzed-1d', 'exzed-1b', 'exzed-1l']) {
  test(`eX-Zed, ${skin}: a selection is the acc block with a 2px paper gap, at rest and under the pointer; the primary and the lit helper have no gap`, async ({ page }) => {
    await boot(page, { theme: 'exzed', exzedSkin: skin })
    const unpicked = { name: 'unpicked boss', html: '<div class="q-tired-picker"><div class="options"><button class="option">Boss</button></div></div>', pick: 'button' }
    await mount(page, [...SELECTIONS, unpicked, { name: 'primary', html: '<button class="q-btn primary">Primary</button>' }])
    const gap = await resolved(page, 'inset 0 0 0 2px var(--zx-paper)', 'box-shadow')
    const block = await resolved(page, 'var(--zx-acc)', 'background')
    const words = await resolved(page, 'var(--zx-acc-ink)', 'color')
    for (const control of SELECTIONS.filter((s) => EXZED_GAP.includes(s.name))) {
      await page.mouse.move(0, 0)
      const rest = await look(page, at(control))
      expect(rest.ground, `${control.name}: the block`).toBe(block)
      expect(rest.shadow, `${control.name}: the gap`).toBe(gap)
      expect(rest.colour, `${control.name}: its words`).toBe(words)
      expect(rest.frame, `${control.name}: a 2px edge round the gap (X-022)`).toBe('2px')
      await page.locator(at(control)).hover()
      const over = await look(page, at(control))
      expect(over, `${control.name}: hover changes nothing`).toEqual(rest)
    }
    for (const control of [SELECTIONS.find((s) => s.name === 'lit helper')!, { name: 'primary', pick: 'button' }]) {
      expect((await look(page, at(control))).shadow, `${control.name}: the plain block`).toBe('none')
    }
    // I'm Tired's options are framed choices (X-034's board): 2px and 40 high for one line, picked or not, so picking one moves nothing.
    for (const name of ['unpicked boss', 'picked boss']) {
      const option = page.locator(at({ name, pick: 'button' }))
      expect((await look(page, at({ name, pick: 'button' }))).frame, `${name}: its frame`).toBe('2px')
      expect((await option.boundingBox())!.height, `${name}: its height`).toBe(40)
    }
    // No Quantum rule of this task reaches eX-Zed's chips, rows or picker.
    const chip = await page.locator('[data-probe="joined facet"] button').evaluate((b) => {
      const style = getComputedStyle(b)

      return [style.position, style.zIndex, style.marginLeft, style.borderLeftWidth]
    })
    expect(chip, 'a chip: no overlap, its own 2px edge').toEqual(['static', 'auto', '0px', '2px'])
    const paper = await resolved(page, 'var(--zx-paper)', 'background')
    expect((await look(page, at({ name: 'picked platform row', pick: 'button' }))).ground, 'a picked platform row stays on paper').toBe(paper)
  })
}

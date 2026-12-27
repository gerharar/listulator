import { expect, test, type Page } from '@playwright/test'

/**
 * H-044 (Phase 61 and 62, task 62.1): chips by kind, read from the rendered page in a real browser. Only a control has an edge: a fact (a list's status, the kind tag, In My Lists, Free key needed, the count
 * chips, a key not tested yet) is the `fill` ground with `ink2` words and no visible edge, 22 tall (20 in a row's tag column); news (NEW) is `info` with `card` words; a Test's result is the loudest, one width
 * and 26 tall, Working `ok` with `card` words and Rejected, Offline and Failed `ink` with `card` words; the platform chip keeps an edge. In eX-Zed (X-022) a fact is the `ink2` block with `paper` words
 * and the 2px `chip-ink` ring, NEW `info`, Working `ok`, Rejected, Offline and Failed `warn`, the platform chip its `ctl` outline.
 *
 * Each class is probed on an element made for the purpose inside the page, so every rule of the app's own CSS applies to it, in every skin, with no fixture for the screens that draw it.
 */
const FACTS = ['q-status', 'q-status ongoing', 'q-tag kind', 'q-vb-mine', 'q-key-chip', 'q-count-chip', 'q-vb-count', 'q-key-pill']
const NEWS = ['q-new', 'q-new item']
const WRONG = ['q-key-pill rejected', 'q-key-pill failed', 'q-key-pill unreachable']
const STATES = ['q-key-pill', 'q-key-pill working', ...WRONG]

interface Look {
  className: string
  borderWidth: number
  borderColour: string
  outlineWidth: number
  outlineColour: string
  background: string
  backgroundImage: string
  colour: string
  height: number
  width: number
}

/** The computed look of each class, as a lone element inside `host` (a row's tag column, or the key rows), plus the colour tokens the probe reads, resolved by the browser. */
async function probe(page: Page, classes: string[], host: 'plain' | 'tags' | 'keys'): Promise<{ looks: Look[]; tokens: Record<string, string> }> {
  return page.evaluate(
    ([names, where]) => {
      const root = document.createElement(where === 'tags' ? 'div' : 'section')
      if (where === 'tags') root.className = 'q-item'
      if (where === 'keys') {
        root.className = 'q-key-rows'
        root.style.setProperty('--pill-chars', '8')
      }
      document.body.append(root)
      const parent = where === 'tags' ? Object.assign(document.createElement('div'), { className: 'tags' }) : root
      if (where === 'tags') root.append(parent)
      const looks = names!.map((className) => {
        // The platform chip is a button in a row (its outline is the control colour there), every other chip an inert span.
        const element = document.createElement(className.startsWith('q-plat') ? 'button' : 'span')
        element.className = className
        element.textContent = 'ABCDEFGH'
        parent.append(element)
        const style = getComputedStyle(element)
        const box = element.getBoundingClientRect()
        const visible = (width: string, colour: string, line: string) => (line === 'none' || parseFloat(width) === 0 || /rgba\(.*, 0\)$/.test(colour) || colour === 'transparent' ? 0 : parseFloat(width))

        return {
          className,
          borderWidth: visible(style.borderTopWidth, style.borderTopColor, style.borderTopStyle),
          borderColour: style.borderTopColor,
          outlineWidth: visible(style.outlineWidth, style.outlineColor, style.outlineStyle),
          outlineColour: style.outlineColor,
          background: style.backgroundColor,
          backgroundImage: style.backgroundImage,
          colour: style.color,
          height: Math.round(box.height * 100) / 100,
          width: Math.round(box.width * 100) / 100,
        }
      })
      const tokens: Record<string, string> = {}
      const reader = document.createElement('i')
      document.body.append(reader)
      for (const token of ['fill', 'ink', 'ink2', 'card', 'info', 'ok', 'warn', 'rule', 'accent', 'zx-ink2', 'zx-paper', 'zx-chip-ink', 'zx-info', 'zx-ok', 'zx-warn', 'zx-ctl', 'zx-hand']) {
        reader.style.color = ''
        reader.style.color = `var(--${token})`
        tokens[token] = getComputedStyle(reader).color
      }
      reader.remove()
      root.remove()

      return { looks, tokens }
    },
    [classes, host] as const,
  )
}

async function boot(page: Page, stored: Record<string, string>) {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries({ reducedMotion: 'true', ...stored }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

for (const skin of ['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone', 'light-grey']) {
  test.describe(`Quantum, ${skin}`, () => {
    test.beforeEach(async ({ page }) => {
      await boot(page, { theme: 'quantum', skin })
    })

    test('a fact is the fill with ink2 words and no visible edge, 22 tall; news is info with card words', async ({ page }) => {
      const { looks, tokens } = await probe(page, [...FACTS.filter((name) => name !== 'q-key-pill'), 'q-key-pill', ...NEWS], 'keys')
      for (const look of looks.filter((one) => FACTS.includes(one.className))) {
        expect(look.borderWidth, `${look.className}: an edge`).toBe(0)
        expect(look.outlineWidth, `${look.className}: an outline`).toBe(0)
        // "Free key needed" sits over a tile's line art, so its fill is drawn on the card: the same look as a fact on a layer, but opaque (a gradient of the fill over `card`).
        if (look.className === 'q-key-chip') expect(look.backgroundImage, `${look.className}: its ground`).toContain(tokens['fill']!)
        else expect(look.background, `${look.className}: its ground`).toBe(tokens['fill'])
        expect(look.colour, `${look.className}: its words`).toBe(tokens['ink2'])
        if (look.className !== 'q-key-pill') expect(look.height, `${look.className}: its height`).toBe(22)
      }
      for (const look of looks.filter((one) => NEWS.includes(one.className))) {
        expect(look.borderWidth, `${look.className}: an edge`).toBe(0)
        expect(look.background, `${look.className}: its ground`).toBe(tokens['info'])
        expect(look.colour, `${look.className}: its words`).toBe(tokens['card'])
      }
    })

    test('a Test’s result is one width and 26 tall: Working ok, Rejected, Offline and Failed ink, both with card words', async ({ page }) => {
      const { looks, tokens } = await probe(page, STATES, 'keys')
      expect(new Set(looks.map((look) => look.width)).size, 'one width').toBe(1)
      expect(new Set(looks.map((look) => look.height)), 'one height').toEqual(new Set([26]))
      const byClass = Object.fromEntries(looks.map((look) => [look.className, look]))
      expect(byClass['q-key-pill working']!.background).toBe(tokens['ok'])
      expect(byClass['q-key-pill working']!.colour).toBe(tokens['card'])
      for (const name of WRONG) {
        expect(byClass[name]!.background, name).toBe(tokens['ink'])
        expect(byClass[name]!.colour, name).toBe(tokens['card'])
      }
    })

    test('in a row’s tag column the kind tag is 20 tall and 58 wide, filled; the platform chip keeps its edge', async ({ page }) => {
      const { looks, tokens } = await probe(page, ['q-tag kind', 'q-plat'], 'tags')
      expect([looks[0]!.height, looks[0]!.width]).toEqual([20, 58])
      expect(looks[0]!.background).toBe(tokens['fill'])
      expect(looks[1]!.borderWidth, 'the platform chip is a control: it has an edge').toBeGreaterThanOrEqual(1)
    })
  })
}

for (const skin of ['exzed-1d', 'exzed-1l']) {
  test.describe(`eX-Zed, ${skin}`, () => {
    test.beforeEach(async ({ page }) => {
      await boot(page, { theme: 'exzed', exzedSkin: skin })
    })

    test('a fact is the ink2 block with paper words inside the 2px chip-ink ring; NEW is info', async ({ page }) => {
      const { looks, tokens } = await probe(page, [...FACTS, ...NEWS], 'keys')
      // List Vault's count (`q-vb-count`) is plain text in eX-Zed (a column of numbers), as before: X-022 names the tile's count chip.
      for (const look of looks.filter((one) => FACTS.includes(one.className) && one.className !== 'q-vb-count')) {
        expect(look.background, `${look.className}: its ground`).toBe(tokens['zx-ink2'])
        expect(look.colour, `${look.className}: its words`).toBe(tokens['zx-paper'])
        expect(look.outlineWidth, `${look.className}: the ring`).toBe(2)
        expect(look.outlineColour, `${look.className}: the ring’s colour`).toBe(tokens['zx-chip-ink'])
      }
      for (const look of looks.filter((one) => NEWS.includes(one.className))) {
        expect(look.background, look.className).toBe(tokens['zx-info'])
        expect(look.colour, look.className).toBe(tokens['zx-chip-ink'])
      }
    })

    test('Working is ok, Rejected, Offline and Failed are warn, one width; the platform chip is the ctl outline', async ({ page }) => {
      const { looks, tokens } = await probe(page, [...STATES, 'q-plat'], 'keys')
      const byClass = Object.fromEntries(looks.map((look) => [look.className, look]))
      expect(new Set(STATES.map((name) => byClass[name]!.width)).size, 'one width').toBe(1)
      expect(byClass['q-key-pill working']!.background).toBe(tokens['zx-ok'])
      for (const name of WRONG) expect(byClass[name]!.background, name).toBe(tokens['zx-warn'])
      expect(byClass['q-plat']!.borderWidth).toBe(2)
      expect(byClass['q-plat']!.borderColour).toBe(tokens['zx-ctl'])
    })
  })
}

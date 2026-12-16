import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

/**
 * H-045's addendum (Phase 62, task 62.4): **an opener whose popover is open keeps its hover look**, with the pointer elsewhere. In Quantum that is the `hover` wash with `ink` words and the same edge as
 * at rest (a dropdown with picks lays the wash over its tint); in eX-Zed (X-022, O1) the `acc` block, and a dropdown's ▼ turns ▲. The primary and danger buttons keep their own look. Row icons get their
 * open look in 62.5. Menu rows are 36px in Quantum and 32px in eX-Zed, whose skin menu rows are full-width toggle chips.
 */
const QUANTUM = ['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone']
const EXZED = ['exzed-1d', 'exzed-1b', 'exzed-1l']
const TURNED = 'matrix(-1, 0, 0, -1, 0, 0)'

async function boot(page: Page, stored: Record<string, string>) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries({ reducedMotion: 'true', ...stored }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
}

async function makeList(request: APIRequestContext, mediaType: string, items: { title: string; tags?: string[] }[]) {
  const title = `e2e open opener ${mediaType} ${test.info().project.name} ${Date.now()} ${Math.random().toString(36).slice(2, 7)}`
  const { id } = (await (await request.post('/api/lists', { data: { title, mediaType } })).json()) as { id: string }
  await request.post(`/api/lists/${id}/items/import`, { data: { source: 'manual', items: items.map((item) => ({ timeToConsumeMinutes: 60, group: 'Main', ...item })) } })

  return { id, title }
}

const MUSIC = [
  { title: 'One', tags: ['Album'] },
  { title: 'Two', tags: ['Album', 'Live'] },
  { title: 'Three', tags: ['EP'] },
  { title: 'Four', tags: ['Single'] },
]
const GAMES = [{ title: 'Tagged', tags: ['PS3'] }, { title: 'Untagged' }]

const look = (page: Page, selector: string) =>
  page.evaluate((target) => {
    const element = document.querySelector(target) as HTMLElement
    const style = getComputedStyle(element)
    const triangle = element.querySelector('svg.q-triangle')

    return {
      ground: `${style.backgroundColor} | ${style.backgroundImage}`,
      edge: [style.borderTopColor, style.borderRightColor, style.borderBottomColor, style.borderLeftColor],
      colour: style.color,
      shadow: style.boxShadow,
      turned: triangle ? getComputedStyle(triangle).transform : null,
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

/** A real opener: its look at rest, under the pointer, and with its popover open and the pointer in the corner. Closes the popover again. */
async function visit(page: Page, selector: string) {
  await page.mouse.move(0, 0)
  const rest = await look(page, selector)
  await page.locator(selector).hover()
  const hovered = await look(page, selector)
  await page.locator(selector).click()
  await page.locator('.q-pop').first().waitFor()
  await page.mouse.move(0, 0)
  await expect(page.locator(selector), 'the opener says it is open').toHaveAttribute('aria-expanded', 'true')
  const open = await look(page, selector)
  // The Edit window (the add chip's) is left by its own button.
  const discard = page.getByRole('button', { name: "Don't Save" })
  if (await discard.isVisible()) await discard.click()
  else await page.keyboard.press('Escape')
  await expect(page.locator('.q-pop')).toHaveCount(0)

  return { rest, hovered, open }
}

interface Real {
  name: string
  selector: string
  /** A dropdown whose ▼ turns ▲ in eX-Zed. */
  turns?: boolean
  /** A field, whose hover is its edge: it keeps that, not the wash. */
  field?: boolean
}

async function openers(page: Page, request: APIRequestContext, check: (real: Real, seen: Awaited<ReturnType<typeof visit>>) => Promise<void>) {
  const music = await makeList(request, 'music', MUSIC)
  const games = await makeList(request, 'game', GAMES)
  try {
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: music.title }).click()
    await page.locator('.q-facet-summary').first().waitFor()
    for (const real of [
      { name: 'skin button', selector: '.q-skin-btn', turns: true },
      { name: 'facet dropdown', selector: await mark(page, '.q-filterbar .q-facet-summary'), turns: true },
      { name: 'List Actions', selector: 'button[aria-label="List Actions"]' },
    ]) {
      await check(real, await visit(page, real.selector))
    }

    await page.goto('/')
    await page.locator('.q-home-row', { hasText: games.title }).click()
    await page.locator('.q-plat.q-tag-add').waitFor()
    for (const real of [
      { name: 'platform chip', selector: '.q-item button.q-plat:not(.q-tag-add)' },
      { name: 'add platforms', selector: '.q-item button.q-tag-add' },
    ]) {
      await check(real, await visit(page, real.selector))
    }

    await page.goto('/')
    await page.getByRole('button', { name: "I'm Tired, Boss" }).click()
    await page.locator('.q-tired-target').waitFor()
    await check({ name: "I'm Tired's target", selector: '.q-tired-target', field: true }, await visit(page, '.q-tired-target'))
  } finally {
    await request.delete(`/api/lists/${music.id}`)
    await request.delete(`/api/lists/${games.id}`)
  }
}

/** The first match, marked, so a plain selector reads it. */
async function mark(page: Page, selector: string) {
  await page.locator(selector).first().evaluate((element) => element.setAttribute('data-first', ''))

  return `${selector}[data-first]`
}

for (const skin of QUANTUM) {
  test(`Quantum, ${skin}: an open opener keeps its hover look: the wash, ink words, the edge it had`, async ({ page, request }) => {
    await boot(page, { theme: 'quantum', skin })
    const hover = (await resolved(page, 'var(--hover)', 'background')).split(' | ')[0]!
    const ink = await resolved(page, 'var(--ink)', 'color')
    await openers(page, request, async (real, { rest, hovered, open }) => {
      expect(open, `${real.name}: open is what it is under the pointer`).toEqual(hovered)
      if (real.field) return
      expect(open.ground.split(' | ')[0], `${real.name}: the wash`).toBe(hover)
      expect(open.edge, `${real.name}: the edge it had at rest`).toEqual(rest.edge)
      if (real.name !== 'skin button' && real.name !== 'List Actions') expect(open.colour, `${real.name}: ink words`).toBe(ink)
    })
  })

  test(`Quantum, ${skin}: a facet dropdown with picks, open, has the wash over its tint`, async ({ page, request }) => {
    await boot(page, { theme: 'quantum', skin })
    const music = await makeList(request, 'music', MUSIC)
    try {
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: music.title }).click()
      await page.locator('.q-facet-summary').first().waitFor()
      const selector = await mark(page, '.q-filterbar .q-facet-summary')
      await page.locator(selector).click()
      await page.locator('.q-pop button[aria-pressed="false"]').first().click()
      await page.keyboard.press('Escape')
      await expect(page.locator(selector)).toHaveAttribute('data-on', 'true')
      const { rest, open } = await visit(page, selector)
      expect(open.ground).toBe(await resolved(page, 'linear-gradient(var(--hover), var(--hover)), var(--selected)', 'background'))
      expect(open.edge).toEqual(rest.edge)
      expect(open.colour).toBe(rest.colour)
      expect(open.turned, 'Quantum’s chevron does not turn').toBe(rest.turned)
    } finally {
      await request.delete(`/api/lists/${music.id}`)
    }
  })
}

for (const skin of EXZED) {
  test(`eX-Zed, ${skin}: an open opener is the acc block, and a dropdown's ▼ turns ▲`, async ({ page, request }) => {
    await boot(page, { theme: 'exzed', exzedSkin: skin })
    const block = (await resolved(page, 'var(--zx-hl-bg)', 'background')).split(' | ')[0]!
    const ink = await resolved(page, 'var(--zx-hl-ink)', 'color')
    await openers(page, request, async (real, { rest, open }) => {
      expect(open.ground.split(' | ')[0], `${real.name}: the block`).toBe(block)
      expect(open.colour, `${real.name}: its words`).toBe(ink)
      if (real.turns) {
        expect(rest.turned, `${real.name}: ▼ at rest`).toBe('none')
        expect(open.turned, `${real.name}: ▲ while open`).toBe(TURNED)
      }
    })
  })

  test(`eX-Zed, ${skin}: a facet dropdown with picks, open, has the gap and ▲`, async ({ page, request }) => {
    await boot(page, { theme: 'exzed', exzedSkin: skin })
    const music = await makeList(request, 'music', MUSIC)
    try {
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: music.title }).click()
      await page.locator('.q-facet-summary').first().waitFor()
      const selector = await mark(page, '.q-filterbar .q-facet-summary')
      await page.locator(selector).click()
      await page.locator('.q-pop button[aria-pressed="false"]').first().click()
      await page.keyboard.press('Escape')
      const { open } = await visit(page, selector)
      expect(open.shadow).toBe(await resolved(page, 'inset 0 0 0 2px var(--zx-paper)', 'box-shadow'))
      expect(open.turned).toBe(TURNED)
    } finally {
      await request.delete(`/api/lists/${music.id}`)
    }
  })
}

/** Controls built in the page: what the real screens of this run do not draw. */
const MOUNTED = [
  { name: 'quiet button', html: '<button class="q-btn quiet">Quiet</button>' },
  { name: 'secondary button', html: '<button class="q-btn">Secondary</button>' },
  { name: 'icon button', html: '<button class="q-icon-btn" aria-label="Icon"></button>' },
  { name: 'key (i)', html: '<button class="q-key-info" aria-label="Key">i</button>' },
]
const KEPT = [
  { name: 'primary button', html: '<button class="q-btn primary">Primary</button>' },
  { name: 'danger button', html: '<button class="q-btn danger">Danger</button>' },
]

async function mount(page: Page, controls: { name: string; html: string }[]) {
  await page.evaluate((list) => {
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;flex-wrap:wrap;align-content:flex-start;gap:20px;padding:30px;background:var(--card)'
    for (const control of list) {
      const cell = document.createElement('div')
      cell.dataset.probe = control.name
      cell.innerHTML = control.html
      host.append(cell)
    }
    document.body.append(host)
  }, controls)
}

for (const [theme, stored] of [
  ['Quantum', { theme: 'quantum', skin: 'light-bone' }],
  ['eX-Zed', { theme: 'exzed', exzedSkin: 'exzed-1d' }],
] as const) {
  test(`${theme}: an open quiet, secondary or icon button keeps its hover look; the primary and danger keep their own`, async ({ page }) => {
    await boot(page, { ...stored })
    await mount(page, [...MOUNTED, ...KEPT])
    const read = async (name: string) => {
      const selector = `[data-probe="${name}"] button`
      await page.mouse.move(0, 0)
      const rest = await look(page, selector)
      await page.locator(selector).hover()
      const hovered = await look(page, selector)
      await page.mouse.move(0, 0)
      await page.locator(selector).evaluate((button) => button.setAttribute('aria-expanded', 'true'))

      return { rest, hovered, open: await look(page, selector) }
    }
    for (const { name } of MOUNTED) {
      const seen = await read(name)
      expect(seen.open, `${name}: open is what it is under the pointer`).toEqual(seen.hovered)
    }
    for (const { name } of KEPT) {
      const seen = await read(name)
      if (theme === 'Quantum') expect(seen.open, `${name}: its own look when open`).toEqual(seen.rest)
      else expect(seen.open.ground, `${name}: not the secondary’s block`).toBe(seen.hovered.ground)
    }
  })
}

for (const [theme, stored, height] of [
  ['Quantum', { theme: 'quantum', skin: 'dark-orange' }, 36],
  ['eX-Zed', { theme: 'exzed', exzedSkin: 'exzed-1d' }, 32],
  ['eX-Zed Lotus', { theme: 'exzed', exzedSkin: 'exzed-1l' }, 32],
] as const) {
  test(`${theme}: skin menu and ⋯ menu rows are ${height}px`, async ({ page, request }) => {
    await boot(page, { ...stored })
    const list = await makeList(request, 'movie', [{ title: 'One' }])
    const rows = () =>
      page.locator('.q-pop-menu button').evaluateAll((all) =>
        all.map((button) => {
          const rect = button.getBoundingClientRect()
          const style = getComputedStyle(button)

          return {
            height: rect.height,
            width: rect.width,
            menu: button.parentElement!.getBoundingClientRect().width,
            top: rect.top,
            bottom: rect.bottom,
            font: style.fontSize,
            border: style.borderTopWidth,
            first: (button.firstElementChild?.getAttribute('class') ?? '').includes('swatch') || (button.firstElementChild?.getAttribute('class') ?? '').includes('hex'),
          }
        }),
      )
    try {
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: list.title }).click()
      await page.locator('.q-group').first().waitFor()

      await page.locator('.q-skin-btn').click()
      await page.locator('.q-pop-menu').waitFor()
      const skins = await rows()
      expect(skins.length).toBeGreaterThan(3)
      for (const row of skins) {
        expect(row.height, 'a skin row').toBe(height)
        expect(row.width, 'full width').toBe(row.menu)
        expect(row.first, 'the swatch first').toBe(true)
        if (height === 32) expect([row.font, row.border], 'a toggle chip: 16px words, a 2px frame').toEqual(['16px', '2px'])
      }
      if (height === 32) for (let i = 1; i < skins.length; i++) expect(skins[i]!.top - skins[i - 1]!.bottom, 'chips 8px apart').toBe(8)
      await page.keyboard.press('Escape')

      await page.getByRole('button', { name: 'List Actions', exact: true }).click()
      await page.locator('.q-pop-menu').waitFor()
      const actions = await rows()
      expect(actions.length).toBeGreaterThan(3)
      for (const row of actions) {
        expect(row.height, 'a ⋯ menu row').toBe(height)
        if (height === 32) expect(row.font).toBe('16px')
      }
      // Export's answers are two buttons, not menu rows: a button's 40px in both themes.
      await page.getByRole('button', { name: 'Export List' }).click()
      await page.locator('.q-pop-note + .q-pop-menu').waitFor()
      for (const row of await rows()) expect(row.height, 'an Export answer').toBe(40)
    } finally {
      await request.delete(`/api/lists/${list.id}`)
    }
  })
}

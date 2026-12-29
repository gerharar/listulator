import { expect, test, type Page } from '@playwright/test'
import { de } from '../src/locale/de.js'
import { en } from '../src/locale/en.js'
import { ru } from '../src/locale/ru.js'

/**
 * Design's D71 (2026-11-30, the owner's screenshot): the eX-Zed list toolbar must not wrap and double its height. The face is 16px per character, so with its words the toolbar is about 1,100 to
 * 1,500px long in en, ru and de (measured: en 1,108 with one facet, de 1,514 with two) and the 1080 window's body is 1,024. The ladder, each step only when the one before is not enough:
 * (1) the facets are dropdowns (they always are, H-023); (2) the filter field shrinks from 250px, never under 160px; (3) Hide Done and Collapse / Expand drop their words and become 40x40 icon blocks,
 * BOTH at once, the word being the tooltip and the accessible name, decided by measuring (not a window width: the words differ in en, ru and de), and back to words as soon as they fit;
 * (4) backstop: if it still does not fit, the right-hand group (the count, Hide Done, Collapse, the arrows) goes to the next line as one block, right-aligned, never split.
 * eX-Zed only: Quantum's proportional face fits and keeps its words at every width. In both engines.
 */
const LANGUAGES = { en, ru, de } as const

const KINDS = {
  one: { media: 'game', items: ['PS3', 'X360'].map((tag, n) => ({ title: `G${n}`, timeToConsumeMinutes: 60, group: n ? 'Two' : 'One', tags: [tag] })) },
  two: { media: 'music', items: [['Album'], ['Mini'], ['Compilation'], ['Album', 'Live']].map((tags, n) => ({ title: `T${n}`, timeToConsumeMinutes: 4, group: n % 2 ? 'Two' : 'One', tags })) },
} as const

async function openList(page: Page, theme: 'exzed' | 'quantum', language: keyof typeof LANGUAGES, kind: keyof typeof KINDS) {
  const title = `zz toolbar ladder ${theme} ${language} ${kind} ${test.info().project.name} ${Date.now()}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType: KINDS[kind].media } })).json()
  await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: KINDS[kind].items } })
  await page.setViewportSize({ width: 1620, height: 900 })
  await page.addInitScript(
    (entries) => {
      for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
    },
    Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: 'exzed-1d', language }),
  )
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator('.q-filterbar .q-hide-done').waitFor()
  await page.evaluate(() => document.fonts.ready)

  return list.id as string
}

/** What the toolbar looks like now: its height, the field's, Hide Done's and Collapse's boxes. */
const look = (page: Page) =>
  page.evaluate(() => {
    const box = (selector: string) => {
      const rect = document.querySelector(selector)!.getBoundingClientRect()

      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    }

    const bar = document.querySelector('.q-filterbar')!
    const style = getComputedStyle(bar)
    // One row: the 40px buttons, the bar's padding and its 2px rule.
    const oneRow = 40 + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth)

    return { bar: box('.q-filterbar'), field: box('.q-filter-field'), hide: box('.q-hide-done'), fold: box('.q-fold'), group: box('.q-filter-right'), oneRow }
  })

// The `field` step (words kept, the field at its least) lasts only about 80px of window width (1,350 to 1,430 in en with one facet), so that stretch is sampled every 20px: with one sample
// in it, a few pixels of different text on the runner's WebKit could leave it between two (BL-233).
const WIDTHS = [1080, 1140, 1200, 1272, 1340, 1360, 1380, 1400, 1420, 1440, 1460, 1480, 1500, 1620]

/** The window is this wide and the toolbar has looked the same for three frames running: the resize has been seen and measured, not only asked for. */
const settled = (page: Page, width: number) =>
  page
    .waitForFunction((wanted) => window.innerWidth === wanted, width)
    .then(() =>
      page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            let last = ''
            let still = 0
            const look = () => {
              const bar = document.querySelector('.q-filterbar')!.getBoundingClientRect()
              const field = document.querySelector('.q-filter-field')!.getBoundingClientRect()
              const hide = document.querySelector('.q-hide-done')!.getBoundingClientRect()
              const now = `${bar.width},${bar.height},${field.width},${hide.width}`
              still = now === last ? still + 1 : 0
              last = now
              if (still >= 3) resolve()
              else requestAnimationFrame(look)
            }
            look()
          }),
      ),
    )

/** Where a case may not fit even with icons (measured, 2026-11-30): with two facets the field, the facets and the right-hand group need about 1,000 to 1,100px at their least, against the 972px of the 1080 window's content, so they go to the backstop. */
const MAY_WRAP = new Set(['en two', 'ru two', 'de two'])

for (const [language, kind] of [['en', 'one'], ['en', 'two'], ['ru', 'two'], ['de', 'two']] as const) {
  test(`with the theme exzed in ${language} with ${kind === 'one' ? 'one facet' : 'two'}, the toolbar climbs the ladder in order from 1080 to 1620 and never splits the right-hand group`, async ({ page }) => {
    const id = await openList(page, 'exzed', language, kind)
    try {
      const words = LANGUAGES[language].quantum.list.filter
      const seen = new Set<string>()
      const trail: string[] = []

      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 })
        // The measuring runs on the resize: wait until the step has settled.
        // (The resize is seen a frame later: until then the bar may still be the last step's, wrapped. A wrapped bar with its words is never a settled one.)
        await expect
          .poll(async () => {
            const now = await look(page)

            return Math.abs(now.bar.height - now.oneRow) < 1 || now.hide.width < 50
          }, { message: `settled at ${width}` })
          .toBe(true)
        // What the bar shows before the page has drawn a frame since the resize, against what it shows after three (BL-233: an observer is delivered when the page draws, and a page at rest may not draw).
        await page.waitForFunction((wanted) => window.innerWidth === wanted, width)
        const early = await look(page)
        await settled(page, width)
        const at = await look(page)
        const icons = at.hide.width < 50
        const step = (now: typeof at) => (now.hide.width < 50 ? 'icons' : now.field.width < 249.5 ? 'field' : 'words')
        trail.push(`${width}: ${step(at)}${step(early) === step(at) ? '' : ` (before a frame: ${step(early)})`}`)
        const oneLine = Math.abs(at.bar.height - at.oneRow) < 1

        expect(at.field.width, `the field is 160 to 250 at ${width}`).toBeGreaterThanOrEqual(159.5)
        expect(at.field.width).toBeLessThanOrEqual(250.5)
        expect(at.fold.width < 50, 'Hide Done and Collapse change together, never one by one').toBe(icons)
        if (!oneLine) {
          expect(MAY_WRAP.has(`${language} ${kind}`), `${language} ${kind} wraps at ${width}`).toBe(true)
          expect(icons, 'only after the icons have been tried').toBe(true)
          expect(at.group.height, 'the right-hand group is whole, on one line').toBeCloseTo(40, 0)
        }
        if (icons) {
          seen.add('icons')
          expect(at.field.width, 'the field is at its least before the words go').toBeCloseTo(160, 0)
          expect([at.hide.width, at.hide.height, at.fold.width, at.fold.height], 'two 40px icon blocks').toEqual([40, 40, 40, 40])
        } else {
          expect(at.hide.width).toBeGreaterThan(60)
          expect(at.fold.width).toBeGreaterThan(60)
          expect(oneLine, 'with its words the toolbar is one line').toBe(true)
          seen.add(at.field.width < 249.5 ? 'field' : 'words')
        }
        expect(await page.getByRole('button', { name: words.hideDone, exact: true }).count(), 'Hide Done keeps its name').toBe(1)
        expect(await page.locator('.q-fold').getAttribute('aria-label') ?? (await page.locator('.q-fold').innerText()).trim()).toMatch(new RegExp(`^(${words.collapseAll}|${words.expandAll})$`))
      }

      if (kind === 'one' && language === 'en') {
        expect(seen.has('words'), `wide windows keep every word and the 250px field; seen: ${trail.join('; ')}`).toBe(true)
        expect(seen.has('field'), `en with one facet needs only the field to shrink in a stretch of widths; seen: ${trail.join('; ')}`).toBe(true)
      }
      expect(seen.has('icons'), `${language} with ${kind} needs the icons at 1080; seen: ${trail.join('; ')}`).toBe(true)
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

test('with the theme exzed, the icon blocks keep their words as tooltips, the pressed look and the dividers, and the words come back when there is room', async ({ page }) => {
  const id = await openList(page, 'exzed', 'de', 'two')
  try {
    await page.setViewportSize({ width: 1080, height: 900 })
    await expect.poll(async () => (await look(page)).hide.width).toBe(40)
    const hide = page.locator('.q-hide-done')
    const fold = page.locator('.q-fold')

    await hide.hover()
    await expect(page.getByRole('tooltip')).toHaveText(de.quantum.list.filter.hideDone)
    await page.mouse.move(0, 0)
    await fold.hover()
    await expect(page.getByRole('tooltip')).toHaveText(de.quantum.list.filter.collapseAll)
    await page.mouse.move(0, 0)
    await hide.click()
    await expect(hide).toHaveAttribute('aria-pressed', 'true')
    expect(await hide.evaluate((node) => getComputedStyle(node).backgroundColor), 'pressed is the same block').not.toBe('rgba(0, 0, 0, 0)')
    // The same 8px dividers: one before Hide Done, one before Collapse is not drawn (they are one group of three), one before the arrows.
    expect(await hide.evaluate((node) => getComputedStyle(node, '::before').width)).toBe('2px')

  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('with the theme exzed, the words come back as soon as they fit again', async ({ page }) => {
  const id = await openList(page, 'exzed', 'en', 'two')
  try {
    await page.setViewportSize({ width: 1080, height: 900 })
    await expect.poll(async () => (await look(page)).hide.width).toBe(40)
    await page.setViewportSize({ width: 1620, height: 900 })
    await expect.poll(async () => (await look(page)).hide.width).toBeGreaterThan(60)
    expect((await look(page)).field.width).toBeGreaterThan(159.5)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('with the theme exzed, a toolbar that cannot fit even with icons sends the right-hand group to the next line as one block, right-aligned, with no divider at a line’s edge', async ({ page }) => {
  const id = await openList(page, 'exzed', 'de', 'two')
  try {
    await page.setViewportSize({ width: 700, height: 900 })
    await expect.poll(async () => (await look(page)).hide.width).toBe(40)
    const at = await page.evaluate(() => {
      const group = document.querySelector('.q-filter-right')!.getBoundingClientRect()
      const bar = document.querySelector('.q-filterbar')!
      const inner = bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight)
      const tops = ['.q-filter-note', '.q-hide-done', '.q-fold', '.q-ends'].map((selector) => document.querySelector(selector)!.getBoundingClientRect().y)
      const field = document.querySelector('.q-filter-field')!.getBoundingClientRect()
      const lines = new Set([...bar.children].map((child) => Math.round(child.getBoundingClientRect().y)))

      return { groupTop: group.y, groupRight: group.right, inner, tops, fieldTop: field.y, lines: lines.size }
    })

    expect(at.lines, 'two lines: the field and the facets, then the group').toBe(2)
    expect(at.groupTop, 'the group is below the field').toBeGreaterThan(at.fieldTop + 20)
    expect(Math.max(...at.tops) - Math.min(...at.tops), 'one block: the count, Hide Done, Collapse and the arrows share a line').toBeLessThan(20)
    expect(at.groupRight, 'right-aligned').toBeCloseTo(at.inner, 0)
    // The group's first thing is the count, which has no divider; the dividers belong to the buttons, which are never first on a line.
    expect(await page.locator('.q-filter-right > :first-child').getAttribute('class')).toContain('q-filter-note')
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('under Quantum the toolbar keeps its words and its 250px field at every width', async ({ page }) => {
  const id = await openList(page, 'quantum', 'de', 'two')
  try {
    for (const width of [1080, 1620]) {
      await page.setViewportSize({ width, height: 900 })
      const at = await look(page)

      expect(at.field.width).toBeCloseTo(250, 0)
      expect(at.hide.width, 'Hide Done keeps its word').toBeGreaterThan(60)
      expect(at.fold.width, 'Collapse keeps its word').toBeGreaterThan(60)
    }
    expect(await page.locator('.q-filterbar').getAttribute('data-fit')).toBeNull()
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

/**
 * D74.2 (the eX-Zed canvas, 2026-12-02): Hide Done as a 40x40 icon block has the word button's looks: `ctl` at rest, `acc-dim` with `acc-ink` under the pointer, the `acc` block with `acc-ink`
 * pressed (and pressed under the pointer). Read on both forms, the words at 1620 and the icon at 1080, in Lode and in Lotus (whose `acc-dim` is blue, D70), against the skin's own roles.
 */
for (const skin of ['exzed-1d', 'exzed-1l'] as const) {
  test(`${skin}: Hide Done as an icon block has the word button's looks at rest, under the pointer and pressed`, async ({ page }) => {
    const title = `zz toolbar looks ${skin} ${test.info().project.name} ${Date.now()}`
    const list = await (await page.request.post('/api/lists', { data: { title, mediaType: KINDS.two.media } })).json()
    await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: KINDS.two.items } })
    try {
      await page.setViewportSize({ width: 1620, height: 900 })
      await page.addInitScript((entries) => {
        for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
      }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: skin, language: 'de' }))
      await page.goto('/')
      await page.locator('.q-home-row', { hasText: title }).click()
      await page.locator('.q-filterbar .q-hide-done').waitFor()
      await page.evaluate(() => document.fonts.ready)
      const role = (name: string) =>
        page.evaluate((n) => {
          const probe = document.createElement('i')
          probe.style.color = `var(${n})`
          document.body.append(probe)
          const colour = getComputedStyle(probe).color
          probe.remove()
          return colour
        }, name)
      const [ctl, acc, accDim, accInk] = await Promise.all(['--zx-ctl', '--zx-acc', '--zx-acc-dim', '--zx-acc-ink'].map(role))
      const hide = page.locator('.q-hide-done')
      const looks = () => hide.evaluate((node) => {
        const s = getComputedStyle(node)
        const icon = node.querySelector('svg')
        return { background: s.backgroundColor, border: s.borderTopColor, color: s.color, icon: icon ? getComputedStyle(icon).color : null }
      })
      const read = async () => {
        await page.mouse.move(0, 0)
        const rest = await looks()
        await hide.hover()
        const hover = await looks()
        await hide.click()
        await page.mouse.move(0, 0)
        const pressed = await looks()
        await hide.hover()
        const pressedHover = await looks()
        await hide.click()
        await page.mouse.move(0, 0)
        return { rest, hover, pressed, pressedHover }
      }

      const words = await read()
      await page.setViewportSize({ width: 1080, height: 900 })
      await expect.poll(async () => (await hide.boundingBox())!.width).toBe(40)
      const icons = await read()

      for (const [form, seen] of [['words', words], ['icon', icons]] as const) {
        expect(seen.rest.color, `${form} at rest: ctl`).toBe(ctl)
        expect([seen.hover.background, seen.hover.color], `${form} under the pointer: acc-dim and acc-ink`).toEqual([accDim, accInk])
        expect([seen.pressed.background, seen.pressed.color], `${form} pressed: the acc block`).toEqual([acc, accInk])
        expect([seen.pressedHover.background, seen.pressedHover.color], `${form} pressed under the pointer: still the acc block`).toEqual([acc, accInk])
        for (const state of ['rest', 'hover', 'pressed', 'pressedHover'] as const) if (seen[state].icon !== null) expect(seen[state].icon, `${form} ${state}: the icon is the text's colour`).toBe(seen[state].color)
      }
      // And the two forms are the same block in every state: ground, border and ink.
      for (const state of ['rest', 'hover', 'pressed', 'pressedHover'] as const) {
        const block = (seen: typeof icons.rest) => ({ background: seen.background, border: seen.border, color: seen.color })
        expect(block(icons[state]), `${state}: the icon block looks as the words do`).toEqual(block(words[state]))
      }
    } finally {
      await page.request.delete(`/api/lists/${list.id}`)
    }
  })
}

/** X-062: 120 items, so the count is at its usual width; `fresh` adds 8 new ones out of view, which brings "8 New" into the toolbar. */
async function longList(page: Page, language: keyof typeof LANGUAGES, kind: keyof typeof KINDS, fresh: boolean) {
  const title = `zz short count ${language} ${kind} ${fresh} ${test.info().project.name} ${Date.now()}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType: KINDS[kind].media } })).json()
  const items = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ ...KINDS[kind].items[i % KINDS[kind].items.length]!, title: `T ${from + i}`, group: from + i < 60 ? 'One' : 'Two' }))
  await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: items(0, fresh ? 112 : 120) } })
  if (fresh) await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: items(112, 8), arrived: true } })
  await page.setViewportSize({ width: 1184, height: 800 })
  await page.addInitScript(
    (entries) => {
      for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
    },
    Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: 'exzed-1d', language }),
  )
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator(fresh ? '.q-next-new' : '.q-filterbar .q-hide-done').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await settled(page, 1184)

  return list.id as string
}

for (const [language, kind, fresh] of [['en', 'one', true], ['de', 'one', true], ['ru', 'one', true], ['de', 'two', false]] as const) {
  test(`X-062: at 1184 in ${language} with ${kind === 'one' ? 'one facet and "8 New"' : 'two facets'}, the short count keeps the toolbar one line, and typing changes no height`, async ({ page }) => {
    const id = await longList(page, language, kind, fresh)
    try {
      const words = LANGUAGES[language].quantum.list.filter
      const bar = page.locator('.q-filterbar')
      const oneLine = await look(page)
      expect(oneLine.bar.height).toBeCloseTo(oneLine.oneRow, 0)
      // English fits with the icons alone here; German and Russian need the step after them.
      await expect(bar).toHaveAttribute('data-fit', language === 'en' ? /^(icons|short)$/ : 'short')
      const shortened = (await bar.getAttribute('data-fit')) === 'short'

      await page.locator('.q-filter-input').fill('T 1')
      const count = (await page.locator('.q-note-short').textContent())!
      const [, shown, total] = /^(\d+) \D+ (\d+)$/.exec(count)!.map(Number)
      expect(count, 'without "shown"').toBe(words.shownShort(shown!, total!))
      await expect(page.locator('.q-note-short')).toBeVisible({ visible: shortened })
      // The full sentence is still there to be read out, and only it.
      await expect(page.locator('.q-note-full')).toHaveText(words.shown(shown!, total!))
      await expect(page.locator('.q-note-short')).toHaveAttribute('aria-hidden', 'true')
      if (shortened) expect((await page.locator('.q-note-full').boundingBox())!.width).toBeLessThanOrEqual(1)
      expect((await look(page)).bar.height, 'typing moves nothing').toBeCloseTo(oneLine.bar.height, 0)

      // Back to the full form as soon as it fits.
      await page.setViewportSize({ width: 1920, height: 800 })
      await expect(bar).not.toHaveAttribute('data-fit', 'short')
      expect((await page.locator('.q-note-full').boundingBox())!.width).toBeGreaterThan(60)
      await expect(page.locator('.q-note-short')).toBeHidden()
    } finally {
      await page.request.delete(`/api/lists/${id}`)
    }
  })
}

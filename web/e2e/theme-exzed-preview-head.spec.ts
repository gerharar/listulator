import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

/**
 * eX-Zed's Preview against the Preview board (57.12o: PV1 to PV4, D65 answer 7), on the real screen, in both engines and all six skins. **The head's rule and the footer's are 2px `frame` lines inset 24px
 * from the window (not the window's full width) (PV1); the head is `24px 24px 16px` with the kicker 8px over the title, 8px of gap between its buttons and 24px between them and the titles (PV2);
 * the loading line is a 24px spinner and its words 8px after it in `ink2` on a 24px line, 24px from every side (PV3); the error block and the empty block stop at 720px, 24px from every side, and
 * [Retry] is 16px under their words (PV4).** The Search tab's progress line is `ink2` too. (57.12o drew both in `ctl` from the board's `dim ctlc`; D66, 2026-11-29: `ctlc` was design's error on the boards, what only informs is `ink2`.) Quantum is not touched.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l'] as const

const items = Array.from({ length: 6 }, (_, n) => ({ title: `Episode ${n}`, externalRef: `pv:${n}`, year: 1990 + n, timeToConsumeMinutes: 46 + n, group: `Volume ${Math.floor(n / 3)}` }))
type Answer = 'ok' | 'pending' | 'fail' | 'empty'

async function openPreview(page: Page, skin: string, answer: Answer) {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.route('**/api/media-types/music/search**', (route) => route.fulfill({ json: { sources: [{ externalRef: 'pv-1', title: 'Preview source', detail: 'Group · XX', itemCount: 6 }] } }))
  await page.route('**/api/media-types/music/expansion**', (route) => {
    if (!route.request().url().includes('items=true')) return route.fulfill({ json: { itemCount: 6 } })
    if (answer === 'pending') return new Promise<void>(() => undefined)
    if (answer === 'fail') return route.fulfill({ status: 500, json: { message: 'List Vault took too long to answer' } })
    return route.fulfill({ json: { itemCount: answer === 'empty' ? 0 : 6, status: 'complete', items: answer === 'empty' ? [] : items } })
  })
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
    } catch {
      return
    }
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme: 'exzed', exzedSkin: skin }))
  await page.goto('/')
  await page.getByRole('button', { name: q.home.newList }).click()
  await page.locator('.q-tile', { hasText: /^Music/ }).click()
  await page.getByLabel(q.search.queryLabel('MusicBrainz'), { exact: true }).fill('preview')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.locator('.q-result').first().click()
  await page.getByRole('button', { name: 'Preview', exact: true }).first().click()
  await page.locator('.q-preview-head').waitFor()
  await page.evaluate(() => document.fonts.ready)
}

const token = (page: Page, name: string) =>
  page.evaluate((n) => {
    const probe = document.createElement('i')
    probe.style.color = `var(${n})`
    document.body.append(probe)
    const colour = getComputedStyle(probe).color
    probe.remove()

    return colour
  }, name)
const near = (actual: number, expected: number, what: string) => expect(Math.abs(actual - expected), `${what}: ${actual} against ${expected}`).toBeLessThanOrEqual(0.75)

for (const skin of SKINS) {
  test(`${skin}: the head's rule and the footer's are 2px frame lines inset 24px, not the window's full width (PV1)`, async ({ page }) => {
    await openPreview(page, skin, 'ok')
    await page.locator('.q-preview-row').first().waitFor()
    const frame = await token(page, '--zx-frame')
    const at = await page.evaluate(() => {
      const pseudo = (selector: string, which: '::before' | '::after') => {
        const node = document.querySelector(selector)!
        const style = getComputedStyle(node, which)

        return { display: style.display, height: style.height, width: parseFloat(style.width), background: style.backgroundColor, marginBottom: style.marginBottom, inner: node.clientWidth }
      }
      const head = getComputedStyle(document.querySelector('.q-preview-head')!)
      const foot = getComputedStyle(document.querySelector('.q-preview-footer')!)

      return {
        head: { border: head.borderBottomWidth, pad: [head.paddingTop, head.paddingRight, head.paddingBottom, head.paddingLeft] },
        headRule: pseudo('.q-preview-head', '::after'),
        foot: { border: foot.borderTopWidth, pad: [foot.paddingTop, foot.paddingRight, foot.paddingBottom, foot.paddingLeft] },
        footRule: pseudo('.q-preview-footer', '::before'),
      }
    })

    expect(at.head.border, 'the head has no border: its rule is its own line').toBe('0px')
    expect(at.head.pad, 'the head: 24px above and at the sides').toEqual(['24px', '24px', '0px', '24px'])
    expect([at.headRule.display, at.headRule.height, at.headRule.background], 'the head rule: a 2px frame line').toEqual(['block', '2px', frame])
    near(at.headRule.width, at.headRule.inner - 48, 'the head rule is the head’s width less 24px each side')
    expect(at.foot.border, 'the footer has no border').toBe('0px')
    expect(at.foot.pad, 'the footer: no padding above (its rule, then 12px), 16px below, 24px at the sides').toEqual(['0px', '24px', '16px', '24px'])
    expect([at.footRule.display, at.footRule.height, at.footRule.background, at.footRule.marginBottom], 'the footer rule: a 2px frame line, 12px over the words').toEqual(['block', '2px', frame, '12px'])
    near(at.footRule.width, at.footRule.inner - 48, 'the footer rule is the footer’s width less 24px each side')
  })

  test(`${skin}: the head is 24px 24px 16px, the kicker 8px over the title, the buttons 8px apart and 24px from the titles (PV2)`, async ({ page }) => {
    await openPreview(page, skin, 'ok')
    await page.locator('.q-preview-row').first().waitFor()
    const at = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
      const style = (selector: string) => getComputedStyle(document.querySelector(selector)!)
      const buttons = [...document.querySelectorAll('.q-preview-actions > *')].map((el) => el.getBoundingClientRect())

      return {
        top: { gap: style('.q-preview-top').columnGap, padBottom: style('.q-preview-top').paddingBottom },
        kickerToTitle: rect('.q-preview-title').top - rect('.q-preview-titles .q-kicker').bottom,
        titleToSummary: rect('.q-preview-summary').top - rect('.q-preview-title').bottom,
        actionsGap: style('.q-preview-actions').columnGap,
        between: buttons[1]!.left - buttons[0]!.right,
        toTitles: rect('.q-preview-actions').left - rect('.q-preview-titles').right,
      }
    })

    expect(at.top.padBottom, 'the top row is 16px above the head rule').toBe('16px')
    expect(at.top.gap, '24px between the titles and the buttons').toBe('24px')
    near(at.kickerToTitle, 8, 'the kicker to the title')
    near(at.titleToSummary, 8, 'the title to its summary')
    expect(at.actionsGap, '8px between the buttons').toBe('8px')
    near(at.between, 8, 'the first button to the next')
    expect(at.toTitles, 'the buttons are 24px or more from the titles').toBeGreaterThanOrEqual(24)
  })

  test(`${skin}: the loading line is a 24px spinner and its words 8px after it in ink2 on a 24px line, 24px from every side (PV3)`, async ({ page }) => {
    await openPreview(page, skin, 'pending')
    const line = page.locator('.q-preview-progress')
    await line.waitFor()
    const ink2 = await token(page, '--zx-ink2')
    const at = await line.evaluate((node) => {
      const style = getComputedStyle(node)
      const spinner = node.querySelector('.q-spinner')!.getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(node.lastElementChild!)

      return {
        margin: [style.marginTop, style.marginRight, style.marginBottom, style.marginLeft],
        gap: style.columnGap,
        minHeight: style.minHeight,
        colour: style.color,
        font: [style.fontSize, style.lineHeight],
        spinner: [spinner.width, spinner.height],
        toWords: range.getBoundingClientRect().left - spinner.right,
        height: node.getBoundingClientRect().height,
      }
    })

    expect(at.margin, '24px from every side').toEqual(['24px', '24px', '24px', '24px'])
    expect(at.gap, '8px between the spinner and its words (the Spinner card’s)').toBe('8px')
    expect(at.minHeight, 'no minimum height of its own').toBe('0px')
    expect(at.colour, 'ink2: it only informs (D47, D66)').toBe(ink2)
    expect(at.font, '16px on a 24px line').toEqual(['16px', '24px'])
    expect(at.spinner, 'a 24px spinner').toEqual([24, 24])
    near(at.toWords, 8, 'the spinner to its words')
    near(at.height, 24, 'the line’s height')
  })

  test(`${skin}: the error block and the empty block stop at 720px, 24px from every side, and [Retry] is 16px under the words (PV4)`, async ({ page }) => {
    await openPreview(page, skin, 'fail')
    const block = page.locator('.q-preview-body > .q-error-block')
    await block.waitFor()
    const read = () =>
      block.evaluate((node) => {
        const style = getComputedStyle(node)
        const last = [...node.querySelectorAll('p, b')].at(-1)!.getBoundingClientRect()
        const button = node.querySelector('.q-btn')?.getBoundingClientRect()

        return {
          margin: [style.marginTop, style.marginRight, style.marginBottom, style.marginLeft],
          maxWidth: style.maxWidth,
          width: node.getBoundingClientRect().width,
          toButton: button ? button.top - last.bottom : null,
          button: button ? button.height : null,
        }
      })

    const failed = await read()
    expect(failed.margin, '24px from every side').toEqual(['24px', '24px', '24px', '24px'])
    expect(failed.maxWidth, 'a cap of 720px').toBe('720px')
    near(failed.width, 720, 'the block')
    near(failed.toButton!, 16, '[Retry] under the words')
    expect(failed.button, '[Retry] is a 40px button').toBe(40)
  })

  test(`${skin}: the empty block stops at 720px and is 24px from every side (PV4)`, async ({ page }) => {
    await openPreview(page, skin, 'empty')
    const block = page.locator('.q-preview-body > .q-error-block')
    await block.waitFor()
    const at = await block.evaluate((node) => {
      const style = getComputedStyle(node)

      return { margin: [style.marginTop, style.marginRight, style.marginBottom, style.marginLeft], maxWidth: style.maxWidth, width: node.getBoundingClientRect().width }
    })

    expect(at.margin).toEqual(['24px', '24px', '24px', '24px'])
    expect(at.maxWidth).toBe('720px')
    near(at.width, 720, 'the block')
  })
}

import { expect, test, type Page } from '@playwright/test'
import { useHomeFixture } from './fixtures.js'

/** Task 70.3 (M-004), in both engines: Moebius sets its own three families at design's sizes, and no other theme asks for one of its files. Reads only. */
const MOEBIUS_FONT = /\/(jura|geologica|ibm-plex-mono)-[^/]*\.woff2/

async function open(page: Page, preferences: Record<string, string>) {
  const fonts: string[] = []
  page.on('request', (request) => {
    if (MOEBIUS_FONT.test(request.url())) fonts.push(request.url())
  })
  await useHomeFixture(page)
  await page.addInitScript((entries) => {
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries(preferences))
  await page.goto('/')
  await expect(page.locator('.q-home-row').first()).toBeVisible({ timeout: 15_000 })
  await page.evaluate(() => document.fonts.ready)
  return fonts
}

const type = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((node) => {
    const style = getComputedStyle(node)
    return { family: style.fontFamily.split(',')[0]!.replaceAll('"', ''), size: style.fontSize, weight: style.fontWeight }
  })

test('a screen’s title is Jura 32px, a row’s name Geologica 16px and its count Plex Mono 15px, drawn from the files', async ({ page }) => {
  const fonts = await open(page, { theme: 'moebius', moebiusSkin: 'moebius-01' })

  expect(await type(page, '.q-home-title')).toEqual({ family: 'Jura', size: '32px', weight: '600' })
  expect(await type(page, '.q-home-row .title')).toEqual({ family: 'Geologica', size: '16px', weight: '400' })
  expect(await type(page, '.q-home-count')).toEqual({ family: 'IBM Plex Mono', size: '15px', weight: '500' })

  for (const name of ['jura-latin-600', 'geologica-latin-400', 'ibm-plex-mono-latin-500']) {
    await expect.poll(() => fonts.filter((url) => url.includes(name)).length, name).toBeGreaterThan(0)
  }
  expect(await page.evaluate(() => [...document.fonts].filter((face) => face.status === 'error').length)).toBe(0)
})

for (const [theme, preferences] of [
  ['Quantum', {}],
  ['eX-Zed', { theme: 'exzed' }],
] as const) {
  test(`${theme} asks for no Moebius font`, async ({ page }) => {
    expect(await open(page, preferences)).toEqual([])
  })
}

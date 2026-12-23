import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * H-052 (Quantum only, CSS only): every text link to a web page is underlined at rest. `.q-about-link` and `.q-list-linkback a` are underlined as `.q-about-credit-link` is, `.q-keycard-link` in `--c-link-underline`
 * at rest and `--c-link-hover` on hover with its words staying ink2; the look is a 3px offset, and only the underline changes on hover. eX-Zed draws its own links (a dotted bar, the highlight) and stays identical:
 * none of them has a text decoration.
 *
 * The links are the classes' own, set into the page by hand: their rules depend on the class and the theme, not on the screen that draws them.
 */
const LINKS = [
  { cls: 'q-about-credit-link', ink: '--c-link-ink' },
  { cls: 'q-about-link', ink: '--c-link-ink' },
  { cls: 'q-keycard-link', ink: '--c-link-quiet-ink' },
  { cls: 'q-list-linkback', ink: '--c-link-quiet-ink' },
] as const

async function boot(page: Page, theme: 'quantum' | 'exzed') {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript((entries) => {
    if (sessionStorage.getItem('__seeded')) return
    sessionStorage.setItem('__seeded', '1')
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ skin: 'dark-orange', reducedMotion: 'true', theme, exzedSkin: 'exzed-1d' }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.evaluate(() => {
    const host = document.createElement('div')
    host.id = 'links'
    host.style.cssText = 'position:fixed;left:40px;top:40px;display:flex;flex-direction:column;gap:20px;z-index:99999'
    host.innerHTML = `
      <a href="#" class="q-about-credit-link" data-case="q-about-credit-link">Changelog</a>
      <a href="#" class="q-about-link" data-case="q-about-link">themoviedb.org</a>
      <a href="#" class="q-keycard-link" data-case="q-keycard-link">Get a key</a>
      <p class="q-list-linkback"><a href="#" data-case="q-list-linkback">List Vault</a></p>`
    document.body.appendChild(host)
  })
}

const read = (link: Locator) =>
  link.evaluate((element) => {
    const style = getComputedStyle(element)

    return { line: style.textDecorationLine, color: style.textDecorationColor, offset: style.textUnderlineOffset, ink: style.color }
  })

/** What a token resolves to as a colour, read the way the page reads it. */
const resolved = (page: Page, token: string) =>
  page.evaluate((name) => {
    const probe = document.createElement('i')
    probe.style.color = `var(${name})`
    document.body.appendChild(probe)
    const value = getComputedStyle(probe).color
    probe.remove()

    return value
  }, token)

test.describe('Quantum: a text link to a web page is underlined at rest (H-052)', () => {
  test.beforeEach(async ({ page }) => boot(page, 'quantum'))

  for (const { cls, ink } of LINKS) {
    test(`${cls}: a 3px offset, --c-link-underline at rest, --c-link-hover on hover, the words do not change`, async ({ page }) => {
      const link = page.locator(`[data-case="${cls}"]`)
      const rest = await read(link)
      expect(rest.line).toBe('underline')
      expect(rest.offset).toBe('3px')
      expect(rest.color).toBe(await resolved(page, '--c-link-underline'))
      expect(rest.ink).toBe(await resolved(page, ink))

      await link.hover()
      const hovered = await read(link)
      expect(hovered.line).toBe('underline')
      expect(hovered.color).toBe(await resolved(page, '--c-link-hover'))
      expect(hovered.ink, 'only the underline changes').toBe(rest.ink)
    })
  }
})

test.describe('eX-Zed: its links draw no text decoration, as before', () => {
  test.beforeEach(async ({ page }) => boot(page, 'exzed'))

  for (const { cls } of LINKS) {
    test(`${cls}: no underline at rest or on hover`, async ({ page }) => {
      const link = page.locator(`[data-case="${cls}"]`)
      expect((await read(link)).line).toBe('none')
      await link.hover()
      expect((await read(link)).line).toBe('none')
    })
  }
})

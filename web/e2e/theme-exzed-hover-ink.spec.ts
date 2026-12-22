import { expect, test, type Page } from '@playwright/test'

/**
 * BL-171's sweep: under eX-Zed, every control that lights under the pointer keeps its words readable on what it lights to. The Quantum rules for these paint the highlight and say
 * nothing of ink (the platform rows and the Type list's flag once read white on white), and an eX-Zed rule is meant to say it: so each control is mounted as the app draws it, hovered,
 * and every piece of text or icon in it is read against the ground it stands on, 3:1 at the least. In all six skins (Glemt's highlight is white, the worst case) and both engines.
 */
const SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l']

interface Control {
  name: string
  html: string
  /** What is hovered, inside its cell. */
  pick: string
}

const CONTROLS: Control[] = [
  { name: 'header skin button', html: '<button class="q-skin-btn" aria-label="x">Skin <span class="q-skin-caret">v</span></button>', pick: 'button' },
  { name: 'skin menu row', html: '<div class="q-pop-menu"><button><span class="q-zx-swatch"></span>Row</button></div>', pick: 'button' },
  { name: 'skin menu current row', html: '<div class="q-pop-menu"><button aria-current="true"><span class="q-zx-swatch"></span>Row</button></div>', pick: 'button' },
  { name: 'secondary button', html: '<button class="q-btn">Secondary</button>', pick: 'button' },
  { name: 'quiet button', html: '<button class="q-btn quiet">Quiet</button>', pick: 'button' },
  { name: 'icon button', html: '<button class="q-icon-btn" aria-label="x">i</button>', pick: 'button' },
  { name: 'rail entry', html: '<nav class="q-rail"><button class="q-rail-entry"><span class="tick">✓</span><span class="name">Main</span><span class="count">3/9</span></button></nav>', pick: '.q-rail-entry' },
  { name: 'rail entry, complete', html: '<nav class="q-rail"><button class="q-rail-entry complete"><span class="tick">✓</span><span class="name">Main</span><span class="count">9/9</span></button></nav>', pick: '.q-rail-entry' },
  { name: 'rail toggle', html: '<nav class="q-rail"><button class="q-rail-toggle">«</button></nav>', pick: 'button' },
  { name: 'rail stub', html: '<nav class="q-rail"><div class="q-rail-stub"><button class="q-rail-toggle">»</button><span class="label">Groups</span></div></nav>', pick: '.q-rail-stub' },
  { name: 'tired option', html: '<div class="q-tired-picker"><div class="options"><button class="option">Option</button></div></div>', pick: 'button' },
  { name: 'tired option, current', html: '<div class="q-tired-picker"><div class="options"><button class="option current">Option</button></div></div>', pick: 'button' },
  { name: 'platform source button', html: '<div class="q-platpanel-source"><span>Source says PS4</span><button>Reset</button></div>', pick: 'button' },
  { name: 'vault card', html: '<button class="q-vault-card"><span class="q-vault-title">All UFC Events</span><span class="q-vault-meta">757 items</span></button>', pick: 'button' },
  { name: 'search result', html: '<div class="q-result"><span class="chev">›</span><span class="main"><span class="line1"><span class="title">Heat</span></span><span class="meta">1995</span></span><span class="n">3</span></div>', pick: '.q-result' },
  { name: 'About TMDB row', html: '<ul><li class="q-about-source q-about-tmdb"><button class="q-about-source-name q-about-toggle">TMDB</button></li></ul>', pick: '.q-about-tmdb' },
  { name: 'platform row', html: '<div class="q-platpanel"><button class="q-platpanel-row"><span class="q-platpanel-box"></span><span class="q-platpanel-code">PS4</span><span class="q-platpanel-name">PlayStation 4</span></button></div>', pick: '.q-platpanel-row' },
  { name: 'tabs', html: '<div class="q-tabs"><button>Tab</button></div>', pick: 'button' },
  { name: 'help row button', html: '<div class="q-help-row"><button class="q-btn quiet">Help</button></div>', pick: 'button' },
]

async function boot(page: Page, skin: string, mount = true) {
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.addInitScript((entries) => {
    for (const [key, value] of entries as [string, string][]) localStorage.setItem(key, value)
  }, Object.entries({ reducedMotion: 'true', theme: 'exzed', exzedSkin: skin }))
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  if (!mount) return
  await page.evaluate((list) => {
    const host = document.createElement('div')
    host.id = 'ink-probe'
    host.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;flex-wrap:wrap;align-content:flex-start;gap:14px 18px;padding:20px;background:var(--zx-paper)'
    for (const control of list) {
      const cell = document.createElement('div')
      cell.dataset.probe = control.name
      cell.innerHTML = control.html
      host.append(cell)
    }
    document.body.append(host)
  }, CONTROLS)
}

/** Every piece of text or icon in the hovered control, its colour against the ground it stands on (WCAG's ratio). */
const readings = (page: Page, name: string, pick: string) =>
  page.evaluate(
    ([probe, selector]) => {
      const root = (probe === '' ? document.querySelector(selector) : document.querySelector(`[data-probe="${probe}"] ${selector}`)) as HTMLElement
      const channels = (css: string) => (/rgba?\(([^)]+)\)/.exec(css)!.at(1)!.split(',').map((part) => parseFloat(part)) as number[])
      const luminance = (c: number[]) => {
        const f = (v: number) => {
          const s = v / 255
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
        }
        return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!)
      }
      const groundOf = (element: Element): string => {
        for (let node: Element | null = element; node; node = node.parentElement) {
          const colour = getComputedStyle(node).backgroundColor
          if (channels(colour)[3] !== 0) return colour
        }
        return 'rgb(0, 0, 0)'
      }
      const out: { part: string; ink: string; ground: string; ratio: number }[] = []
      for (const element of [root, ...root.querySelectorAll('*')]) {
        const hasText = [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim() !== '')
        if (!hasText && element.tagName.toLowerCase() !== 'svg') continue
        const ink = getComputedStyle(element).color
        const ground = groundOf(element)
        const [a, b] = [luminance(channels(ink)), luminance(channels(ground))]
        out.push({ part: (element as HTMLElement).className?.toString() || element.tagName, ink, ground, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) })
      }

      return out
    },
    [name, pick] as const,
  )

for (const skin of SKINS) {
  test(`${skin}: every control's words stay readable on the ground they light to`, async ({ page }) => {
    await boot(page, skin)
    const lines: string[] = []
    for (const control of CONTROLS) {
      await page.mouse.move(0, 0)
      await page.locator(`[data-probe="${control.name}"] ${control.pick}`).hover()
      await page.waitForTimeout(60)
      for (const reading of await readings(page, control.name, control.pick)) {
        if (reading.ratio < 3) lines.push(`${control.name} › ${reading.part}: ${reading.ink} on ${reading.ground} is ${reading.ratio.toFixed(2)}:1`)
      }
    }
    expect(lines, 'readings under 3:1 under the pointer').toEqual([])
  })
}

for (const skin of SKINS) {
  test(`${skin}: a Home row under the pointer keeps its words readable on the ground it lights to`, async ({ page }) => {
    await boot(page, skin, false)
    await page.mouse.move(0, 0)
    await page.locator('.q-home-row').first().hover()
    await page.waitForTimeout(60)
    const bad = (await readings(page, '', '.q-home-row')).filter((reading) => reading.ratio < 3)
    expect(bad, 'readings under 3:1 under the pointer').toEqual([])
  })
}

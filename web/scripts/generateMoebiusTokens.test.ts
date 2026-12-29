import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { customProperties, read, stylesheets } from '../src/styles/theme/cssGuard.js'
import {
  generateMoebiusTokenCss,
  MOEBIUS_OUTPUT_PATH,
  MOEBIUS_TOKENS_JSON_PATH,
  writeMoebiusTokens,
  type MoebiusTokens,
} from './generateMoebiusTokens.js'

/** Two skins, and roles of each kind: a skin's slot, one with a remark, a slot in words, and one the generator has its own value for. */
function fixture(): MoebiusTokens {
  return {
    color: {
      tokens: [
        { name: 'danger', value: '#e0432a' },
        { name: 's01-paper', value: '#f4e0b0' },
        { name: 's01-ink', value: '#151009' },
        { name: 's01-onB', value: '{s01-ink}' },
        { name: 's02-paper', value: '#000001' },
        { name: 's02-ink', value: '#000002' },
        { name: 's02-onB', value: '{s02-paper}' },
      ],
      roles: {
        groups: [
          {
            roles: [
              { name: 'c-header', slots: { ground: 'sNN-paper', ink: 'sNN-ink (on paper)' } },
              { name: 'c-danger', slots: { ground: 'danger' } },
              { name: 'c-current', slots: { ink: '(unchanged; the entry is bold)' } },
              { name: 'c-hover', slots: { ground: '(the element’s own ink at 18%: semi-transparent paper)' } },
            ],
          },
        ],
      },
    },
  }
}

describe('generateMoebiusTokenCss', () => {
  const css = generateMoebiusTokenCss(fixture())

  it('gives each skin its palette under its number, an alias followed as a var, the first doubling as the theme’s default', () => {
    expect(css).toContain(
      [
        'html.theme-moebius, html[data-theme="moebius-01"], html [data-theme="moebius-01"] {',
        '  --mb-paper: #f4e0b0;',
        '  --mb-ink: #151009;',
        '  --mb-onB: var(--mb-ink);',
        '}',
        'html[data-theme="moebius-02"], html [data-theme="moebius-02"] {',
        '  --mb-paper: #000001;',
        '  --mb-ink: #000002;',
        '  --mb-onB: var(--mb-paper);',
        '}',
      ].join('\n'),
    )
    expect(css).not.toMatch(/s0\d/)
  })

  it('gives each role slot its value once for all skins: the skin’s colour, the one red, its own value for words, or none', () => {
    const roles = customProperties(css)

    expect(roles.get('--c-header-ground')).toEqual(['var(--mb-paper)'])
    expect(roles.get('--c-header-ink')).toEqual(['var(--mb-ink)'])
    expect(roles.get('--c-danger-ground')).toEqual(['var(--mb-danger)'])
    expect(roles.get('--c-current-ink')).toEqual(['initial'])
    expect(roles.get('--c-hover-ground')).toEqual(['color-mix(in srgb, currentColor 18%, transparent)'])
    expect(roles.get('--mb-danger')).toEqual(['#e0432a'])
  })

  it('refuses a slot it cannot read, naming it, so a change in design’s file is not passed over', () => {
    const tokens = fixture()
    tokens.color.roles.groups[0]!.roles.push({ name: 'c-new', slots: { ground: 'whatever fits' } })

    expect(() => generateMoebiusTokenCss(tokens)).toThrow(/c-new\.ground.*whatever fits/s)
  })

  it('refuses a skin that lacks a colour the first one has', () => {
    const tokens = fixture()
    tokens.color.tokens = tokens.color.tokens.filter((token) => token.name !== 's02-ink')

    expect(() => generateMoebiusTokenCss(tokens)).toThrow(/moebius-02.*ink/s)
  })
})

describe('the page’s colour scheme (M-002)', () => {
  it('is dark in Moebius, and light in Altair (12) and Barren (13)', () => {
    const tokens = fixture()
    tokens.color.tokens.push({ name: 's12-paper', value: '#ffffff' }, { name: 's12-ink', value: '#000000' }, { name: 's12-onB', value: '{s12-ink}' })
    const css = generateMoebiusTokenCss(tokens)

    expect(css).toMatch(/html\.theme-moebius \{\s*color-scheme: dark;/)
    expect(css).toContain('html[data-theme="moebius-12"], html [data-theme="moebius-12"] {\n  color-scheme: light;')
    expect(css.match(/color-scheme: light/g)).toHaveLength(1)
  })
})

describe('writeMoebiusTokens', () => {
  let folder: string
  beforeEach(() => (folder = mkdtempSync(join(tmpdir(), 'moebius-tokens-'))))
  afterEach(() => rmSync(folder, { recursive: true, force: true }))
  const log = () => {}

  it('writes from the tokens, keeps the committed file without them, and fails without either', () => {
    const input = join(folder, 'tokens.json')
    const output = join(folder, 'out.css')
    expect(() => writeMoebiusTokens({ input, output, log })).toThrow(/tokens\.json.*out\.css/s)

    writeFileSync(input, JSON.stringify(fixture()))
    expect(writeMoebiusTokens({ input, output, log })).toBe('generated')
    expect(readFileSync(output, 'utf8')).toBe(`${generateMoebiusTokenCss(fixture())}\n`)

    rmSync(input)
    expect(writeMoebiusTokens({ input, output, log })).toBe('kept')
    expect(existsSync(output)).toBe(true)
  })
})

describe('the committed moebius-tokens.css (70.1)', () => {
  const css = read('styles/theme/moebius-tokens.css')
  const values = customProperties(css)
  const contract = customProperties(read('styles/theme/contract.css'))
  const SKINS = Array.from({ length: 13 }, (_, i) => `moebius-${String(i + 1).padStart(2, '0')}`)
  const skinBlock = (skin: string) => new RegExp(`html \\[data-theme="${skin}"\\] \\{[^}]*\\}`).exec(css)?.[0] ?? ''

  it.skipIf(!existsSync(MOEBIUS_TOKENS_JSON_PATH))('is what design’s tokens generate', () => {
    const tokens = JSON.parse(readFileSync(MOEBIUS_TOKENS_JSON_PATH, 'utf8')) as MoebiusTokens

    expect(readFileSync(MOEBIUS_OUTPUT_PATH, 'utf8')).toBe(`${generateMoebiusTokenCss(tokens)}\n`)
  })

  it('draws what is chosen in its own colour, stronger than the tile under the pointer, with words that still read (BL-286, M-008)', () => {
    const roles = customProperties(css)
    expect(roles.get('--c-selected-ground')).toEqual(['var(--mb-selected)'])
    expect(roles.get('--selected')).toEqual(['var(--mb-selected)'])
    expect(roles.get('--c-pick-ground')).toEqual(['var(--mb-hover)'])

    const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
    }
    const contrast = (a: number[], b: number[]) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
      return (hi! + 0.05) / (lo! + 0.05)
    }
    for (const skin of SKINS) {
      const block = customProperties(skinBlock(skin))
      const colour = (name: string): string => {
        const value = block.get(`--mb-${name}`)![0]!
        const alias = /^var\(--mb-(\w+)\)$/.exec(value)?.[1]
        return alias ? colour(alias) : value
      }
      const [chosen, words] = [channels(colour('selected')), channels(colour('text'))]
      const washed = chosen.map((c, i) => c * 0.82 + words[i]! * 0.18)
      expect(colour('selected'), skin).not.toBe(colour('hover'))
      expect(contrast(words, chosen), `${skin} at rest`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(words, washed), `${skin} under the pointer`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('has thirteen skins with the same colours, each a solid #rrggbb or another of the skin’s', () => {
    const names = [...customProperties(skinBlock(SKINS[0]!)).keys()]
    expect(names).toHaveLength(18)
    for (const skin of SKINS) {
      const block = customProperties(skinBlock(skin))
      expect([...block.keys()], skin).toEqual(names)
      for (const [name, [value]] of block) {
        expect(value, `${skin} ${name}`).toMatch(/^(#[0-9a-f]{6}|var\(--mb-[\w-]+\))$/i)
        const alias = /^var\((--mb-[\w-]+)\)$/.exec(value!)?.[1]
        if (alias) expect(names, `${skin} ${name}`).toContain(alias)
      }
    }
  })

  it('gives a value to every role token the app reads (all those of the contract), and names no other', () => {
    const roles = (map: Map<string, string[]>) => [...map.keys()].filter((name) => name.startsWith('--c-')).sort()

    expect(roles(values)).toEqual(roles(contract))
  })

  it('gives a value to every palette name a shared stylesheet still reads; Quantum’s own art, which Moebius does not draw, is left out', () => {
    const palette = new Set(customProperties(read('styles/quantum/tokens.css').split('}')[0]!).keys())
    const art = ['styles/quantum/tokens.css', 'styles/theme/contract.css', 'components/quantum/Atmosphere/Atmosphere.css', 'components/quantum/HeaderPlate/HeaderPlate.css', 'components/quantum/art/CategoryArt.css']
    const unset = new Set<string>()
    for (const file of stylesheets()) {
      if (art.includes(file) || file.includes('styles/theme/exzed')) continue
      for (const match of read(file).matchAll(/var\((--[A-Za-z0-9]+)\)/g)) {
        if (palette.has(match[1]!) && !values.has(match[1]!)) unset.add(match[1]!)
      }
    }

    expect([...unset]).toEqual([])
  })

  it('reads no colour of its own that it does not define', () => {
    const own = [...css.matchAll(/var\((--mb-[\w-]+)\)/g)].map((match) => match[1]!)

    expect([...new Set(own)].filter((name) => !values.has(name))).toEqual([])
  })
})

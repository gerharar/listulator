import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { customProperties, read } from './cssGuard.js'

/**
 * Task 70.3 (M-004): Moebius's fonts and the ten type roles, held to design's `tokens.json` snapshot, and the font files to the design system
 * (version `1798285540-e91f`) byte for byte.
 */
// docs/ is a private repo that a public clone and CI do not have: what compares with the snapshot runs wherever it is.
const snapshot = join(import.meta.dirname, '../../../../docs/design/claude-design/moebius/tokens.json')
const tokens = (existsSync(snapshot) ? JSON.parse(readFileSync(snapshot, 'utf8')) : { type: { fonts: [], groups: [] } }) as {
  type: {
    fonts: { family: string; file: string; weight: string; style: string; unicodeRange: string }[]
    groups: { styles: { name: string; fontSize: string; lineHeight: number; fontWeight: number; letterSpacing?: string }[] }[]
  }
}
const moebius = customProperties(read('styles/theme/moebius.css'))
const styles = tokens.type.groups.flatMap((group) => group.styles)

const SHA256: Record<string, string> = {
  'geologica-cyrillic-400-normal.woff2': 'f3628aa3cac37a7f2ffdbac564da86b423223c59e7b248435fdfc742460c2bb0',
  'geologica-cyrillic-500-normal.woff2': '5af5f5a43f700b55181a071e30736183d4d69ae2ddb393354cefcf72f04a0fb5',
  'geologica-cyrillic-600-normal.woff2': '895383c18d19c3ef6966e750d306f3c43b63895a4f8914addd64b0a7c21993a3',
  'geologica-cyrillic-ext-400-normal.woff2': '176f588ebdadf64ae74a2121f0bb8b55c34ed5b6460a82b69d14433c399af20a',
  'geologica-cyrillic-ext-500-normal.woff2': 'e0edf651423e3734e68574cddfe44f2da35c9254af4e87d59cd4c84004c68973',
  'geologica-cyrillic-ext-600-normal.woff2': '048feb98e8e7702ace31e5153629a36b6bc028a4f0398fb32784dfbf7e9ad5a7',
  'geologica-latin-400-normal.woff2': 'e3aae6d6a83f513fccd065304747817348774e7a48cc071d28e579e6e8f80267',
  'geologica-latin-500-normal.woff2': 'ea1093e7b574df68e042c2e67bd47a48b51e17913f1a376a22a0f127b585ef25',
  'geologica-latin-600-normal.woff2': 'a910522acef392fe5db3b9d82e1e928e51193baef781ac6a53276a87168026a3',
  'geologica-latin-ext-400-normal.woff2': '6f4ca371e39d0470d83026f7d644732f174712e64262b1bbc4ad971de7bd4a51',
  'geologica-latin-ext-500-normal.woff2': '425b0463700ba68986c183d6517b793c15d37dca861e59404f189da49d7445bb',
  'geologica-latin-ext-600-normal.woff2': 'e6370b8aeb1cb403d05c14e7a9557aca59d2ad8b636bb20f5c66d24438b48905',
  'ibm-plex-mono-cyrillic-400-normal.woff2': '7635422bd10ddbbcb0e0caa1154b928298f5c8319b8c00b30978d4395f4783ce',
  'ibm-plex-mono-cyrillic-500-normal.woff2': '1d89462e86cb8e87e7e9d6f6635605bd7c3081baca6caaecee84916bf7b60edc',
  'ibm-plex-mono-cyrillic-ext-400-normal.woff2': 'f8c22ec1804bd6966b70f43ac7c327025645b4c09597117fca2a5a6c750106fe',
  'ibm-plex-mono-cyrillic-ext-500-normal.woff2': '3febe5c7f22e4b07b4552738673c3dbe8bced2dc5f48b866edf7ccd9552d109a',
  'ibm-plex-mono-latin-400-normal.woff2': '08949f728dc52d528e69b1667d15c89a5686a4ee9a296ff90983985f99c380f7',
  'ibm-plex-mono-latin-500-normal.woff2': '01d285447409c8a588692162439a038b8cbd7871309ee20267b0d2d91c6e8e22',
  'ibm-plex-mono-latin-ext-400-normal.woff2': '6bc0f226a5b7884a8170e3f62c63d7675609d4631bdc5931b5cdab81821f00eb',
  'ibm-plex-mono-latin-ext-500-normal.woff2': '6bb06407c97584b0867a959e05e8874693bfeb8c317de190811c51598f2d99ea',
  'jura-cyrillic-600-normal.woff2': 'a94ba1f9f8c268605337984ae982d60e63da1e8c9527b062870870697e3d2236',
  'jura-cyrillic-ext-600-normal.woff2': 'f488ce416ece337c5a9d944ee29c8b41d872a962bb5c8274e2257e97a333b9e4',
  'jura-latin-600-normal.woff2': '959455042a5e56a4f83be76fcaee91f2cb3b3ddb24669ee710e0323e0d18173f',
  'jura-latin-ext-600-normal.woff2': '4eef68ab734cbf0b97c03ef2f6c6dd3f566ab9233b242aa3a3c223887164ef8d',
  'OFL-geologica.txt': '1ed2ffe9ee7048846f4bc5b28bf655113fd7d53e7717bf251dd68130af73016c',
  'OFL-ibm-plex-mono.txt': '23b0a9d0c6d3f140a0b77e483c5cfa6bba574325ef5cb189ed9f2fec4884533f',
  'OFL-jura.txt': '0d5db8c052b693936cbc18c1411060c34cc4d8209b98fb13baca93e267778651',
}

describe('the ten type roles in Moebius', () => {
  it.runIf(existsSync(snapshot))('knows the ten', () => expect(styles).toHaveLength(10))

  it.each(styles)('gives $name design’s weight, size and line', ({ name, fontWeight, fontSize, lineHeight, letterSpacing }) => {
    const role = name.slice(2)

    expect(moebius.get(`--type-${role}`)).toEqual([`${fontWeight} ${fontSize}/${lineHeight}`])
    expect(moebius.get(`--type-${role}-line`)).toEqual([`${lineHeight}`])
    if (letterSpacing) expect(moebius.get(`--type-${role}-tracking`)).toEqual([letterSpacing])
    if (role === 'title' || role === 'subtitle') expect(moebius.get(`--type-${role}-tracking`)).toEqual(['0'])
  })

  it('sets the three families: Jura for titles only', () => {
    expect(moebius.get('--font-title')).toEqual(["'Jura', 'Geologica', sans-serif"])
    expect(moebius.get('--font-sans')).toEqual(["'Geologica', system-ui, sans-serif"])
    expect(moebius.get('--font-mono')).toEqual(["'IBM Plex Mono', ui-monospace, monospace"])
  })
})

describe('Moebius’s font files', () => {
  const faces = [...read('styles/theme/fonts.css').matchAll(/@font-face\s*{([^}]*)}/g)]
    .map((match) => match[1]!)
    .filter((body) => body.includes('./fonts/moebius/'))
    .map((body) => {
      const value = (property: string) => new RegExp(`(?<![\\w-])${property}:\\s*([^;]+);`).exec(body)?.[1]?.trim()
      return {
        family: value('font-family')?.replaceAll("'", ''),
        file: /url\('\.\/fonts\/moebius\/([^']+)'\)/.exec(body)?.[1],
        weight: value('font-weight'),
        style: value('font-style'),
        unicodeRange: value('unicode-range'),
      }
    })

  it.runIf(existsSync(snapshot))('are declared as design’s tokens list them, all 24', () => {
    expect(faces).toEqual(tokens.type.fonts.map((font) => ({ ...font, file: font.file.replace('fonts/', '') })))
    expect(faces).toHaveLength(24)
  })

  it('are the design system’s files and licences, byte for byte', () => {
    const dir = join(import.meta.dirname, 'fonts/moebius')
    const found = Object.fromEntries(readdirSync(dir).map((file) => [file, createHash('sha256').update(readFileSync(join(dir, file))).digest('hex')]))

    expect(found).toEqual(SHA256)
  })
})

describe('the web build and Moebius’s fonts', () => {
  const config = readFileSync(join(import.meta.dirname, '../../../vite.config.ts'), 'utf8')

  it('are never inlined into the stylesheet (one is under Vite’s 4 KB default), so no other theme downloads them', () => {
    expect(config).toContain("file.includes('/styles/theme/fonts/moebius/')")
  })

  it('stay out of the precache and are cached on first use: every file’s name is one both rules know', () => {
    const families = /'\*\*\/assets\/\{([^}]+)\}-\*\.woff2'/.exec(config)?.[1]?.split(',') ?? []

    for (const file of Object.keys(SHA256).filter((name) => name.endsWith('.woff2'))) {
      expect(families.some((family) => file.startsWith(`${family}-`)), file).toBe(true)
    }
    expect(config).toContain(`(?:${families.join('|')})-[^/?#]+\\.woff2`)
  })
})

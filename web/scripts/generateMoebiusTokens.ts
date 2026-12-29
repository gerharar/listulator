import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isRunDirectly } from '../../server/src/tools/runDirectly.js'

/**
 * Generates Moebius's colours from design's `tokens.json` (task 70.1, M-003), as `generateExzedTokens.ts` does eX-Zed's: the output is never
 * hand-edited, is committed (a clone or CI builds from it), and is regenerated where the design tokens exist. A test checks the two agree.
 *
 * Three parts, all under `html.theme-moebius`: the roles the app reads (`--c-<role>-<slot>`, contract.css), once for all skins, from design's role
 * table; the old palette names a few stylesheets still read, from design's `mapping.md`; and one block a skin with its colours, `--mb-<name>`, keyed
 * by the skin's number (`moebius-01` for design's `s01`). A skin's block also matches a nested element with its own `data-theme`, so a swatch can
 * draw another skin than the active one.
 */
export interface MoebiusTokens {
  color: {
    tokens: { name: string; value: string }[]
    roles: { groups: { roles: { name: string; slots: Record<string, string> }[] }[] }
  }
}

const PREFIX = '--mb-'
const SCOPE = 'html'
const SKIN_TOKEN = /^s(\d\d)-([A-Za-z0-9]+)$/
const ALIAS = /^\{s\d\d-([A-Za-z0-9]+)\}$/
/** A slot that is one skin colour, with or without a remark after it: `sNN-ink (the keyline of a plate A fill)`, `sNN-text, 2px`. */
const SKIN_SLOT = /^sNN-([A-Za-z0-9]+)(?:$|,| \(| over )/

/** Altair (12) and Barren (13) are light; the scrollbar and the form controls follow (M-002). */
const LIGHT_SKINS = ['moebius-12', 'moebius-13']

const WASH = 'color-mix(in srgb, currentColor 18%, transparent)'
const role = (name: string) => `var(${PREFIX}${name})`

/**
 * The slots design writes in words, or whose words the app needs another way. `initial` is "no value": the element keeps what it has, or the theme
 * draws it (Phase 71). A hover that design draws as a change of ground (the primary button's turn to paper) is `none` as a filter.
 */
const WORDS: Record<string, Record<string, string>> = {
  'c-scrim.busy': { '': 'var(--o-busy)' },
  'c-veil.ground': { '': `color-mix(in srgb, ${role('ground')} 94%, transparent)` },
  'c-link.hover': { '': role('text') },
  'c-link.quiet ink': { '': role('text') },
  'c-toggle.plat ground': { '': 'transparent' },
  'c-tool.hover': { '': 'var(--c-hover-ground)' },
  'c-tool.pressed': { '': 'var(--c-selected-ground)' },
  'c-disabled.look': { '': 'var(--o-disabled)' },
  'c-hover.ground': { '': WASH },
  'c-hover.ink': { '': 'initial' },
  'c-hover.line': { '': role('plateB') },
  'c-hover-quiet.ground': { '': WASH },
  'c-hover-quiet.line': { '': role('plateB') },
  'c-pick.ink': { '': 'initial' },
  // What is chosen is 29% plate A, each skin's `selected` (BL-286); `hover`, 12%, is a category tile under the pointer and nothing else.
  'c-selected.ground': { '': role('selected') },
  'c-selected.hover': { '': 'initial' },
  'c-current.ink': { '': 'initial' },
  'c-pulse.ink': { '': 'initial' },
  'c-drag.look': { '': 'var(--o-dragging)' },
  'c-primary.hover': { '': 'none' },
  'c-danger.hover': { '': 'none' },
  'c-attribute.ground': { '': 'initial' },
  'c-mark-bad.mark': { '': role('plateA') },
  'c-meter.complete': { '': `repeating-linear-gradient(45deg, ${role('ink')} 0 2px, ${role('plateA')} 2px 6px)` },
  'c-meter.frame': { '': 'initial' },
  'c-meter.spinner': { '': role('ground2'), '-head': role('text') },
}

/** Tokens of the contract that design's role table has no slot for: the bar is flat (M-010), and the import bar has no frame (M-010's bar has none). */
const EXTRA: Record<string, string> = {
  '--c-meter-start': role('plateA'),
  '--c-meter-frame-rule': 'transparent',
}

/** design's `mapping.md`: the palette names some shared stylesheets still read. Those it marks "not drawn" or "atmosphere" have no line. */
const PALETTE: Record<string, string> = {
  bg: 'ground2',
  card: 'ground',
  ink: 'text',
  ink2: 'text2',
  ink3: 'text3',
  line: 'ground2',
  rule: 'plateB',
  ruleSolid: 'plateB',
  fill: 'ground2',
  selected: 'selected',
  barEmpty: 'ground2',
  accent: 'plateA',
  accentDeep: 'plateA',
  accentInk: 'ink',
  pulseTint: 'pulse',
  info: 'ground2',
  star: 'plateA',
  goldDeep: 'ink',
  gold: 'plateA',
  goldLite: 'plateA',
  danger: 'danger',
  scrim: 'overprint',
  headSub: 'ink',
}

function slotValues(name: string, slot: string, text: string): Record<string, string> {
  const words = WORDS[`${name}.${slot}`]
  if (words) return words
  if (text === 'danger') return { '': role('danger') }
  const colour = SKIN_SLOT.exec(text)?.[1]
  if (colour) return { '': role(colour) }
  // Anything else is new in design's file.
  throw new Error(`${name}.${slot} = "${text}": the generator does not know this slot. Give it a value in WORDS (generateMoebiusTokens.ts).`)
}

const block = (selector: string, lines: [string, string][]) => `${selector} {\n${lines.map(([name, value]) => `  ${name}: ${value};`).join('\n')}\n}`

/** Pure, no file I/O: the function the test exercises directly. */
export function generateMoebiusTokenCss(tokens: MoebiusTokens): string {
  const shared: [string, string][] = []
  const skins = new Map<string, Map<string, string>>()
  for (const { name, value } of tokens.color.tokens) {
    const skin = SKIN_TOKEN.exec(name)
    if (!skin) {
      shared.push([`${PREFIX}${name}`, value])
      continue
    }
    const alias = ALIAS.exec(value)?.[1]
    const key = `moebius-${skin[1]}`
    if (!skins.has(key)) skins.set(key, new Map())
    skins.get(key)!.set(skin[2]!, alias ? role(alias) : value)
  }

  const roles: [string, string][] = tokens.color.roles.groups.flatMap((group) =>
    group.roles.flatMap((r) =>
      Object.entries(r.slots).flatMap(([slot, text]) =>
        Object.entries(slotValues(r.name, slot, text)).map(([suffix, value]): [string, string] => [`--${r.name}-${slot.replace(/ /g, '-')}${suffix}`, value]),
      ),
    ),
  )
  const palette: [string, string][] = Object.entries(PALETTE).map(([name, to]) => [`--${name}`, role(to)])

  const names = [...(skins.values().next().value?.keys() ?? [])]
  if (names.length === 0) throw new Error('The design tokens list no skins.')
  const skinBlocks = [...skins].map(([key, colours], index) => {
    const lacking = names.filter((name) => !colours.has(name))
    if (lacking.length > 0) throw new Error(`Design's skin ${key} lacks ${lacking.join(', ')}.`)
    const nested = `${SCOPE} [data-theme="${key}"]`
    const selector = index === 0 ? `${SCOPE}.theme-moebius, ${SCOPE}[data-theme="${key}"], ${nested}` : `${SCOPE}[data-theme="${key}"], ${nested}`

    const scheme: [string, string][] = LIGHT_SKINS.includes(key) ? [['color-scheme', 'light']] : []

    return block(selector, [...scheme, ...names.map((name): [string, string] => [`${PREFIX}${name}`, colours.get(name)!])])
  })

  return [
    '/* Generated from design’s Moebius tokens.json by generateMoebiusTokens.ts. Do not edit by hand. */',
    block(`${SCOPE}.theme-moebius`, [['color-scheme', 'dark'], ...shared, ...roles, ...Object.entries(EXTRA), ...palette]),
    ...skinBlocks,
  ].join('\n')
}

/** The design system's tokens: in `docs/`, which is local (gitignored), so absent from a clone and from CI. */
export const MOEBIUS_TOKENS_JSON_PATH = fileURLToPath(new URL('../../docs/design/claude-design/moebius/tokens.json', import.meta.url))
export const MOEBIUS_OUTPUT_PATH = fileURLToPath(new URL('../src/styles/theme/moebius-tokens.css', import.meta.url))

/** Writes `moebius-tokens.css` from the design tokens when they are there; keeps the committed file when they are not; fails when neither is there. */
export function writeMoebiusTokens({
  input = MOEBIUS_TOKENS_JSON_PATH,
  output = MOEBIUS_OUTPUT_PATH,
  log = console.log,
}: { input?: string; output?: string; log?: (line: string) => void } = {}): 'generated' | 'kept' {
  if (!existsSync(input)) {
    if (existsSync(output)) {
      log(`Kept ${output} (no Moebius design tokens at ${input})`)
      return 'kept'
    }
    throw new Error(`No Moebius design tokens at ${input}, and no committed ${output} to build from.`)
  }

  const tokens = JSON.parse(readFileSync(input, 'utf8')) as MoebiusTokens
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, `${generateMoebiusTokenCss(tokens)}\n`)
  log(`Wrote ${output}`)
  return 'generated'
}

if (isRunDirectly(import.meta.url)) {
  writeMoebiusTokens()
}

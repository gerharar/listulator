import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { customProperties, declarations, read, stylesheets } from './cssGuard.js'

/**
 * Task 60.1 (Phase 60, design's H-040 and H-041, X-020 and X-021): the 45 colour roles are tokens. A component says what an element is (a hairline, a title,
 * a pressed chip) and the theme gives the colour, so a third theme fills the same names.
 *
 * The naming: one token a role and slot, `--<role>-<slot>` with the slot's spaces as dashes (`--c-surface-ground`, `--c-control-quiet-ink`). Quantum's value is a
 * palette token of `quantum/tokens.css` (so it follows the skin); eX-Zed's is one of `exzed-tokens.css` (`--zx-*`), set under `html.theme-exzed`. A slot design
 * describes in words and no value (`(unchanged)`, `(none)`, a pattern, a sequence) is `initial` in that theme (no value: the element keeps what it has, or the theme draws it).
 *
 * **Today's value, not design's (the owner, option (a), 2026-12-13).** Design's file already holds H-042, H-044 and H-045, which are Phases 61 and 62; Quantum's identity
 * stays zero in 60.2 only if each token holds what the code draws today. `PENDING` is the list of slots where the two differ: the phase that changes the value deletes
 * its line, so this list is the record of what Phases 61 and 62 still have to change. `TEMPORARY` is the second kind of difference: a later role merges two things the code
 * draws differently (an input's `field` against a layer's `card` in `c-surface`), so a temporary token holds the second value until the phase that changes it deletes it.
 *
 * The data is `scripts/colour-roles.json`, written by `node scripts/colour-roles.mjs --refresh` from design's two `tokens.json` (the app repo is public and cannot read `docs/`).
 */
interface Roles {
  source: { tokens: string[] }
  roles: Record<string, { quantum: Record<string, string>; exzed: Record<string, string> }>
}
const data = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', '..', '..', 'scripts', 'colour-roles.json'), 'utf8')) as Roles
const contractCss = read('styles/theme/contract.css')
const exzedCss = read('styles/theme/exzed.css')
const contract = customProperties(contractCss)
const exzedThemed = customProperties(
  `html.theme-exzed{${declarations(exzedCss)
    .filter((d) => d.selector.replace(/\s+/g, ' ').trim() === 'html.theme-exzed')
    .map((d) => `${d.property}:${d.value};`)
    .join('')}}`,
)

/** The palette Quantum's roles name (design's `color.tokens`, and `veil`, which the app adds in contract.css). */
const PALETTE = new Set([...data.source.tokens, 'veil'])

const tokenName = (role: string, slot: string, suffix = '') => `--${role}-${slot.replace(/ /g, '-')}${suffix}`

/** A slot design writes in words that still names one value Quantum draws: the token it is, as Quantum writes it today. `''` is the slot's own token; another suffix is a second token. */
const SPECIAL_QUANTUM: Record<string, Record<string, string>> = {
  'c-scrim.busy': { '': 'var(--o-busy)' },
  'c-veil.ground': { '': 'var(--veil)' },
  'c-field.invalid': { '': 'var(--ink)' },
  'c-link.hover': { '': 'var(--ink)' },
  'c-icon.hover': { '': 'var(--ink)' },
  'c-disabled.look': { '': 'var(--o-disabled)' },
  'c-drag.look': { '': 'var(--o-dragging)' },
  'c-primary.hover': { '': 'var(--hover-filter)' },
  'c-danger.hover': { '': 'var(--hover-filter)' },
  // Design says the wash over the tint replaces the filter in 62; until then it is today's.
  'c-selected.hover': { '': 'var(--hover-filter)' },
  'c-mark-bad.mark': { '': 'var(--card)' },
  'c-meter.complete': { '': 'linear-gradient(90deg, var(--goldDeep), var(--gold) 28%, var(--goldLite) 50%, var(--gold) 72%, var(--goldDeep))' },
  'c-meter.spinner': { '': 'var(--line)', '-head': 'var(--ink)' },
}

/** Slots design describes in words and no value: no token (a theme draws them). */
const WORDS_ONLY_QUANTUM = new Set(['c-tool.pressed', 'c-hover.ink', 'c-hover-quiet.line', 'c-pick.ground', 'c-pick.ink', 'c-current.ink', 'c-pulse.ink', 'c-attribute.ground', 'c-meter.frame'])

/** A slot that is one word, or one word and a remark in parentheses (`accent (3px inset, left)`): that word. */
const leadingWord = (text: string) => /^([A-Za-z0-9-]+)(?: \(.*\))?$/.exec(text)?.[1]

function quantumValues(role: string, slot: string, text: string): Record<string, string> {
  const special = SPECIAL_QUANTUM[`${role}.${slot}`]
  if (special) return special
  if (WORDS_ONLY_QUANTUM.has(`${role}.${slot}`)) return { '': 'initial' }
  const word = leadingWord(text)
  if (word && PALETTE.has(word)) return { '': `var(--${word})` }
  throw new Error(`${role}.${slot} = "${text}": design wrote a slot this guard does not know. Add it to SPECIAL_QUANTUM (a value) or WORDS_ONLY_QUANTUM (words only).`)
}

/** Where today's value is not design's slot: the token holds today's. The line says which entry brings design's value, and the phase that deletes this line. */
const PENDING: Record<string, { today: string; by: string }> = {
  'c-toggle.line': { today: 'var(--line)', by: 'H-045, 62.2: every control at rest on `rule`' },
  'c-control.line': { today: 'var(--line)', by: 'H-045, 62.2' },
  'c-tool.line': { today: 'var(--line)', by: 'H-045, 62.2' },
  'c-field.line': { today: 'var(--line)', by: 'H-042 and H-045, 61.2 and 62.2: a field has a `rule` border' },
  'c-selected.ground': { today: 'var(--accent)', by: 'H-045, 62.3: a selection is the `selected` tint' },
  'c-selected.ink': { today: 'var(--accentInk)', by: 'H-045, 62.3' },
  'c-selected.line': { today: 'var(--rule)', by: 'H-045, 62.3: an accent edge' },
  'c-chip.ink': { today: 'var(--ink)', by: 'H-044, 62.1: a fact is `ink2`' },
  'c-chip.ground': { today: 'var(--card)', by: 'H-044, 62.1: a fact is filled' },
  'c-mark-new.ink': { today: 'var(--info)', by: 'H-044, 62.1: NEW is a filled `info` with `card` words' },
  'c-mark-ongoing.ink': { today: 'var(--info)', by: 'H-044, 62.1' },
  'c-mark-done.ink': { today: 'var(--statusGold)', by: 'H-044, 62.1' },
  'c-mark-ok.ground': { today: 'var(--accent)', by: 'H-044, 62.1: a working key is `ok`' },
  'c-mark-ok.ink': { today: 'var(--accentInk)', by: 'H-044, 62.1' },
  'c-mark-bad.ink': { today: 'var(--ink)', by: 'H-044, 62.1' },
}

/**
 * The second value a merged role holds today (design's DECISIONS 2026-12-13, 60.1), deleted by the phase that changes it. Two are design's own; `--c-surface-done` is the third
 * of the same kind (`c-done-row` merged into `c-surface` in H-042, and the done row draws `done` today), added by the same rule.
 */
const TEMPORARY: Record<string, { value: string; deletedBy: string }> = {
  '--c-surface-field': { value: 'var(--field)', deletedBy: '61.2: an input, a filter and a platform search sit on the surface (H-042)' },
  '--c-tint-field': { value: 'var(--field)', deletedBy: '61.2: the field in a sentence or a control is a tint (H-042)' },
  '--c-surface-done': { value: 'var(--done)', deletedBy: '61.2: a done row has no background (H-042)' },
  '--c-control-line-rule': { value: 'var(--rule)', deletedBy: '62.2: a button at rest draws its edge in `rule` (H-045: every control at rest on `rule`)' },
  '--c-edge-line-line': { value: 'var(--line)', deletedBy: '62.2: a floating hint and a message draw `line` today (H-045: `rule`)' },
  '--c-field-line-rule': { value: 'var(--rule)', deletedBy: '61.2: the group-name field draws `rule` already (H-042: a field border is `rule`)' },
  '--c-hover-ink-ink': { value: 'var(--ink)', deletedBy: '62.2: a hovered quiet button or tab lights its words to `ink` (design: a hover changes the ground, the ink is unchanged)' },
  '--c-hover-ground-fill': { value: 'var(--fill)', deletedBy: '62.2: the home row, the tab and the rail hover in `fill` (H-042, H-045: the `hover` wash)' },
  '--c-hover-ground-line': { value: 'var(--line)', deletedBy: '62.2: the tab hover underline is drawn as a `line` gradient (design: superseded, goes with H-042 and H-045)' },
  '--c-hover-quiet-line-rule': { value: 'var(--rule)', deletedBy: '62.2: a chip hovers to a `rule` edge today (design: unchanged from rest, which is `rule` after H-045)' },
  '--c-mark-new-ink-accent': { value: 'var(--accent)', deletedBy: "62.1: a row's NEW is accent today (H-044: it leaves the accent)" },
  '--c-chip-ink-ink2': { value: 'var(--ink2)', deletedBy: "62.1: a fact chip is `ink2` in design; the main token is today's majority" },
  '--c-chip-ink-ink3': { value: 'var(--ink3)', deletedBy: '62.1: the kind tag and a key pill are `ink3` today (H-044: `ink2`)' },
  '--c-selected-ground-hover': { value: 'var(--hover)', deletedBy: '62.3: a picked platform row is the `hover` wash today (H-045: `selected`)' },
  '--c-selected-ink-ink': { value: 'var(--ink)', deletedBy: '62.3: a picked platform row keeps `ink` today' },
  '--c-selected-line-accent': { value: 'var(--accent)', deletedBy: '62.3: a selection draws an accent edge in one place today (the skin chip; H-045: all)' },
  '--c-selected-hover-hover-filter-tab': { value: 'var(--hover-filter-tab)', deletedBy: "62.3: the selected tab's hover is a step lower than the other filters (H-045: the wash)" },
  '--c-meter-frame-rule': { value: 'var(--rule)', deletedBy: "a question for design: the import bar's track is framed in `rule`; design's meter has no frame" },
}

/** What each of Quantum's palette tokens is under eX-Zed (`exzed-colours.css`: `--line: var(--zx-frame)`), so a role token can hold what its Quantum rule drew there before the rules read roles. */
const EXZED_OF: Record<string, string> = {}
for (const m of read('styles/theme/exzed-colours.css').matchAll(/--([A-Za-z0-9]+):\s*var\(--zx-([a-z0-9-]+)\);/g)) EXZED_OF[m[1]!] = m[2]!
/** Quantum's value of a role token, as eX-Zed has it: a palette token through the table, anything else (`initial`, `--o-busy`, a filter, a gradient) as it is. */
function exzedToday(quantumValue: string): string {
  const single = /^var\(--([A-Za-z0-9]+)\)$/.exec(quantumValue)?.[1]
  if (single !== undefined && single in EXZED_OF) return `var(--zx-${EXZED_OF[single]})`
  return quantumValue.replace(/var\(--([A-Za-z0-9]+)\)/g, (whole, word: string) => (word in EXZED_OF ? `var(--zx-${EXZED_OF[word]})` : whole))
}

/** The names of the five Quantum skins and the six eX-Zed skins. */
/**
 * eX-Zed slots whose token still holds today's value, not design's (X-020, X-021): a Quantum rule reads them where eX-Zed has no rule of its own, and design's value would
 * change that element (the identity compare of 60.3 found each: the done box's tick ink, a tile's words, a screen head's band, a platform panel's kicker, the home summary, the
 * hand mark, an icon's ink, a lit helper button's edge). Each is a question for design or an eX-Zed rule of its own; the list only shrinks.
 */
const BEHIND: Record<string, string> = {
  '--c-check-mark': 'the done box and the platform panel box draw `acc-ink` as their glyph colour; design says `ink`',
  '--c-control-ink': 'a category tile\'s words are `ink`; design says `ctl`',
  '--c-tint-ground': 'a screen head\'s band and a covered layer\'s tab are `paper` in eX-Zed; design says `transparent`',
  '--c-label-ink': 'the platform panel\'s kicker and section are `ink2`; design says `lab`',
  '--c-text-2-plate': 'the home summary is `ink`; design says `ink2`',
  '--c-attribute-hand': 'the by-hand mark is `ink2`; design says `hand`',
  '--c-icon-ink': 'an icon in the About notice and the hand mark\'s glyph are `ink2`; design says `ctl`',
  '--c-selected-line': 'the lit helper button\'s edge is `frame`; design says `acc`',
}

const QUANTUM_SKINS = ['dark-orange', 'dark-green', 'dark-blue', 'dark-violet', 'light-bone']
const EXZED_SKINS = ['exzed-1d', 'exzed-1a', 'exzed-1b', 'exzed-1c', 'exzed-1e', 'exzed-1l']

/** The slots where eX-Zed's words name more than one value: the spinner's cells are `frame` and its head `ink` (the Spinner card). */
const SPECIAL_EXZED: Record<string, Record<string, string>> = {
  'c-meter.spinner': { '': 'var(--zx-frame)', '-head': 'var(--zx-ink)' },
}

/** eX-Zed's slot: one token word (or one with a remark in parentheses), `transparent`, or words only (a pattern, a sequence): no token. */
function exzedValue(text: string): string | null {
  const word = leadingWord(text)
  if (word === 'transparent') return 'transparent'
  if (word && /^[a-z]/.test(word) && !['unchanged', 'none'].includes(word)) return `var(--zx-${word})`
  return null
}

const roleSlots = Object.entries(data.roles).flatMap(([role, spec]) => Object.entries(spec.quantum).map(([slot, text]) => ({ role, slot, text })))

describe('the 45 colour roles as tokens (60.1)', () => {
  it('are design’s 45 roles', () => {
    expect(Object.keys(data.roles)).toHaveLength(45)
  })

  it('give every slot that has a value a Quantum token in the contract: design’s palette token, or today’s where PENDING says they differ', () => {
    const wrong: string[] = []
    for (const { role, slot, text } of roleSlots) {
      for (const [suffix, value] of Object.entries(quantumValues(role, slot, text))) {
        const expected = suffix === '' && PENDING[`${role}.${slot}`] ? PENDING[`${role}.${slot}`]!.today : value
        const name = tokenName(role, slot, suffix)
        const found = contract.get(name)
        if (found?.length !== 1 || found[0] !== expected) wrong.push(`${name}: ${found?.join(' | ') ?? 'missing'}, expected ${expected}`)
      }
    }
    expect(wrong).toEqual([])
  })

  it('keep PENDING honest: each entry is a slot design gives another value for, and no slot differs without one', () => {
    for (const [key, { today, by }] of Object.entries(PENDING)) {
      const [role, ...slot] = key.split('.')
      const design = quantumValues(role!, slot.join('.'), data.roles[role!]!.quantum[slot.join('.')]!)['']
      expect(design, key).toBeDefined()
      expect(design, `${key}: today's value is design's, so it is not pending (${by})`).not.toBe(today)
    }
  })

  it('hold the three temporary tokens, and nothing else of the role names is in the contract that design’s file does not give', () => {
    for (const [name, { value }] of Object.entries(TEMPORARY)) expect(contract.get(name), name).toEqual([value])
    const derived = new Set(roleSlots.flatMap(({ role, slot, text }) => Object.keys(quantumValues(role, slot, text)).map((suffix) => tokenName(role, slot, suffix))))
    const stray = [...contract.keys()].filter((name) => name.startsWith('--c-') && !derived.has(name) && !(name in TEMPORARY))
    expect(stray).toEqual([])
  })

  it('give eX-Zed a token for every Quantum slot with design’s own eX-Zed value (X-020, X-021), except the BEHIND ones, which hold what Quantum’s palette token resolves to there today', () => {
    const wrong: string[] = []
    for (const { role, slot, text } of roleSlots) {
      for (const [suffix, value] of Object.entries(quantumValues(role, slot, text))) {
        const quantumValue = suffix === '' && PENDING[`${role}.${slot}`] ? PENDING[`${role}.${slot}`]!.today : value
        const name = tokenName(role, slot, suffix)
        const design = SPECIAL_EXZED[`${role}.${slot}`]?.[suffix] ?? (suffix === '' ? exzedValue(data.roles[role]!.exzed[slot] ?? '') : null)
        const expected = design === null || name in BEHIND ? exzedToday(quantumValue) : design
        const found = exzedThemed.get(name)
        if (found?.length !== 1 || found[0] !== expected) wrong.push(`${name}: ${found?.join(' | ') ?? 'missing'}, expected ${expected}`)
      }
    }
    for (const [name, { value }] of Object.entries(TEMPORARY)) {
      const found = exzedThemed.get(name)
      if (found?.length !== 1 || found[0] !== exzedToday(value)) wrong.push(`${name}: ${found?.join(' | ') ?? 'missing'}, expected ${exzedToday(value)}`)
    }
    expect(wrong).toEqual([])
  })

  it('keep BEHIND exact: each is a slot where design’s eX-Zed value is not what eX-Zed draws on a screen today, and none is behind without a line', () => {
    const behind = roleSlots.flatMap(({ role, slot, text }) => {
      const name = tokenName(role, slot)
      const design = SPECIAL_EXZED[`${role}.${slot}`]?.[''] ?? exzedValue(data.roles[role]!.exzed[slot] ?? '')
      const quantumValue = quantumValues(role, slot, text)['']
      if (design === null || design === undefined || quantumValue === undefined) return []
      const today = exzedToday(PENDING[`${role}.${slot}`]?.today ?? quantumValue)
      return today !== design ? [name] : []
    })
    // The slots where eX-Zed's own rules draw design's value and nothing reads the role un-overridden are not behind; these are, because a Quantum rule reads them where eX-Zed has no rule.
    expect(Object.keys(BEHIND).filter((name) => !behind.includes(name))).toEqual([])
    expect(Object.keys(BEHIND).length).toBeLessThanOrEqual(8)
  })

  it('have a value in all eleven skins: each palette token a role names is defined in every Quantum skin, each `--zx-` token in every eX-Zed skin', () => {
    const quantumCss = read('styles/quantum/tokens.css')
    const skinDeclares = (css: string, skin: string, name: string) =>
      declarations(css).some((d) => d.property === name && d.selector.includes(`data-theme="${skin}"`))
    const palette = new Set<string>()
    for (const value of Object.values(Object.fromEntries([...contract].filter(([n]) => n.startsWith('--c-')).map(([n, v]) => [n, v[0]!])))) {
      for (const m of value.matchAll(/var\(--([A-Za-z0-9]+)\)/g)) palette.add(m[1]!)
    }
    const missing: string[] = []
    for (const word of palette) {
      // `veil` and the opacity and filter tokens are in the contract (not per skin); everything else is a palette token.
      if (['veil', 'hover-filter'].includes(word) || contract.has(`--${word}`)) continue
      for (const skin of QUANTUM_SKINS) if (!skinDeclares(quantumCss, skin, `--${word}`)) missing.push(`--${word} in ${skin}`)
    }
    const exzedTokensCss = read('styles/theme/exzed-tokens.css')
    const zx = new Set<string>()
    for (const values of exzedThemed.values()) for (const v of values) for (const m of v.matchAll(/var\(--zx-([a-z0-9-]+)\)/g)) zx.add(m[1]!)
    for (const word of zx) for (const skin of EXZED_SKINS) if (!skinDeclares(exzedTokensCss, skin, `--zx-${word}`)) missing.push(`--zx-${word} in ${skin}`)
    expect(missing).toEqual([])
    expect(palette.size).toBeGreaterThan(20)
    expect(zx.size).toBeGreaterThan(10)
  })
})

/**
 * 60.2: Quantum reads the roles. A colour or look declaration of a Quantum rule names a role token (`var(--c-divider-line)`), never a palette token (`var(--line)`), so a
 * theme changes a role's value and no rule. Every place that still reads a palette token is listed in `KEPT`, each with its reason; nothing else may. A rule that names the theme
 * (`.theme-exzed`) is eX-Zed's, read in 60.3.
 */
const COLOUR_PROPERTY = /^(color|background|background-color|background-image|border(-top|-right|-bottom|-left)?(-color)?|outline(-color)?|box-shadow|fill|stroke|text-decoration(-color)?|opacity|filter)$/
const PALETTE_READ = new RegExp(`var\\(--(${[...data.source.tokens, 'veil', 'o-disabled', 'o-dragging', 'o-busy', 'hover-filter', 'hover-filter-tab'].join('|')})[,)]`, 'g')
const TOKEN_FILES = new Set(['styles/quantum/tokens.css', 'styles/theme/contract.css'])
const isTheme = (path: string) => /^styles\/theme\/exzed[\w-]*\.css$/.test(path)

/** Where a Quantum rule still reads a palette token, and why. Keyed `path | selector | property`. */
const KEPT: Record<string, string> = {
  'components/quantum/Atmosphere/Atmosphere.css | .q-atmo .wash | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/Atmosphere/Atmosphere.css | .q-atmo .fine | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/Atmosphere/Atmosphere.css | .q-atmo .coarse | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/Atmosphere/Atmosphere.css | .q-atmo .hatch | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/Atmosphere/Atmosphere.css | .q-atmo .ring1 | border': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/Atmosphere/Atmosphere.css | .q-atmo .ring2 | border': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/Atmosphere/Atmosphere.css | .q-atmo .ruler | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/CategoryPicker/CategoryPicker.css | .q-count-chip | border': 'no slot on purpose: H-044 takes the edge off a chip (62.1); until then it is today\'s value outside the roles',
  'components/quantum/CategoryPicker/CategoryPicker.css | .q-key-chip | border': 'no slot on purpose: H-044 takes the edge off a chip (62.1); until then it is today\'s value outside the roles',
  'components/quantum/HeaderPlate/HeaderPlate.css | .q-plate > .h | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/HeaderPlate/HeaderPlate.css | .q-plate > .a1 | border': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/HeaderPlate/HeaderPlate.css | .q-plate > .a2 | border': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/HeaderPlate/HeaderPlate.css | [data-theme=\'dark-violet\'] .q-plate | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/HeaderPlate/HeaderPlate.css | [data-theme=\'dark-violet\'] .q-plate > .h | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/HeaderPlate/HeaderPlate.css | [data-theme=\'dark-violet\'] .q-plate > .a1 | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/HeaderPlate/HeaderPlate.css | [data-theme=\'dark-violet\'] .q-plate > .a2 | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/HeaderPlate/HeaderPlate.css | [data-theme=\'dark-green\'] .q-plate > .h | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/HeaderPlate/HeaderPlate.css | [data-theme=\'dark-blue\'] .q-plate | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/HeaderPlate/HeaderPlate.css | [data-theme=\'dark-blue\'] .q-plate > .h | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/HeaderPlate/HeaderPlate.css | [data-theme=\'dark-blue\'] .q-plate > .a1 | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/HeaderPlate/HeaderPlate.css | [data-theme=\'light-bone\'] .q-plate > .h | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/HeaderPlate/HeaderPlate.css | [data-theme=\'light-bone\'] .q-plate > .a1 | border': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/HeaderPlate/HeaderPlate.css | [data-theme=\'light-bone\'] .q-plate[data-side] > .a1 | border': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/HelperSheet/HelperSheet.css | html:not(.theme-exzed) .q-shelves .q-chip.none:where(:not(:disabled)):hover | border-color': 'a reset: it restates the rest look to cancel a hover (design 2026-12-13)',
  'components/quantum/HelperSheet/HelperSheet.css | html:not(.theme-exzed) .q-shelves .q-chip.none:where(:not(:disabled)):hover | color': 'a reset: it restates the rest look to cancel a hover (design 2026-12-13)',
  'components/quantum/Marks/Marks.css | .q-new | border': 'no slot on purpose: H-044 takes the edge off a chip (62.1); until then it is today\'s value outside the roles',
  'components/quantum/Marks/Marks.css | .q-new.item | border-color': 'no slot on purpose: H-044 takes the edge off a chip (62.1); until then it is today\'s value outside the roles',
  'components/quantum/Marks/Marks.css | .q-tag.kind | border': 'no slot on purpose: H-044 takes the edge off a chip (62.1); until then it is today\'s value outside the roles',
  'components/quantum/PlatformChip/PlatformChip.css | .q-plat.readonly:hover | border-color': 'a reset: it restates the rest look to cancel a hover (design 2026-12-13)',
  'components/quantum/PlatformChip/PlatformChip.css | .q-plat.readonly:hover | color': 'a reset: it restates the rest look to cancel a hover (design 2026-12-13)',
  'components/quantum/SkinSwatch/SkinSwatch.css | .q-hex | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/SkinSwatch/SkinSwatch.css | .q-hex::after | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/StatusChip/StatusChip.css | .q-status | border': 'no slot on purpose: H-044 takes the edge off a chip (62.1); until then it is today\'s value outside the roles',
  'components/quantum/StatusChip/StatusChip.css | .q-status.ongoing | border-color': 'no slot on purpose: H-044 takes the edge off a chip (62.1); until then it is today\'s value outside the roles',
  'components/quantum/StatusChip/StatusChip.css | .q-status-mark | border': 'no slot on purpose: H-044 takes the edge off a chip (62.1); until then it is today\'s value outside the roles',
  'components/quantum/StatusChip/StatusChip.css | .q-status-mark.ongoing | border-color': 'no slot on purpose: H-044 takes the edge off a chip (62.1); until then it is today\'s value outside the roles',
  'components/quantum/VaultBrowser/VaultBrowser.css | .q-vb-count | border': 'no slot on purpose: H-044 takes the edge off a chip (62.1); until then it is today\'s value outside the roles',
  'components/quantum/VaultBrowser/VaultBrowser.css | .q-vb-cat.on .q-vb-count | border-color': 'no slot on purpose: H-044 takes the edge off a chip (62.1); until then it is today\'s value outside the roles',
  'components/quantum/VaultBrowser/VaultBrowser.css | .q-vb-mine | border': 'no slot on purpose: H-044 takes the edge off a chip (62.1); until then it is today\'s value outside the roles',
  'components/quantum/VaultBrowser/VaultBrowser.css | .q-vb-art | color': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/Wordmark/Wordmark.css | .q-wordmark > b | background': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'components/quantum/Wordmark/Wordmark.css | .q-wordmark > b | color': 'not a role (design): the atmosphere, the header plate, the skin swatch, the wordmark\'s skin block, the category art',
  'screens/list/ListScreen.css | .q-hide-done[aria-pressed=\'true\'] | border-color': 'c-tool pressed is a composite (the selected tint and an accent edge): 62.3 gives it its tokens',
  'screens/list/ListScreen.css | .q-hide-done[aria-pressed=\'true\']:hover | border-color': 'c-tool pressed is a composite (the selected tint and an accent edge): 62.3 gives it its tokens',
  'screens/list/ListScreen.css | .q-hide-done[aria-pressed=\'true\'] | background': 'c-tool pressed is a composite (the selected tint and an accent edge): 62.3 gives it its tokens',
  'screens/list/ListScreen.css | .q-hide-done[aria-pressed=\'true\']:hover | background': 'c-tool pressed is a composite (the selected tint and an accent edge): 62.3 gives it its tokens',
  'screens/list/ListScreen.css | .q-hide-done[aria-pressed=\'true\'] | color': 'c-tool pressed is a composite (the selected tint and an accent edge): 62.3 gives it its tokens',
  'screens/list/ListScreen.css | .q-hide-done[aria-pressed=\'true\']:hover | color': 'c-tool pressed is a composite (the selected tint and an accent edge): 62.3 gives it its tokens',
  'screens/settings/ApiKeysSection.css | .q-key-pill | border': 'no slot on purpose: H-044 takes the edge off a chip (62.1); until then it is today\'s value outside the roles',
  'screens/settings/ApiKeysSection.css | .q-key-pill.working | border-color': 'no slot on purpose: H-044 takes the edge off a chip (62.1); until then it is today\'s value outside the roles',
}

function paletteReads(): string[] {
  const reads: string[] = []
  for (const path of stylesheets()) {
    if (TOKEN_FILES.has(path)) continue
    for (const d of declarations(read(path))) {
      if (d.keyframes || !COLOUR_PROPERTY.test(d.property)) continue
      const selectors = d.selector.split(/,(?![^(]*\))/).map((s) => s.trim()).filter((s) => !s.replace(/:not\([^)]*\)/g, '').includes('.theme-exzed'))
      if (selectors.length === 0 || (isTheme(path) && selectors.every((s) => !s.startsWith('html:not(.theme-exzed)')))) continue
      if ([...d.value.matchAll(PALETTE_READ)].length === 0) continue
      for (const selector of selectors) reads.push(`${path} | ${selector} | ${d.property}`)
    }
  }
  return reads
}

describe('Quantum reads the roles (60.2)', () => {
  it('names a role token in every colour and look declaration, except the ones KEPT lists', () => {
    const unlisted = paletteReads().filter((key) => !(key in KEPT))
    expect(unlisted).toEqual([])
  })

  it('keeps KEPT exact: every entry is still a palette read', () => {
    const reads = new Set(paletteReads())
    expect(Object.keys(KEPT).filter((key) => !reads.has(key))).toEqual([])
  })
})

describe('titles read c-title (60.2)', () => {
  it('give every t-title and t-subtitle element of H-038 a colour declaration that reads the role (they inherited the page’s ink before)', () => {
    const table = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', '..', '..', 'scripts', 'type-roles.json'), 'utf8')) as { mapped: { role: string; selectors: string[] }[] }
    const titles = table.mapped.filter((e) => ['t-title', 't-subtitle'].includes(e.role)).flatMap((e) => e.selectors)
    const rules = stylesheets()
      .filter((path) => !TOKEN_FILES.has(path) && !isTheme(path))
      .flatMap((path) => declarations(read(path)).filter((d) => d.property === 'color' && d.value === 'var(--c-title-ink)'))
      .flatMap((d) => d.selector.split(',').map((x) => x.trim()))
    expect(titles.filter((selector) => !rules.includes(selector))).toEqual([])
  })
})

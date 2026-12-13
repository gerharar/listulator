// The colour-roles map (task 60.0, Phase 60): every rule that sets a colour, mapped onto a role of design's `tokens.json` `color.roles`.
//
//   node scripts/colour-roles.mjs --refresh <Quantum tokens.json> <eX-Zed tokens.json>   (writes scripts/colour-roles.json, the 45 roles, byte for byte from the files)
//   node scripts/colour-roles-report.mjs [out.md]   (the map: docs/design/colour-roles-map.md; stdout without a path; also `node scripts/theme-inventory.mjs --colour-roles [out.md]`)
//
// A row is one declaration of one selector. A colour declaration is a colour property whose value names a colour token, a literal colour, `transparent`, `currentColor` or
// `inherit`; a *look* is an `opacity` or a `filter` that names a token (a disabled fade, a hover brightness). `border: 0`, a custom property and a literal opacity are none.
// Each row takes the role the table (`scripts/colour-map.json`, written by hand and read by a person) gives its element and its state, and the slot of that role its property
// stands for; the token the code uses today is set against design's value for the slot, because design's file already holds H-042 to H-045, which are Phases 61 and 62.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { baseSelector, namesTheme, parseRules, stylesheets, TOKEN_FILES, isExzedFile, topLevel } from './theme-inventory.mjs'

const ROOT = join(import.meta.dirname, '..')
const SRC = join(ROOT, 'web', 'src')

/** The slot a property stands for. */
const KIND_OF = {
  color: 'ink',
  '-webkit-text-fill-color': 'ink',
  'caret-color': 'ink',
  'accent-color': 'ink',
  background: 'ground',
  'background-color': 'ground',
  'background-image': 'ground',
  fill: 'fill',
  stroke: 'fill',
  'text-decoration': 'underline',
  'text-decoration-color': 'underline',
  'box-shadow': 'line',
  'text-shadow': 'line',
  outline: 'line',
  'outline-color': 'line',
  opacity: 'look',
  filter: 'look',
}
const kindOf = (property) => KIND_OF[property] ?? (/^border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color)?$/.test(property) ? 'line' : null)

const LITERAL = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|color-mix)\(|\btransparent\b|\bcurrentcolor\b/i
// A role token (`--c-divider-line`, since 60.2 what Quantum's rules read) is a colour like a palette token.
const NAMED = /var\(--(zx-[\w-]+|c-[a-z0-9-]+|title-fill|subtitle-fill[\w-]*)/
const LOOK = /var\(--(o-[\w-]+|hover-filter[\w-]*|c-[a-z0-9-]+)|\bbrightness\(/

/** The custom properties a value names, in order and once. */
const varNames = (value) => [...new Set([...value.matchAll(/var\(--([\w-]+)/g)].map((m) => m[1]))]

/** Does a declaration set a colour (or a look)? `tokens` is the names of design's colour tokens. */
function isColour(property, value, tokens) {
  const kind = kindOf(property)
  if (!kind || property.startsWith('--')) return false
  if (kind === 'look') return LOOK.test(value)
  if (['color', 'fill', 'stroke'].includes(property) && /^inherit$/i.test(value.trim())) return true

  return varNames(value).some((n) => tokens.includes(n)) || NAMED.test(value) || LITERAL.test(value)
}

/**
 * The colour (and look) declarations of the rules, one row per selector of a list and per declaration. A text-decoration that sets no colour is not one.
 */
export function colourDeclarations(rules, { tokens }) {
  const rows = []
  for (const rule of rules) {
    for (const selector of topLevel(rule.selector)) {
      for (const d of rule.declarations) {
        if (!isColour(d.property, d.value, tokens)) continue
        rows.push({ file: rule.file, line: d.line, context: rule.context, selector, property: d.property, value: d.value, slot: kindOf(d.property) })
      }
    }
  }

  return rows
}

const STATE_PSEUDO = { hover: 'hover', 'focus-visible': 'focus', focus: 'focus', 'focus-within': 'focus', disabled: 'disabled', checked: 'checked' }
const STATE_ATTRIBUTE = {
  'aria-pressed': 'pressed',
  'aria-selected': 'pressed',
  'aria-current': 'pressed',
  'data-on': 'pressed',
  'aria-checked': 'checked',
  'aria-expanded': 'open',
  'aria-invalid': 'invalid',
  'aria-disabled': 'disabled',
  'data-pointer': 'hover',
  'data-flash': 'pulse',
  'data-checker': 'pulse',
}
/** These name a state whatever value they carry (`[data-flash='dim']`); the others only when they are `true`. */
const ANY_VALUE = new Set(['data-flash', 'data-checker', 'aria-current', 'data-pointer'])

/** Takes the closing parenthesis that matches the one opened at `from`. */
function closeAt(text, from) {
  let depth = 0
  for (let at = from; at < text.length; at++) {
    if (text[at] === '(') depth++
    else if (text[at] === ')' && --depth === 0) return at
  }

  return text.length - 1
}

/**
 * A selector as its element and its states. A state is not another element: `:hover`, `:focus-visible`, `:disabled`, `:checked`, an aria state, `data-pointer`, `data-flash` and
 * a lit class (`.is-lit`) come off and are named, in the order they stand. A guard comes off without one: `:where(...)` (a specificity helper) and `:not(...)` (which a theme writes to
 * keep a rule off the primary button or the hovered row); a `:has(...)` is the state it asks about (`:has(input:disabled)`) or nothing. Everything else (a class,
 * `::placeholder`, a skin attribute) is the element.
 */
export function colourStates(selector) {
  // Quantum's own rules that stand in the eX-Zed stylesheets are written `html:not(.theme-exzed) …`: the prefix is not part of the element.
  selector = selector.replace(/^html:not\(\.theme-exzed\)\s*/, '')
  const states = []
  let element = ''
  for (let at = 0; at < selector.length; at++) {
    const c = selector[at]
    if (c === ':' && selector[at + 1] !== ':' && selector[at - 1] !== ':') {
      let end = at + 1
      while (end < selector.length && /[\w-]/.test(selector[end])) end++
      const name = selector.slice(at + 1, end)
      let stop = end
      if (selector[end] === '(') stop = closeAt(selector, end) + 1
      const inner = selector.slice(end + 1, stop - 1)
      if (name === 'where' || name === 'not' || /^(nth-child|nth-of-type|first-child|last-child|first-of-type|last-of-type)$/.test(name)) {
        at = stop - 1
        continue
      }
      if (name === 'has') {
        const asked = /:disabled/.test(inner) ? 'disabled' : /:hover/.test(inner) ? 'hover' : /:focus-visible/.test(inner) ? 'focus' : null
        if (asked) states.push(asked)
        at = stop - 1
        continue
      }
      if (STATE_PSEUDO[name]) {
        states.push(STATE_PSEUDO[name])
        at = stop - 1
        continue
      }
      element += selector.slice(at, stop)
      at = stop - 1
      continue
    }
    if (c === '[') {
      const end = selector.indexOf(']', at)
      const inside = selector.slice(at + 1, end)
      const name = inside.split('=')[0]
      const value = inside.split('=')[1]?.replace(/['"]/g, '')
      if (STATE_ATTRIBUTE[name] && (value === undefined || value === 'true' || ANY_VALUE.has(name))) {
        states.push(STATE_ATTRIBUTE[name])
        at = end
        continue
      }
    }
    element += c
  }
  if (/\.is-lit(?![\w-])/.test(element)) {
    element = element.replace(/\.is-lit(?![\w-])/, '')
    states.push('open')
  }

  return { element: element.replace(/\s*>\s*/g, ' > ').replace(/\s+/g, ' ').trim(), states }
}

/** The colour tokens (and looks) a value names today, in order and once: `line`, `o-disabled`, `currentColor`, `transparent`, or `literal` for a colour written out. */
export function todayTokens(value, tokens, aliases = {}) {
  const names = varNames(value)
    .map((n) => (n.startsWith('zx-') ? n.slice(3) : n))
    .filter((n, i, all) => all.indexOf(n) === i)
    .filter((n) => tokens.includes(n) || /^(o-|hover-filter|c-[a-z])/.test(n) || value.includes(`var(--zx-${n}`) || /^(title-fill|subtitle-fill)/.test(n))
    .map((n) => aliases[n] ?? n)
  if (/\bcurrentcolor\b/i.test(value)) names.push('currentColor')
  if (names.length === 0 && /\btransparent\b/i.test(value) && !/#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|color-mix)\(/i.test(value)) names.push('transparent')
  if (names.length === 0 && LITERAL.test(value)) names.push('literal')
  if (names.length === 0 && /brightness\(/.test(value)) names.push('brightness')

  return [...new Set(names)]
}

/** A key meets an entry when it is that entry or ends with it after a combinator: `.q-btn-other` is not `.q-btn`. */
const meets = (key, entry) => key === entry || key.endsWith(` ${entry}`) || key.endsWith(` > ${entry}`)
/** From the most to the least specific state a rule can carry. */
const STATE_ORDER = ['disabled', 'focus', 'pulse', 'pressed', 'checked', 'open', 'hover', 'invalid']

function entryList(map) {
  return [
    ...map.entries.map((e) => ({ ...e, kind: 'entry' })),
    ...map.notRoles.map((e) => ({ ...e, kind: 'notRole' })),
  ].flatMap((e) => e.selectors.map((selector) => ({ ...e, selector })))
}

/** `c-role` or `c-role.slot`. */
const splitRef = (ref) => {
  const [role, slot] = ref.split('.')

  return { role, slot: slot ?? null }
}

/** The slot a fill (an SVG paint) takes: the first of line, ground and ink that the role has. */
const fillSlot = (spec) => ['line', 'ground', 'ink'].find((s) => s in spec) ?? 'line'

/**
 * Sets every row against the table. `map` is `scripts/colour-map.json` (`entries`, `notRoles`, `stateDefaults`, `exzedAliases`), `roles` is `scripts/colour-roles.json`'s roles and
 * `side` is `quantum` or `exzed` (whose value of the slot the row is set against). A row is `mapped`, `noSlot` (the role has no such slot), `notRole` (with its reason) or `unmapped`.
 */
export function mapColourRules(rows, map, roles, side = 'quantum', { tokens = [] } = {}) {
  const entries = entryList(map)
  const used = new Set()
  const out = []
  for (const row of rows) {
    const { element, states } = colourStates(row.selector)
    const direct = entries.filter((e) => meets(element, e.selector)).sort((a, b) => b.selector.length - a.selector.length)[0]
    const base = { ...row, element, states, role: null, slot: null, today: todayTokens(row.value, tokens, map.exzedAliases ?? {}).join(' + '), design: null, agrees: null, accepted: null, reason: null }
    const keyword = /^(transparent|inherit|currentcolor)$/i.test(row.value.trim()) || /^\d+px (solid|dashed) transparent$/i.test(row.value.trim())
    if (!direct) {
      out.push({ ...base, kind: keyword ? 'reset' : 'unmapped' })
      continue
    }
    used.add(direct.selector)
    if (direct.kind === 'notRole') {
      out.push({ ...base, kind: 'notRole', reason: direct.reason })
      continue
    }
    const kind = row.slot
    const names = [row.property, kind]
    // eX-Zed may have its own role for a slot (`exzed`): it is read first on that side and never on Quantum's.
    const fromEntry = (holder) => [...(side === 'exzed' ? names.map((n) => holder?.exzed?.[n]) : []), ...names.map((n) => holder?.[n])].find((v) => v !== undefined)
    let ref
    if (states.length === 0) ref = fromEntry(direct)
    else {
      for (const state of STATE_ORDER.filter((s) => states.includes(s))) {
        ref = fromEntry(direct.states?.[state]) ?? fromEntry(map.stateDefaults[state])
        if (ref !== undefined) break
      }
    }
    if (ref === undefined) {
      // `background: transparent`, `color: inherit`, a glyph painted in `currentColor`: the element takes no colour of its own here. Not a role's value; counted and listed apart.
      out.push({ ...base, kind: keyword ? 'reset' : 'unmapped' })
      continue
    }
    // `reset`: the declaration undoes or restates (a hover cancelled, a rest look written again): not a role's value, whatever it names.
    if (ref === 'reset') {
      out.push({ ...base, kind: 'reset' })
      continue
    }
    const { role, slot: named } = splitRef(ref)
    const spec = roles[role]?.[side]
    if (!spec) throw new Error(`The table names ${role} for ${row.selector} (${row.file}:${row.line}), which is not a role of design's file.`)
    const slot = named ?? (kind === 'fill' ? fillSlot(spec) : kind === 'underline' ? 'underline' : kind)
    const design = spec[slot] ?? null
    if (design === null) {
      out.push({ ...base, role, slot, kind: 'noSlot' })
      continue
    }
    const accepted = direct.accept?.[slot] ?? null
    const single = base.today.split(' + ').length === 1 && !['literal', 'brightness'].includes(base.today)
    const agrees = accepted ? true : slot === 'look' || !/^[\w-]+$/.test(design) || !single ? null : base.today === design
    out.push({ ...base, role, slot, design, agrees, accepted, kind: 'mapped' })
  }

  return { rows: out, unused: entries.filter((e) => !used.has(e.selector)).map((e) => e.selector) }
}

const SHORTHANDS = {
  'border-color': ['border'],
  'border-top-color': ['border', 'border-top', 'border-color'],
  'border-right-color': ['border', 'border-right', 'border-color'],
  'border-bottom-color': ['border', 'border-bottom', 'border-color'],
  'border-left-color': ['border', 'border-left', 'border-color'],
  'border-top': ['border'],
  'border-right': ['border'],
  'border-bottom': ['border'],
  'border-left': ['border'],
  'background-color': ['background'],
  'background-image': ['background'],
  'outline-color': ['outline'],
  'text-decoration-color': ['text-decoration'],
}

/**
 * eX-Zed's colour declarations: the theme comes off the selector, and each is sorted as `classify` sorts a declaration: A (Quantum sets that colour on that element, or its
 * shorthand, with other tokens), A= (the same tokens: the rule repeats Quantum) or B (Quantum does not set it there). The role is the element's, from the same table;
 * `design` is design's eX-Zed value for the slot. A rule that does not name the theme is not eX-Zed's.
 */
export function exzedColourRows(exzedRules, quantumRules, map, roles, { tokens }) {
  const aliases = map.exzedAliases ?? {}
  const quantum = colourDeclarations(quantumRules, { tokens })
  const quantumSets = new Map()
  for (const q of quantum) {
    const key = `${colourStates(q.selector).element}${colourStates(q.selector).states.join('')}|${q.property}`
    quantumSets.set(key, todayTokens(q.value, tokens).join(' + '))
  }
  const quantumAt = (base, property) => [property, ...(SHORTHANDS[property] ?? [])].map((p) => quantumSets.get(`${base}|${p}`)).find((v) => v !== undefined)
  const pseudo = []
  for (const rule of exzedRules) {
    for (const selector of topLevel(rule.selector)) {
      if (!namesTheme(selector)) continue
      const base = baseSelector(selector)
      if (base === '') continue
      pseudo.push({ ...rule, selector: base, declarations: rule.declarations })
    }
  }
  const rows = colourDeclarations(pseudo, { tokens })
  const mapped = mapColourRules(rows, map, roles, 'exzed', { tokens }).rows

  return mapped.map((r) => {
    const { element, states } = colourStates(r.selector)
    const there = quantumAt(`${element}${states.join('')}`, r.property)
    const mine = todayTokens(r.value, tokens, aliases).join(' + ')
    const kind = there === undefined ? 'B' : there === mine ? 'A=' : 'A'

    return { ...r, base: r.selector, kind: kind === 'A' || kind === 'A=' ? kind : 'B', mapKind: r.kind, quantumToday: there ?? null }
  })
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
// The data

/** The roles of design's two files, in design's order: name, group, meaning, elements, and each theme's slots. */
export function rolesFromTokens(quantum, exzed) {
  const exzedBy = Object.fromEntries(exzed.color.roles.groups.flatMap((g) => g.roles).map((r) => [r.name, r]))
  const roles = {}
  for (const group of quantum.color.roles.groups) {
    for (const r of group.roles) {
      roles[r.name] = {
        group: group.name,
        meaning: r.meaning,
        elements: r.elements ?? '',
        quantum: r.slots,
        exzed: exzedBy[r.name]?.slots ?? {},
      }
    }
  }

  return roles
}

export const loadRoles = () => JSON.parse(readFileSync(join(ROOT, 'scripts', 'colour-roles.json'), 'utf8'))
export const loadMap = () => JSON.parse(readFileSync(join(ROOT, 'scripts', 'colour-map.json'), 'utf8'))

/** Writes `scripts/colour-roles.json` from the two `tokens.json` files, byte for byte as design wrote the roles. */
export function refresh(quantumPath, exzedPath) {
  const quantum = JSON.parse(readFileSync(quantumPath, 'utf8'))
  const exzed = JSON.parse(readFileSync(exzedPath, 'utf8'))
  const data = {
    source: {
      what: "design's tokens.json `color.roles`: the Quantum design system and the eX-Zed design system",
      quantumUsage: quantum.color.roles.usage,
      exzedUsage: exzed.color.roles.usage,
      tokens: quantum.color.tokens.map((t) => t.name ?? t),
      refresh: 'node scripts/colour-roles.mjs --refresh <Quantum tokens.json> <eX-Zed tokens.json>; never edit by hand',
    },
    roles: rolesFromTokens(quantum, exzed),
  }
  writeFileSync(join(ROOT, 'scripts', 'colour-roles.json'), `${JSON.stringify(data, null, 2)}\n`)

  return data
}

if (import.meta.url === `file://${process.argv[1]}` && process.argv[2] === '--refresh') {
  const data = refresh(process.argv[3], process.argv[4])
  console.log(`${Object.keys(data.roles).length} roles written to scripts/colour-roles.json`)
}

export { SRC, ROOT, isExzedFile, parseRules, stylesheets, TOKEN_FILES }

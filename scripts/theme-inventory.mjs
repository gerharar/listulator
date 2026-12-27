// The theme inventory (task 54.0, Phase 54): what eX-Zed sets as rules of its own, and what Quantum writes as literals a token already holds.
// It reads every stylesheet under web/src and writes a Markdown report; nothing in the app reads it.
//
//   node scripts/theme-inventory.mjs [out.md]       (from the repo root; prints to stdout without a path)
//   node scripts/theme-inventory.mjs --type-a   (59.6: the eX-Zed type declarations a role token could carry, as JSON; Phase 59 takes them to zero)
//   node scripts/theme-inventory.mjs --type-literals   (59.7: the size, weight and tracking Quantum writes without reading a role, as JSON; the guard holds it to the off-role list)
//   node scripts/theme-inventory.mjs --type-roles [out.md]   (59.0: every Quantum rule that sets type, mapped onto H-038's ten roles)
//   node scripts/theme-inventory.mjs --colour-roles [out.md]   (60.0: every rule that sets a colour, mapped onto design's 45 colour roles; `scripts/colour-roles.mjs` and `colour-roles-report.mjs`)
//
// eX-Zed side: every rule whose selector names `.theme-exzed` (not inside `:not(...)`), each declaration sorted against the Quantum rules for the same selector
// with the theme taken off it:
//   T   a custom property: already a token value, set by the theme
//   A   Quantum sets the same property (or its shorthand) on that selector with another value: a token could carry it
//   A=  the same, with the same value: the rule repeats Quantum
//   B   Quantum does not set it there: a different structure, which stays a rule
// Selectors are matched exactly (whitespace collapsed, a class doubled for weight counted once), so a property Quantum sets through another selector for the same
// element counts as B: the report errs towards B.
//
// Quantum side: in every stylesheet but the token files and eX-Zed's own, the literals of six groups (z-index, shadow, duration, easing, opacity, size) and the
// token whose value they equal, or none. Spacing is out of scope (the plan).
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const SRC = join(ROOT, 'web', 'src')

/** Comments become spaces, newlines kept, so offsets still give line numbers. */
const uncomment = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))

/** Splits on the commas outside parentheses and brackets. */
export function topLevel(text) {
  const parts = []
  let depth = 0
  let start = 0
  for (let at = 0; at < text.length; at++) {
    const c = text[at]
    if (c === '(' || c === '[') depth++
    else if (c === ')' || c === ']') depth--
    else if (c === ',' && depth === 0) {
      parts.push(text.slice(start, at))
      start = at + 1
    }
  }

  return [...parts, text.slice(start)].map((part) => part.trim()).filter(Boolean)
}

/** The declarations of a rule's body, with the line each starts on. */
function declarations(body, offset, lineAt) {
  const found = []
  let depth = 0
  let quote = ''
  let start = 0
  const flush = (end) => {
    const text = body.slice(start, end)
    const colon = text.indexOf(':')
    if (colon > 0) {
      const property = text.slice(0, colon).trim().toLowerCase()
      const value = text.slice(colon + 1).trim().replace(/\s*!important$/, '')
      const lead = text.length - text.trimStart().length
      if (property && value) found.push({ property, value, line: lineAt(offset + start + lead) })
    }
    start = end + 1
  }
  for (let at = 0; at < body.length; at++) {
    const c = body[at]
    if (quote) {
      if (c === quote && body[at - 1] !== '\\') quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '(') depth++
    else if (c === ')') depth--
    else if (c === ';' && depth === 0) flush(at)
  }
  flush(body.length)

  return found
}

/**
 * Every style rule of a stylesheet: its selector, the at-rules around it, its declarations. Braces inside strings and parentheses (a `url(data:…)`)
 * are not structure; `@keyframes` and `@font-face` are left out.
 */
export function parseRules(source, file = '') {
  const css = uncomment(source)
  const lines = [0]
  for (let at = 0; at < css.length; at++) if (css[at] === '\n') lines.push(at + 1)
  const lineAt = (offset) => {
    let low = 0
    let high = lines.length - 1
    while (low < high) {
      const mid = (low + high + 1) >> 1
      if (lines[mid] <= offset) low = mid
      else high = mid - 1
    }
    return low + 1
  }
  const rules = []
  const walk = (from, to, context) => {
    let at = from
    let preludeStart = from
    let depth = 0
    let quote = ''
    while (at < to) {
      const c = css[at]
      if (quote) {
        if (c === quote && css[at - 1] !== '\\') quote = ''
      } else if (c === '"' || c === "'") quote = c
      else if (c === '(') depth++
      else if (c === ')') depth--
      else if (c === ';' && depth === 0) preludeStart = at + 1
      else if (c === '{' && depth === 0) {
        // Find the matching close brace.
        let level = 1
        let end = at + 1
        let q = ''
        let paren = 0
        while (end < to && level > 0) {
          const d = css[end]
          if (q) {
            if (d === q && css[end - 1] !== '\\') q = ''
          } else if (d === '"' || d === "'") q = d
          else if (d === '(') paren++
          else if (d === ')') paren--
          else if (paren === 0 && d === '{') level++
          else if (paren === 0 && d === '}') level--
          end++
        }
        const prelude = css.slice(preludeStart, at).replace(/\s+/g, ' ').trim()
        const bodyStart = at + 1
        const bodyEnd = end - 1
        if (prelude.startsWith('@')) {
          if (!/^@(-webkit-)?keyframes|^@font-face/.test(prelude)) walk(bodyStart, bodyEnd, context ? `${context} ${prelude}` : prelude)
        } else if (prelude) {
          rules.push({ file, selector: prelude, context, line: lineAt(preludeStart + (css.slice(preludeStart, at).length - css.slice(preludeStart, at).trimStart().length)), declarations: declarations(css.slice(bodyStart, bodyEnd), bodyStart, lineAt) })
        }
        at = end
        preludeStart = end
        continue
      }
      at++
    }
  }
  walk(0, css.length, '')

  return rules
}

/** A selector names the theme when `.theme-exzed` is in it outside any `:not(...)`. */
export const namesTheme = (selector) => selector.replace(/:not\([^)]*\)/g, '').includes('.theme-exzed')

/** A selector with the theme taken off: the class on the root, a skin on it, and a class doubled for weight counted once. */
export function baseSelector(selector) {
  return selector
    .replace(/^\s*(?:html|:root)\.theme-exzed((?:\[data-theme=[^\]]*\])*)\s*/, '')
    .replace(/\.theme-exzed/g, '')
    .replace(/(\.[\w-]+)\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The shorthand a longhand belongs to, so `border-width` meets `border`. */
const SHORTHANDS = ['border', 'padding', 'margin', 'font', 'background', 'outline', 'grid', 'flex', 'transition', 'animation', 'inset', 'gap', 'overflow', 'text-decoration', 'list-style', 'mask', '-webkit-mask', 'place', 'columns']
const family = (property) => SHORTHANDS.find((short) => property === short || property.startsWith(`${short}-`)) ?? property

/**
 * The line height a `font:` shorthand sets, when it sets one (`font: 600 13px/1 ...`): the part after the slash. A shorthand with no slash sets none (59.0:
 * it was missed, so a line height written inside Quantum's `font:` was class B for the eX-Zed rule that sets it, and was never counted as type A).
 */
export function lineHeightInFont(value) {
  const found = /\d(?:\.\d+)?(?:px|em|rem|%|pt|ch|vh|vw)?\s*\/\s*(var\([^)]*\)|[\d.]+(?:px|em|rem|%|pt)?|normal)/.exec(value)

  return found ? found[1] : undefined
}

/** The type properties a role carries, by the properties a `font:` shorthand sets. */
const ROLE_PROPERTIES = ['font-size', 'font-weight', 'line-height']

/**
 * Which type properties Quantum's rules for an element take from a role (59.6): `font: var(--type-body) …` carries the size, the weight and the line;
 * `letter-spacing: var(--type-caps-tracking)` and `line-height: var(--type-body-line)` carry theirs. A literal written after it takes the property back
 * (a one-box line beside a role is layout; a weight-600 exception, an off-role size and a glyph size are literals).
 */
function trackRoles(props, property, value) {
  const roles = props.get('roles') ?? new Set()
  const fromRole = value.includes('var(--type-')
  const named = /var\(--type-([a-z]+)(?:-line)?\)/.exec(value)?.[1]
  if (named && (property === 'font' || property === 'line-height')) props.set('role', named)
  const take = (name) => {
    if (fromRole) roles.add(name)
    else roles.delete(name)
  }
  if (property === 'font') for (const name of ROLE_PROPERTIES) take(name)
  else if (property === 'text-transform') roles.add(property)
  else if (['font-size', 'font-weight', 'line-height', 'letter-spacing'].includes(property)) take(property)
  props.set('roles', roles)
}

/** Whether Quantum's rule for the element reads a role for the property an eX-Zed declaration sets (the `font:` shorthand: for its size or its weight). */
function readsRole(props, property, value, lineTokens) {
  const roles = props?.get('roles')
  if (!roles || !TYPE_PROPERTIES.has(property)) return false
  // A line that is not the role's own line in this theme is layout (design's rule: a box keeps the line it needs): the role could not carry it.
  const roleLine = lineTokens.get(props.get('role'))
  if (property === 'line-height' && roleLine !== undefined && roleLine !== value.replace(/\s+/g, ' ').trim()) return false
  if (property === 'font-size' && /^0(px)?$/.test(value.trim())) return false
  if (property === 'font') return roles.has('font-size') || roles.has('font-weight')

  return roles.has(property)
}

/** Each eX-Zed declaration with its kind (T, A, A= or B), against the Quantum rules. */
export function classify(exzedRules, quantumRules) {
  const quantum = new Map()
  for (const rule of quantumRules) {
    for (const selector of topLevel(rule.selector)) {
      if (namesTheme(selector)) continue
      const key = baseSelector(selector)
      const props = quantum.get(key) ?? new Map()
      for (const { property, value } of rule.declarations) {
        props.set(property, value)
        props.set(`family:${family(property)}`, value)
        // The shorthand's own line height is a line height on this selector, until a later declaration sets another.
        if (property === 'font') {
          const inside = lineHeightInFont(value)
          if (inside !== undefined) props.set('line-height', inside)
          // A role's shorthand (`var(--type-body)`) carries its line: the role gives it, though no slash is written.
          else if (value.includes('var(--type-')) props.set('line-height', value)
          else props.delete('line-height')
        }
        trackRoles(props, property, value)
      }
      quantum.set(key, props)
    }
  }
  // The line each role has in this theme (`--type-body-line: 24px` on the root), when the stylesheets give one.
  const lineTokens = new Map()
  for (const rule of exzedRules) {
    for (const selector of topLevel(rule.selector)) {
      if (!namesTheme(selector) || baseSelector(selector) !== '') continue
      for (const { property, value } of rule.declarations) {
        const role = /^--type-([a-z]+)-line$/.exec(property)?.[1]
        if (role) lineTokens.set(role, value.replace(/\s+/g, ' ').trim())
      }
    }
  }
  const sorted = []
  for (const rule of exzedRules) {
    for (const selector of topLevel(rule.selector)) {
      if (!namesTheme(selector)) continue
      const base = baseSelector(selector)
      const props = quantum.get(base)
      for (const { property, value, line } of rule.declarations) {
        const roleRead = readsRole(props, property, value, lineTokens)
        let kind = 'B'
        if (property.startsWith('--')) kind = 'T'
        else if (props?.has(property)) kind = props.get(property).replace(/\s+/g, ' ') === value.replace(/\s+/g, ' ') ? 'A=' : 'A'
        // eX-Zed's own `font:` with a line height meets a Quantum `line-height` (the two ways to write one).
        else if (property === 'font' && lineHeightInFont(value) !== undefined && props?.has('line-height')) kind = 'A'
        else if (props?.has(`family:${family(property)}`)) kind = 'A'
        sorted.push({ file: rule.file, line, ruleLine: rule.line, selector, base, property, value, kind, roleRead })
      }
    }
  }

  return sorted
}

/** A value in a form that does not depend on how it was typed (as the guards' `plain`). */
const plain = (value) =>
  value
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ',')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\b0\./g, '.')
    .replace(/(\.\d*[1-9])0+\b/g, '$1')
    .trim()

const SIZE_PROPERTIES = new Set(['width', 'height', 'min-width', 'min-height', 'max-width', 'max-height', 'flex-basis'])
const DURATION_PROPERTIES = new Set(['transition', 'transition-duration', 'transition-delay', 'animation', 'animation-duration', 'animation-delay'])
const ms = (text) => (text.endsWith('ms') ? Number(text.slice(0, -2)) : Number(text.slice(0, -1)) * 1000)

/** The groups of tokens 54.1 reads, by name. */
function groupOf(name) {
  if (name.startsWith('--z-')) return 'z-index'
  if (name.startsWith('--e-')) return 'shadow'
  if (name.startsWith('--d-')) return 'duration'
  if (name === '--ease') return 'easing'
  if (name.startsWith('--o-')) return 'opacity'
  if (name.startsWith('--s-') || name.startsWith('--font-')) return null

  return 'size'
}

/** Quantum's literals of the six groups, each with the token whose value it equals, or none. */
export function quantumLiterals(rules, tokens) {
  const byGroup = { 'z-index': [], shadow: [], duration: [], easing: [], opacity: [], size: [] }
  for (const [name, value] of Object.entries(tokens)) {
    const group = groupOf(name)
    if (group) byGroup[group].push([name, value])
  }
  const tokenFor = (group, equal) => byGroup[group].find(([, value]) => equal(value))?.[0]
  const found = []
  const add = (rule, d, group, literal, token) => found.push({ file: rule.file, line: d.line, selector: rule.selector, property: d.property, group, literal, token })
  for (const rule of rules) {
    for (const d of rule.declarations) {
      if (d.property.startsWith('--')) continue
      const value = d.value
      if (d.property === 'z-index' && /^-?\d+$/.test(value)) add(rule, d, 'z-index', value, tokenFor('z-index', (t) => t === value))
      if (d.property === 'box-shadow' && !value.includes('var(') && value !== 'none') add(rule, d, 'shadow', plain(value), tokenFor('shadow', (t) => plain(t) === plain(value)))
      if (d.property === 'opacity' && /^[\d.]+$/.test(value)) add(rule, d, 'opacity', plain(value), tokenFor('opacity', (t) => Number(t) === Number(value)))
      if (DURATION_PROPERTIES.has(d.property)) {
        for (const literal of value.replace(/var\([^)]*\)/g, '').match(/(?<![\w.-])\d*\.?\d+m?s\b/g) ?? []) add(rule, d, 'duration', literal, tokenFor('duration', (t) => ms(t) === ms(literal)))
      }
      for (const literal of value.match(/cubic-bezier\([^)]*\)/g) ?? []) add(rule, d, 'easing', plain(literal), tokenFor('easing', (t) => plain(t) === plain(literal)))
      if (SIZE_PROPERTIES.has(d.property) && /^\d*\.?\d+px$/.test(value)) {
        const token = tokenFor('size', (t) => t === value)
        if (token) add(rule, d, 'size', value, token)
      }
    }
  }

  return found
}

/**
 * Type A (59.6, what Phase 59 takes to zero): an eX-Zed type declaration on an element whose Quantum rule reads a role for that property, so the theme's role token could
 * carry it (A), or already repeats it (A=). Where Quantum's own value is a literal (a one-box line that is layout, an off-role size, a weight-600 exception, a glyph
 * size) there is no role to carry it: the declaration is the theme's own, and the off-role literals are pinned by the guards (59.5, 59.7).
 */
export const isTypeA = (declaration) => (declaration.kind === 'A' || declaration.kind === 'A=') && declaration.roleRead

/**
 * The size, weight and tracking Quantum writes without reading a role (59.7): `font-size`, `font-weight`, `letter-spacing` and the `font` shorthand whose value has no
 * `var(--type-…)`. A rule that names the theme is eX-Zed's, not Quantum's. The guard holds this list equal to design's off-role list and its named exceptions.
 */
export function literalTypeDeclarations(rules) {
  const sizeWeightTracking = new Set(['font', 'font-size', 'font-weight', 'letter-spacing'])

  return rules
    .filter((rule) => topLevel(rule.selector).some((selector) => !namesTheme(selector)))
    .flatMap((rule) =>
      rule.declarations
        .filter(({ property, value }) => sizeWeightTracking.has(property) && !value.includes('var(--type-'))
        .map(({ property, value, line }) => ({ file: rule.file, line, selector: rule.selector.replace(/\s+/g, ' ').trim(), property, value })),
    )
}

/** What `--type-literals` prints: the literals of every Quantum stylesheet (the token files and eX-Zed's and Moebius's own are not Quantum's rules). */
export function quantumTypeLiterals() {
  const all = stylesheets().sort().flatMap((path) => parseRules(readFileSync(join(SRC, path), 'utf8'), path))

  return literalTypeDeclarations(all.filter((rule) => !TOKEN_FILES.has(rule.file) && !isExzedFile(rule.file) && !isMoebiusFile(rule.file)))
}

// ---- 59.0: Quantum's type, mapped onto H-038's ten roles --------------------------------------------------------------------------------------------------------

/** What counts as setting type (H-038: size, weight, tracking and the line height of text that wraps; the family stays in the component, so it is not type here). */
export const TYPE_PROPERTIES = new Set(['font', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-transform'])

/**
 * A selector in the form the table is written in: a state (`:hover`, `:focus-visible`, `:where(:not(:disabled))`) is not another rule, a class and a pseudo-element
 * (`::after`, `::placeholder`) are; spaces collapsed, `>` spaced the same way.
 */
export function typeKey(selector) {
  let out = ''
  for (let at = 0; at < selector.length; at++) {
    const c = selector[at]
    if (c === ':' && selector[at + 1] !== ':' && selector[at - 1] !== ':') {
      // A pseudo-class: its name, and its parentheses when it has them, are dropped.
      let end = at + 1
      while (end < selector.length && /[\w-]/.test(selector[end])) end++
      if (selector[end] === '(') {
        let depth = 0
        for (; end < selector.length; end++) {
          if (selector[end] === '(') depth++
          else if (selector[end] === ')' && --depth === 0) {
            end++
            break
          }
        }
      }
      at = end - 1
      continue
    }
    out += c
  }

  return out.replace(/\s*>\s*/g, ' > ').replace(/\s+/g, ' ').trim()
}

/** A key meets an entry when it is that entry or ends with it after a combinator: `.q-btn-other` is not `.q-btn`. */
const meets = (key, entry) => key === entry || key.endsWith(` ${entry}`)
/** A selector as its ancestors (with the trailing space) and its last compound. */
const splitLast = (selector) => {
  const at = selector.lastIndexOf(' ')

  return [selector.slice(0, at + 1), selector.slice(at + 1)]
}
/** The same element with more classes on it (`.q-tabs button.on` for `.q-tabs button`): a variant, to be read by a person. */
const variantOf = (key, entry) => {
  const [keyAncestors, keyLast] = splitLast(key)
  const [entryAncestors, entryLast] = splitLast(entry)

  return keyLast.startsWith(entryLast) && /^\.[\w-]/.test(keyLast.slice(entryLast.length)) && keyAncestors.endsWith(entryAncestors)
}

/**
 * Every rule of Quantum's that sets type, one row per selector, mapped onto the role H-038 gives it. `table` is `scripts/type-roles.json`. A row is `mapped` (an entry
 * of the table), `modifier` (a modifier of a role: the primary button, a kicker's `.section`), `kept` (weight 600 kept inside a role), `glyph` or `off` (off the roles,
 * as design lists them), `base` (the root and the form resets: not in H-038), `variant` (the same element with another class on it: not listed by design, to be read) or `unmapped` (nothing in the table).
 * `unused` is the table's entries that no rule matched: set in code, gone, or written with another selector.
 */
export function mapTypeRules(rules, table) {
  const entries = [
    ...table.mapped.flatMap((entry) => entry.selectors.map((selector) => ({ selector, kind: 'mapped', role: entry.role, change: entry.change, note: entry.note }))),
    ...table.modifiers.flatMap((entry) => entry.selectors.map((selector) => ({ selector, kind: 'modifier', role: entry.role, change: entry.change, note: entry.note ?? null }))),
    ...table.keptInRole.map((selector) => ({ selector, kind: 'kept', role: null, change: null, note: 'weight 600 kept inside its role' })),
    ...table.glyphs.map((selector) => ({ selector, kind: 'glyph', role: null, change: null, note: 'a glyph, off the roles' })),
    ...table.offRole.map((selector) => ({ selector, kind: 'off', role: null, change: null, note: 'off the roles, as they are' })),
    ...(table.baseRules ?? []).map((entry) => ({ selector: entry.selector, kind: 'base', role: null, change: null, note: entry.note })),
  ]
  const used = new Set()
  const rows = []
  for (const rule of rules) {
    const set = rule.declarations.filter((d) => TYPE_PROPERTIES.has(d.property)).map((d) => [d.property, d.value])
    if (set.length === 0) continue
    for (const selector of topLevel(rule.selector)) {
      if (namesTheme(selector)) continue
      const key = typeKey(selector)
      const direct = entries.filter((e) => (e.kind === 'base' ? key === e.selector : meets(key, e.selector))).sort((a, b) => b.selector.length - a.selector.length)[0]
      const variant = direct ? undefined : entries.filter((e) => variantOf(key, e.selector)).sort((a, b) => b.selector.length - a.selector.length)[0]
      const entry = direct ?? variant
      if (direct) used.add(direct.selector)
      rows.push({
        file: rule.file,
        line: rule.line,
        context: rule.context,
        selector,
        key,
        set,
        kind: direct ? direct.kind : variant ? 'variant' : 'unmapped',
        role: entry?.role ?? null,
        entry: entry?.selector ?? null,
        change: direct?.change ?? null,
        note: entry?.note ?? null,
      })
    }
  }

  return { rows, unused: entries.filter((e) => !used.has(e.selector) && (e.kind === 'mapped' || e.kind === 'off')).map((e) => e.selector) }
}

const CHANGE_PROPERTY = { size: 'font-size', weight: 'font-weight', line: 'line-height', tracking: 'letter-spacing' }

/** What a row sets for one of design's four words (size, weight, line, tracking): a longhand, or what the `font:` shorthand holds; `undefined` when it sets none. */
function setValue(set, word) {
  const property = CHANGE_PROPERTY[word]
  const longhand = [...set].reverse().find(([name]) => name === property)
  if (longhand) return longhand[1]
  const shorthand = [...set].reverse().find(([name]) => name === 'font')
  if (!shorthand) return undefined
  const found = /^(?:(?:italic|normal)\s+)?(\d{3})\s+([\d.]+px)(?:\s*\/\s*([\d.]+(?:px)?))?/.exec(shorthand[1])
  if (!found) return undefined

  return { size: found[2], weight: found[1], line: found[3] }[word]
}

/** Numbers compared as numbers (`0.022em` and `.022em`), the words `none` and `normal` as no value. */
const same = (a, b) => {
  const norm = (v) => (v === undefined || v === 'none' || v === 'normal' || v === '0' || v === '0em' ? 'none' : String(v).replace(/^(-?)0\./, '$1.').replace(/px$/, ''))

  return norm(a) === norm(b)
}

/**
 * Design's table says, for a rule that changes, what it was (`size 22px→24px, line 1.2→1.1`). The "from" half checked against what the code sets today, for each row of
 * the table: a mismatch is a row where the table and this branch disagree, to be read before the role is built. A change that is not a plain "from→to" (a note) is skipped.
 */
export function fromMismatches(rows) {
  const found = []
  for (const row of rows) {
    if (!row.change) continue
    for (const part of row.change.split(/,\s*/)) {
      const m = /^(size|weight|line|tracking)\s+(\S+?)\s*→\s*(\S+)$/.exec(part.trim())
      if (!m) continue
      const [, property, from] = m
      const value = setValue(row.set, property)
      if (!same(from, value)) found.push({ key: row.key, file: row.file, line: row.line, property, from, found: value ?? 'none' })
    }
  }

  return found
}

/** Every stylesheet under web/src, as a path from there. */
export function stylesheets(dir = SRC) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return stylesheets(path)
    return entry.name.endsWith('.css') ? [relative(SRC, path)] : []
  })
}

/** The custom properties a stylesheet defines on `html` (the first definition of each). */
export function tokensOf(path) {
  const tokens = {}
  for (const rule of parseRules(readFileSync(join(SRC, path), 'utf8'))) {
    if (!/^(html|:root)$/.test(rule.selector)) continue
    for (const { property, value } of rule.declarations) if (property.startsWith('--') && !(property in tokens)) tokens[property] = value
  }
  return tokens
}

export const TOKEN_FILES = new Set(['styles/quantum/tokens.css', 'styles/theme/contract.css'])
export const isExzedFile = (path) => /^styles\/theme\/exzed[\w-]*\.css$/.test(path)
export const isMoebiusFile = (path) => /^styles\/theme\/moebius[\w-]*\.css$/.test(path)
const kinds = ['T', 'A', 'A=', 'B']
const row = (cells) => `| ${cells.join(' | ')} |`

/** Every eX-Zed type declaration that is type A (59.6) in the stylesheets today, with where it is: what `--type-a` prints and the guard reads. */
export function typeADeclarations() {
  const all = stylesheets().sort().flatMap((path) => parseRules(readFileSync(join(SRC, path), 'utf8'), path))
  const exzedRules = all.filter((rule) => topLevel(rule.selector).some(namesTheme))
  const quantumRules = all.filter((rule) => !TOKEN_FILES.has(rule.file) && topLevel(rule.selector).some((s) => !namesTheme(s)))

  return classify(exzedRules, quantumRules)
    .filter(isTypeA)
    .map(({ file, line, selector, property, value, kind }) => ({ file, line, selector, property, value, kind }))
}

export function report() {
  const files = stylesheets().sort()
  const all = files.flatMap((path) => parseRules(readFileSync(join(SRC, path), 'utf8'), path))
  const exzedRules = all.filter((rule) => topLevel(rule.selector).some(namesTheme))
  const quantumRules = all.filter((rule) => !TOKEN_FILES.has(rule.file) && topLevel(rule.selector).some((s) => !namesTheme(s)))
  const sorted = classify(exzedRules, quantumRules)
  const tokens = { ...tokensOf('styles/quantum/tokens.css'), ...tokensOf('styles/theme/contract.css') }
  const literals = quantumLiterals(
    quantumRules.filter((rule) => !isExzedFile(rule.file) && !isMoebiusFile(rule.file)).map((rule) => ({ ...rule, selector: topLevel(rule.selector).filter((s) => !namesTheme(s)).join(', ') })),
    tokens,
  )

  const selectorCount = exzedRules.reduce((sum, rule) => sum + topLevel(rule.selector).filter(namesTheme).length, 0)
  const count = (list, kind) => list.filter((d) => d.kind === kind).length
  const out = []
  out.push(`Generated by \`node scripts/theme-inventory.mjs\` on ${new Date().toISOString().slice(0, 10)}.`, '')
  out.push(`- Stylesheets under \`web/src\`: ${files.length}, of which eX-Zed's own (\`styles/theme/exzed*.css\`): ${files.filter(isExzedFile).length}.`)
  out.push(`- Rules that name \`.theme-exzed\`: ${exzedRules.length} (${selectorCount} selectors); in eX-Zed's own stylesheets: ${exzedRules.filter((r) => isExzedFile(r.file)).length}; elsewhere: ${exzedRules.filter((r) => !isExzedFile(r.file)).map((r) => `\`${r.file}:${r.line}\``).join(', ') || 'none'}.`)
  out.push(`- Their declarations, one per selector: ${sorted.length}: T ${count(sorted, 'T')}, A ${count(sorted, 'A')}, A= ${count(sorted, 'A=')}, B ${count(sorted, 'B')}.`, '')

  out.push('### By stylesheet', '', row(['Stylesheet', 'Selectors', ...kinds, 'Selectors all A/A=']), row(['---', '---:', '---:', '---:', '---:', '---:', '---:']))
  for (const file of [...new Set(sorted.map((d) => d.file))].sort()) {
    const mine = sorted.filter((d) => d.file === file)
    const bySelector = new Map()
    for (const d of mine) bySelector.set(`${d.ruleLine}|${d.selector}`, [...(bySelector.get(`${d.ruleLine}|${d.selector}`) ?? []), d.kind])
    const allA = [...bySelector.values()].filter((ks) => ks.every((k) => k === 'A' || k === 'A=' || k === 'T') && ks.some((k) => k !== 'T')).length
    out.push(row([`\`${file}\``, bySelector.size, ...kinds.map((k) => count(mine, k)), allA]))
  }
  out.push('')

  out.push('### By component class (the first `.q-…` class of the selector, theme taken off; the 25 with most A)', '', row(['Class', ...kinds]), row(['---', '---:', '---:', '---:', '---:']))
  const classOf = (base) => base.match(/\.q-[\w-]+/)?.[0] ?? (base === '' ? '(the root: tokens)' : '(no .q- class)')
  const byClass = new Map()
  for (const d of sorted) byClass.set(classOf(d.base), [...(byClass.get(classOf(d.base)) ?? []), d])
  for (const [name, list] of [...byClass].sort((x, y) => count(y[1], 'A') - count(x[1], 'A')).slice(0, 25)) out.push(row([`\`${name}\``, ...kinds.map((k) => count(list, k))]))
  out.push('')

  out.push('### By property (A only: what tokens would carry; the 25 most common)', '', row(['Property', 'A']), row(['---', '---:']))
  const byProperty = new Map()
  for (const d of sorted.filter((x) => x.kind === 'A')) byProperty.set(d.property, (byProperty.get(d.property) ?? 0) + 1)
  for (const [property, n] of [...byProperty].sort((x, y) => y[1] - x[1]).slice(0, 25)) out.push(row([`\`${property}\``, n]))
  out.push('')

  out.push("### Quantum literals in the six groups (outside the token files and eX-Zed's own)", '', row(['Group', 'Equal to a token', 'No token']), row(['---', '---:', '---:']))
  for (const group of ['z-index', 'shadow', 'duration', 'easing', 'opacity', 'size']) {
    const mine = literals.filter((l) => l.group === group)
    out.push(row([group, mine.filter((l) => l.token).length, group === 'size' ? '(not listed)' : mine.filter((l) => !l.token).length]))
  }
  out.push('')
  for (const group of ['z-index', 'shadow', 'duration', 'easing', 'opacity', 'size']) {
    const mine = literals.filter((l) => l.group === group)
    if (mine.length === 0) continue
    out.push(`#### ${group}`, '')
    for (const l of mine) out.push(`- \`${l.file}:${l.line}\` \`${l.property}: … ${l.literal}\` ${l.token ? `= \`${l.token}\`` : '(no token)'}`)
    out.push('')
  }

  return out.join('\n')
}

/** The type-roles map (59.0): `node scripts/theme-inventory.mjs --type-roles [out.md]`. Reads `scripts/type-roles.json` (H-038's table). */
export function typeRolesReport(table = JSON.parse(readFileSync(join(ROOT, 'scripts', 'type-roles.json'), 'utf8'))) {
  const files = stylesheets().sort()
  const all = files.flatMap((path) => parseRules(readFileSync(join(SRC, path), 'utf8'), path))
  const quantum = all.filter((rule) => !TOKEN_FILES.has(rule.file) && !isExzedFile(rule.file) && topLevel(rule.selector).some((s) => !namesTheme(s)))
  const { rows, unused } = mapTypeRules(quantum, table)
  const exzedRules = all.filter((rule) => topLevel(rule.selector).some(namesTheme))
  const typeOnly = (list) => list.filter((d) => TYPE_PROPERTIES.has(d.property))
  const exzedType = typeOnly(classify(exzedRules, quantum))

  const cell = (text) => String(text ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|')
  const where = (r) => `\`${r.file.replace(/^components\/quantum\//, '').replace(/^screens\//, '')}:${r.line}\`${r.context ? ` (${r.context})` : ''}`
  const setText = (r) => r.set.map(([p, v]) => `${p}: ${v}`).join('; ')
  const byKind = (kind) => rows.filter((r) => r.kind === kind)
  const out = []
  out.push('# Type roles map (task 59.0)', '')
  out.push(`Generated by \`node scripts/theme-inventory.mjs --type-roles\` on ${new Date().toISOString().slice(0, 10)}, from \`scripts/type-roles.json\` (${table.source.what}) and the stylesheets under \`web/src\`. Nothing in the app reads it.`, '')
  out.push('Every Quantum rule that sets type (size, weight, line height, tracking, case, or the `font:` shorthand; colour and the family alone are not type) is one row per selector, mapped by its last compounds onto the entry of H-038 it ends with, the most specific entry first. A **variant** is the same element with another class on it, which design does not list: read each. **Unmapped** is a rule the table does not name.', '')
  out.push('## Counts', '')
  out.push(row(['', 'Design (H-038)', 'This map']), row(['---', '---:', '---:']))
  out.push(row(['Rules in the table (153 entries + 12 off the roles)', table.source.counts.rules, `${table.mapped.length} + ${table.offRole.length}`]))
  out.push(row(['Of them that change in Quantum', table.source.counts.change, table.mapped.filter((e) => e.change).length]))
  out.push(row(['Off the roles, as they are', table.source.counts.offRole, table.offRole.length]), '')
  out.push(`- Quantum rules (selectors) that set type in the stylesheets: **${rows.length}**: ${['mapped', 'modifier', 'kept', 'glyph', 'off', 'base', 'variant', 'unmapped'].map((k) => `${k} ${byKind(k).length}`).join(', ')}.`)
  out.push(`- Entries of the table that no rule matched (set in code, gone, or written with another selector): **${unused.length}**.`, '')

  const roleNames = Object.keys(table.roles)
  for (const role of roleNames) {
    const spec = table.roles[role]
    out.push(`## \`${role}\``, '', `${spec.family === 'mono' ? 'mono ' : ''}${spec.weight} / ${spec.size}px / ${spec.line}${spec.tracking ? `, ${spec.tracking}` : ''}${spec.capitals ? ', capitals' : ''}${spec.note ? ` (${spec.note})` : ''}`, '')
    const mine = rows.filter((r) => r.role === role && ['mapped', 'modifier', 'variant'].includes(r.kind))
    if (mine.length === 0) {
      out.push('_No rule._', '')
      continue
    }
    out.push(row(['Selector', 'Kind', 'Where', 'Sets today', "Design's change"]), row(['---', '---', '---', '---', '---']))
    for (const r of mine) out.push(row([`\`${cell(r.selector)}\``, r.kind === 'variant' ? `variant of \`${cell(r.entry)}\`` : r.kind, where(r), `\`${cell(setText(r))}\``, cell(r.change ?? r.note ?? '')]))
    out.push('')
  }

  const section = (title, list, lead) => {
    out.push(`## ${title}`, '')
    if (lead) out.push(lead, '')
    if (list.length === 0) {
      out.push('_None._', '')
      return
    }
    out.push(row(['Selector', 'Where', 'Sets today', 'Note']), row(['---', '---', '---', '---']))
    for (const r of list) out.push(row([`\`${cell(r.selector)}\``, where(r), `\`${cell(setText(r))}\``, cell(r.note ?? '')]))
    out.push('')
  }
  // The five families built in 54.2 hold their type in `--type-*` tokens (59.1 takes them to the roles): read through them, as the page does.
  const tokens = { ...tokensOf('styles/quantum/tokens.css'), ...tokensOf('styles/theme/contract.css') }
  const resolve = (value) => value.replace(/var\((--[\w-]+)\)/g, (whole, name) => tokens[name] ?? whole)
  const mismatches = fromMismatches(rows.filter((r) => ['mapped', 'modifier'].includes(r.kind)).map((r) => ({ ...r, set: r.set.map(([property, value]) => [property, resolve(resolve(value))]) })))
  out.push("## Design's \"from\" values against the code", '')
  out.push(`Each change in H-038 says what the rule was (\`size 22px→24px\`). Checked against what the rule sets now: **${mismatches.length}** disagree${mismatches.length === 0 ? ', so the table describes this branch as it is' : ''}.`, '')
  if (mismatches.length > 0) {
    out.push(row(['Selector', 'Where', 'Property', 'Design says it is', 'The code has']), row(['---', '---', '---', '---', '---']))
    for (const m of mismatches) out.push(row([`\`${cell(m.key)}\``, `\`${m.file}:${m.line}\``, m.property, m.from, m.found]))
    out.push('')
  }
  section('Off the roles, as design lists them', [...byKind('off'), ...byKind('glyph')], 'The 12 of H-038 and the five glyphs: they keep what they set.')
  section('Base: the root and the form resets (not in H-038)', byKind('base'), 'What an element with no role inherits, and `font: inherit` on the form controls. Design has not said what `body`\'s 15px / 1.45 becomes once every text has a role.')
  section('Weight 600 kept inside a role', byKind('kept'))
  section('Not in the table (to be answered by design or brought onto a role)', byKind('unmapped'), 'Rules that set type and that H-038 does not name. Each is a question for design, or a rule to bring onto the role of its element.')
  out.push('## Entries of the table that no rule matched', '')
  out.push(unused.length === 0 ? '_None._' : unused.map((u) => `- \`${u}\``).join('\n'), '')
  out.push('## Set in code, not in a stylesheet', '', row(['Where', 'Today', 'Role', 'Change']), row(['---', '---', '---', '---']))
  for (const c of table.codeSet) out.push(row([cell(c.where), cell(c.today), c.role, cell(c.change)]))
  out.push('')
  const exKinds = ['A', 'A=', 'B']
  out.push("## eX-Zed's type declarations, by the classifier of 59.0 (a line height inside Quantum's `font:` is now A)", '')
  out.push(`Type declarations in rules that name \`.theme-exzed\`: **${exzedType.length}**: ${exKinds.map((k) => `${k} ${exzedType.filter((d) => d.kind === k).length}`).join(', ')}, T ${exzedType.filter((d) => d.kind === 'T').length}. (59.6 takes A to zero where the eX-Zed identity holds; B stays a rule.)`, '')
  out.push(row(['Stylesheet', ...exKinds]), row(['---', '---:', '---:', '---:']))
  for (const file of [...new Set(exzedType.map((d) => d.file))].sort()) out.push(row([`\`${file}\``, ...exKinds.map((k) => exzedType.filter((d) => d.file === file && d.kind === k).length)]))
  out.push('')

  return out.join('\n')
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv[2] === '--type-literals') {
    process.stdout.write(`${JSON.stringify(quantumTypeLiterals())}\n`)
    process.exit(0)
  }
  if (process.argv[2] === '--type-a') {
    process.stdout.write(`${JSON.stringify(typeADeclarations())}\n`)
    process.exit(0)
  }
  if (process.argv[2] === '--type-roles') {
    const text = typeRolesReport()
    if (process.argv[3]) writeFileSync(process.argv[3], `${text}\n`)
    else process.stdout.write(`${text}\n`)
    process.exit(0)
  }

  if (process.argv[2] === '--colour-roles') {
    // A script of its own (it reads this one): run it, so the two modules do not wait on each other.
    const result = spawnSync(process.execPath, [join(import.meta.dirname, 'colour-roles-report.mjs'), ...process.argv.slice(3)], { stdio: 'inherit' })
    process.exit(result.status ?? 1)
  }

  const text = report()
  if (process.argv[2]) writeFileSync(process.argv[2], `${text}\n`)
  else process.stdout.write(`${text}\n`)
}

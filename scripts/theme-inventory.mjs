// The theme inventory (task 54.0, Phase 54): what eX-Zed sets as rules of its own, and what Quantum writes as literals a token already holds.
// It reads every stylesheet under web/src and writes a Markdown report; nothing in the app reads it.
//
//   node scripts/theme-inventory.mjs [out.md]       (from the repo root; prints to stdout without a path)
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
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const SRC = join(ROOT, 'web', 'src')

/** Comments become spaces, newlines kept, so offsets still give line numbers. */
const uncomment = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))

/** Splits on the commas outside parentheses and brackets. */
function topLevel(text) {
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
const namesTheme = (selector) => selector.replace(/:not\([^)]*\)/g, '').includes('.theme-exzed')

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
      }
      quantum.set(key, props)
    }
  }
  const sorted = []
  for (const rule of exzedRules) {
    for (const selector of topLevel(rule.selector)) {
      if (!namesTheme(selector)) continue
      const base = baseSelector(selector)
      const props = quantum.get(base)
      for (const { property, value, line } of rule.declarations) {
        let kind = 'B'
        if (property.startsWith('--')) kind = 'T'
        else if (props?.has(property)) kind = props.get(property).replace(/\s+/g, ' ') === value.replace(/\s+/g, ' ') ? 'A=' : 'A'
        else if (props?.has(`family:${family(property)}`)) kind = 'A'
        sorted.push({ file: rule.file, line, ruleLine: rule.line, selector, base, property, value, kind })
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

/** Every stylesheet under web/src, as a path from there. */
function stylesheets(dir = SRC) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return stylesheets(path)
    return entry.name.endsWith('.css') ? [relative(SRC, path)] : []
  })
}

/** The custom properties a stylesheet defines on `html` (the first definition of each). */
function tokensOf(path) {
  const tokens = {}
  for (const rule of parseRules(readFileSync(join(SRC, path), 'utf8'))) {
    if (!/^(html|:root)$/.test(rule.selector)) continue
    for (const { property, value } of rule.declarations) if (property.startsWith('--') && !(property in tokens)) tokens[property] = value
  }
  return tokens
}

const TOKEN_FILES = new Set(['styles/quantum/tokens.css', 'styles/theme/contract.css'])
const isExzedFile = (path) => /^styles\/theme\/exzed[\w-]*\.css$/.test(path)
const kinds = ['T', 'A', 'A=', 'B']
const row = (cells) => `| ${cells.join(' | ')} |`

export function report() {
  const files = stylesheets().sort()
  const all = files.flatMap((path) => parseRules(readFileSync(join(SRC, path), 'utf8'), path))
  const exzedRules = all.filter((rule) => topLevel(rule.selector).some(namesTheme))
  const quantumRules = all.filter((rule) => !TOKEN_FILES.has(rule.file) && topLevel(rule.selector).some((s) => !namesTheme(s)))
  const sorted = classify(exzedRules, quantumRules)
  const tokens = { ...tokensOf('styles/quantum/tokens.css'), ...tokensOf('styles/theme/contract.css') }
  const literals = quantumLiterals(
    quantumRules.filter((rule) => !isExzedFile(rule.file)).map((rule) => ({ ...rule, selector: topLevel(rule.selector).filter((s) => !namesTheme(s)).join(', ') })),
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

if (import.meta.url === `file://${process.argv[1]}`) {
  const text = report()
  if (process.argv[2]) writeFileSync(process.argv[2], `${text}\n`)
  else process.stdout.write(`${text}\n`)
}

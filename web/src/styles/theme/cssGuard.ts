import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

/**
 * What the theme guards (elevation, alpha) share: reading a stylesheet under `web/src` without its comments, and reading one declaration out of
 * one rule, so a test can say "this rule draws its shadow, its opacity, its filter from that token" without a CSS parser.
 */
const SRC = join(import.meta.dirname, '..', '..')

/** A stylesheet under `web/src`, comments removed. */
export const read = (path: string): string => readFileSync(join(SRC, path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** One value in a form that does not depend on how it was typed: no extra spaces, no leading zero before a point, no trailing zero after one. */
export const plain = (value: string): string =>
  value
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ',')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\b0\./g, '.')
    .replace(/(\.\d*[1-9])0+\b/g, '$1')
    .trim()

/** `text` as a pattern that matches only itself: every character a regular expression gives a meaning, the backslash too, is escaped. */
export const escapeRegExp = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')

/** The `property` declared by the rule whose selector is exactly `selector`, as written. */
export function declared(css: string, selector: string, property: string): string | undefined {
  const escaped = escapeRegExp(selector)
  const rule = new RegExp(`(?:^|})\\s*${escaped}\\s*{([^}]*)}`).exec(css)
  return new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*([^;]+);`).exec(rule?.[1] ?? '')?.[1]?.trim()
}

/** Every place among the given stylesheets that defines the custom property `token`, as written. */
export const definitions = (token: string, paths: readonly string[]): string[] =>
  paths
    .map((path) => new RegExp(`(?:^|[;{\\s])${token}\\s*:\\s*([^;]+);`).exec(read(path))?.[1])
    .filter((value): value is string => value !== undefined)

/** Splits on the commas outside any parentheses: `var(--a,var(--b))` is one piece. */
export function topLevel(value: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let at = 0; at < value.length; at++) {
    if (value[at] === '(') depth++
    else if (value[at] === ')') depth--
    else if (value[at] === ',' && depth === 0) {
      parts.push(value.slice(start, at))
      start = at + 1
    }
  }
  return [...parts, value.slice(start)]
}

/** A rule for one theme: the selector names a theme's class (`.theme-exzed`, inside `:not()` too) or the skins of a theme that is not Quantum. */
const THEME_SCOPE = /\.theme-[a-z]|\[data-theme\s*[\^$*|~]?=\s*["']?(?:exzed|moebius)/

/** The theme-scoped selectors of a stylesheet, one by one as a list writes them, comments skipped and whitespace collapsed. */
export function themeScopedSelectors(css: string): string[] {
  const headers = css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{/g)
  return [...headers].flatMap(([, header]) =>
    topLevel(header!)
      .map((selector) => selector.replace(/\s+/g, ' ').trim())
      .filter((selector) => THEME_SCOPE.test(selector)),
  )
}

export interface Declaration {
  /** The selector (or at-rule header) of the rule the declaration is in, whitespace collapsed. */
  selector: string
  property: string
  value: string
  /** Inside a `@keyframes`, whatever its step is called. */
  keyframes: boolean
}

/**
 * Every declaration in a stylesheet, with its rule's selector, in order. Comments are skipped, and so are the `;`, `{` and `}` inside parentheses
 * and quotes (a `url('x;y')`). Not a CSS parser: enough to say which rule a property is in and whether a keyframes holds it.
 */
export function declarations(css: string): Declaration[] {
  const found: Declaration[] = []
  const stack: string[] = []
  let buffer = ''
  let depth = 0
  let quote = ''

  const emit = () => {
    const colon = buffer.indexOf(':')
    if (colon > 0 && stack.length > 0) {
      const name = buffer.slice(0, colon).trim()
      found.push({
        selector: stack[stack.length - 1]!,
        property: name.startsWith('--') ? name : name.toLowerCase(),
        value: buffer.slice(colon + 1).trim(),
        keyframes: stack.some((header) => /^@(?:-\w+-)?keyframes\b/.test(header)),
      })
    }
    buffer = ''
  }

  for (const char of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (quote) {
      if (char === quote) quote = ''
      buffer += char
    } else if (char === '"' || char === "'") {
      quote = char
      buffer += char
    } else if (char === '(') {
      depth++
      buffer += char
    } else if (char === ')') {
      depth--
      buffer += char
    } else if (depth > 0) {
      buffer += char
    } else if (char === '{') {
      stack.push(buffer.trim().replace(/\s+/g, ' '))
      buffer = ''
    } else if (char === '}') {
      emit()
      stack.pop()
    } else if (char === ';') {
      emit()
    } else {
      buffer += char
    }
  }
  return found
}

/** Every value each custom property is given in a stylesheet, in every block that sets it. */
export function customProperties(css: string): Map<string, string[]> {
  const found = new Map<string, string[]>()
  for (const d of declarations(css)) {
    if (!d.property.startsWith('--')) continue
    found.set(d.property, [...(found.get(d.property) ?? []), d.value])
  }
  return found
}

/** Every stylesheet under `web/src`, as a path relative to it with forward slashes, in a fixed order. */
export function stylesheets(): string[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(path)
      return entry.name.endsWith('.css') ? [relative(SRC, path).split(sep).join('/')] : []
    })
  return walk(SRC).sort()
}

/** The WCAG relative luminance of a `#rgb` or `#rrggbb` colour: 0 for black, 1 for white. */
function luminance(hex: string): number {
  const digits = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex)?.[1]
  if (!digits) throw new Error(`not a #rgb or #rrggbb colour: ${hex}`)
  const full = digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits
  const [r, g, b] = [0, 2, 4].map((at) => {
    const channel = parseInt(full.slice(at, at + 2), 16) / 255
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

/** The WCAG contrast ratio of two colours, from 1 (the same) to 21 (black on white); the order does not matter. */
export function contrastRatio(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (lighter + 0.05) / (darker + 0.05)
}

/**
 * What eX-Zed draws for a property of an element (60.3): the value of its own rule for `html.theme-exzed <selector>` when it has one, else the role the Quantum rule for `selector` reads
 * (`color: var(--c-text-ink)`) at eX-Zed's value of that token (`exzed.css`). The colour guards say "draws the source row in ink2" through this, so they hold whether eX-Zed restates
 * the colour in a rule of its own or takes it from the role.
 */
export function drawnUnderExzed(selector: string, property: string): string | undefined {
  const paths = stylesheets().filter((path) => !['styles/quantum/tokens.css'].includes(path))
  const list = (value: string) => value.split(/,(?![^(]*\))/).map((x) => x.trim())
  const own = paths
    .filter((path) => /^styles\/theme\/exzed[\w-]*\.css$/.test(path))
    .flatMap((path) => declarations(read(path)))
    .filter((d) => d.property === property && list(d.selector).includes(`html.theme-exzed ${selector}`))
    .at(-1)
  // `hl` and `dim` are the accent block and its dim step (exzed-components.css): the guards say `acc`, `acc-ink`, `acc-dim`.
  const named = (value: string) => value.replace(/var\(--zx-hl-bg\)/g, 'var(--zx-acc)').replace(/var\(--zx-hl-ink\)/g, 'var(--zx-acc-ink)').replace(/var\(--zx-dim-bg\)/g, 'var(--zx-acc-dim)').replace(/var\(--zx-dim-ink\)/g, 'var(--zx-acc-ink)')
  if (own) return named(own.value.replace(/\s+/g, ' ').trim())
  const read2 = paths
    .filter((path) => !/^styles\/theme\//.test(path))
    .flatMap((path) => declarations(read(path)))
    .filter((d) => d.property === property && list(d.selector).some((x) => x.replace(/:where\(:not\(:disabled\)\)/g, '') === selector.replace(/:where\(:not\(:disabled\)\)/g, '')) && !/^(CanvasText|Canvas|ButtonText|Highlight)/.test(d.value))
    .at(-1)
  const token = /^var\((--c-[a-z0-9-]+)\)$/.exec(read2?.value.trim() ?? '')?.[1]
  if (token === undefined) return read2?.value
  const themed = declarations(read('styles/theme/exzed.css')).filter((d) => d.selector.replace(/\s+/g, ' ').trim() === 'html.theme-exzed' && d.property === token)
  return themed.at(-1)?.value.trim()
}

// The theme inventory's sorting (task 54.0), on small stylesheets: `node --test scripts/theme-inventory.test.mjs` from the repo root.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { baseSelector, classify, fromMismatches, isTypeA, literalTypeDeclarations, mapTypeRules, parseRules, quantumLiterals, typeKey } from './theme-inventory.mjs'

test('reads rules inside at-rules, keeps braces in strings and urls out of the structure, and drops comments and keyframes', () => {
  const rules = parseRules(`
    /* a { b: c } */
    .a { color: red; content: '{'; background: url("data:x,{}"); }
    @media (min-width: 10px) { .b { width: 1px } }
    @keyframes spin { from { opacity: 0 } to { opacity: 1 } }
  `)

  assert.deepEqual(
    rules.map((rule) => [rule.selector, rule.context, rule.declarations.map((d) => d.property)]),
    [
      ['.a', '', ['color', 'content', 'background']],
      ['.b', '@media (min-width: 10px)', ['width']],
    ],
  )
})

test('takes the theme off a selector: the class, a skin, a doubled class for weight', () => {
  assert.equal(baseSelector('html.theme-exzed .q-group .name b'), '.q-group .name b')
  assert.equal(baseSelector("html.theme-exzed[data-theme='exzed-1l'] .q-sheet"), '.q-sheet')
  assert.equal(baseSelector('html.theme-exzed button.q-tag-add.q-tag-add:hover'), 'button.q-tag-add:hover')
  assert.equal(baseSelector('html.theme-exzed'), '')
})

test('sorts an eX-Zed declaration: A when Quantum sets that property (or its shorthand) on the same selector, B when not, T for a custom property', () => {
  const quantum = parseRules('.q-row { height: 46px; border: 1px solid red; } .q-other { color: blue }')
  const exzed = parseRules(`
    html.theme-exzed .q-row { height: 32px; border-width: 2px; outline: 2px solid; }
    html.theme-exzed .q-new { color: red }
    html.theme-exzed { --zx-ink: #fff }
  `)
  const sorted = classify(exzed, quantum).map((d) => [d.base, d.property, d.kind])

  assert.deepEqual(sorted, [
    ['.q-row', 'height', 'A'],
    ['.q-row', 'border-width', 'A'],
    ['.q-row', 'outline', 'B'],
    ['.q-new', 'color', 'B'],
    ['', '--zx-ink', 'T'],
  ])
})

test('marks an eX-Zed value equal to Quantum\'s as the same, not a difference', () => {
  const sorted = classify(parseRules('html.theme-exzed .a { width: 10px }'), parseRules('.a { width: 10px }'))

  assert.equal(sorted[0].kind, 'A=')
})

test('a selector that only excludes the theme is Quantum\'s', () => {
  const sorted = classify(parseRules('html:not(.theme-exzed) .a { color: red }'), [])

  assert.deepEqual(sorted, [])
})

test('finds Quantum literals that equal a token, by group, and those with no token', () => {
  const tokens = { '--z-pop': '120', '--e-pop': '0 12px 30px rgba(0,0,0,.18)', '--d-scrim': '140ms', '--ease': 'cubic-bezier(.22,.7,.2,1)', '--o-disabled': '0.45', '--row-h': '46px' }
  const found = quantumLiterals(
    parseRules(`
      .a { z-index: 120; box-shadow: 0 12px 30px rgba(0, 0, 0, 0.18); opacity: .45; }
      .b { z-index: 3; transition: opacity 140ms cubic-bezier(.22, .7, .2, 1), color 90ms; height: 46px; }
      .c { z-index: var(--z-pop); opacity: var(--o-disabled); }
    `),
    tokens,
  )

  assert.deepEqual(
    found.map((f) => [f.group, f.literal, f.token ?? null]),
    [
      ['z-index', '120', '--z-pop'],
      ['shadow', '0 12px 30px rgba(0,0,0,.18)', '--e-pop'],
      ['opacity', '.45', '--o-disabled'],
      ['z-index', '3', null],
      ['duration', '140ms', '--d-scrim'],
      ['duration', '90ms', null],
      ['easing', 'cubic-bezier(.22,.7,.2,1)', '--ease'],
      ['size', '46px', '--row-h'],
    ],
  )
})

test('gives each sorted declaration its rule\'s line, so declarations can be counted by selector', () => {
  const sorted = classify(parseRules('html.theme-exzed .a {\n  color: red;\n  width: 1px;\n}'), parseRules('.a { color: blue }'))

  assert.deepEqual(sorted.map((d) => [d.property, d.line, d.ruleLine]), [
    ['color', 2, 1],
    ['width', 3, 1],
  ])
})

// 59.0: a line height written inside the `font:` shorthand is a line height. It was class B, because `line-height` is not in the shorthand's family by name.
test('a line height inside Quantum\'s font shorthand meets eX-Zed\'s line-height: A, and A= when the value is the same', () => {
  const quantum = parseRules('.q-btn { font: 600 13px/1 var(--font); } .q-wide { font: 400 14px/1.45 var(--font); line-height: 1.5; } .q-none { font: 400 14px var(--font); }')
  const exzed = parseRules(`
    html.theme-exzed .q-btn { line-height: 24px }
    html.theme-exzed .q-btn.q-btn { line-height: 1 }
    html.theme-exzed .q-wide { line-height: 1.5 }
    html.theme-exzed .q-none { line-height: 24px }
  `)
  const sorted = classify(exzed, quantum).map((d) => [d.base, d.property, d.value, d.kind])

  assert.deepEqual(sorted, [
    ['.q-btn', 'line-height', '24px', 'A'],
    ['.q-btn', 'line-height', '1', 'A='],
    // An explicit line-height after the shorthand is what Quantum has.
    ['.q-wide', 'line-height', '1.5', 'A='],
    // A shorthand with no slash sets no line height: that is a rule of eX-Zed's own.
    ['.q-none', 'line-height', '24px', 'B'],
  ])
})

test('an eX-Zed font shorthand with a line height meets Quantum\'s line-height on the same selector', () => {
  const sorted = classify(parseRules('html.theme-exzed .a { font: 400 16px/24px var(--font) }'), parseRules('.a { line-height: 1.4 }'))

  assert.equal(sorted[0].kind, 'A')
})

// 59.6: "type A" is what a role token could carry. An eX-Zed type declaration is type A when Quantum's rule for the same element reads a role for that property; where Quantum's
// own value is a literal (a one-box line that is layout, an off-role size, a weight-600 exception, a glyph size) the element is off the roles and there is nothing for a token to carry.
const typeA = (exzedCss, quantumCss) => classify(parseRules(exzedCss), parseRules(quantumCss)).filter(isTypeA).map((d) => [d.base, d.property, d.value])

test('type A: tracking on an element whose Quantum rule reads a role\'s tracking, and the size or weight a role\'s font shorthand gives', () => {
  const quantum = '.q-chip { font: var(--type-caps) var(--font-mono); letter-spacing: var(--type-caps-tracking); text-transform: uppercase } .q-name { font: var(--type-name) var(--font-sans) }'
  const exzed = `
    html.theme-exzed .q-chip { letter-spacing: 0; text-transform: uppercase; color: red }
    html.theme-exzed .q-name { font-size: 16px; font-weight: 400 }
  `

  assert.deepEqual(typeA(exzed, quantum), [
    ['.q-chip', 'letter-spacing', '0'],
    ['.q-chip', 'text-transform', 'uppercase'],
    ['.q-name', 'font-size', '16px'],
    ['.q-name', 'font-weight', '400'],
  ])
})

test('not type A: a line Quantum writes as a literal beside a role (layout, design\'s rule), a literal size, a weight-600 exception and an off-role element', () => {
  const quantum = `
    .q-field { font: var(--type-name) var(--font-sans); line-height: 1.2 }
    .q-key { font: 500 14px/1.2 var(--font-mono) }
    .q-banner b { font-weight: 600 }
    .q-wordmark { font: 700 19px/1 var(--font-sans); letter-spacing: 0.14em }
  `
  const exzed = `
    html.theme-exzed .q-field { line-height: 24px }
    html.theme-exzed .q-key { font-size: 16px; font-weight: 400 }
    html.theme-exzed .q-banner b { font-weight: 400 }
    html.theme-exzed .q-wordmark { font-size: 24px; letter-spacing: 0 }
  `

  assert.deepEqual(typeA(exzed, quantum), [])
})

test('not type A: a font-size of 0 hides a glyph, whatever the role says; and a line the role gives (no literal line after its shorthand) is type A', () => {
  const quantum = '.q-box { font: var(--type-meta) var(--font-mono) } .q-wrap { font: var(--type-body) var(--font-sans) } .q-roled { font: var(--type-body) var(--font-sans); line-height: var(--type-body-line) }'
  const exzed = 'html.theme-exzed .q-box { font-size: 0 } html.theme-exzed .q-wrap { line-height: 24px } html.theme-exzed .q-roled { line-height: 24px }'

  assert.deepEqual(typeA(exzed, quantum), [
    ['.q-wrap', 'line-height', '24px'],
    ['.q-roled', 'line-height', '24px'],
  ])
})

test('not type A: a line that is not the role\'s own line in this theme is layout (a wrapped line on a one-box role); the role\'s own line is type A', () => {
  const quantum = '.q-count { font: var(--type-figure) var(--font-mono) } .q-prose { font: var(--type-body) var(--font-sans) }'
  const exzed = `
    html.theme-exzed { --type-figure-line: 16px; --type-body-line: 24px }
    html.theme-exzed .q-count { line-height: 24px }
    html.theme-exzed .q-prose { line-height: 24px }
  `

  assert.deepEqual(typeA(exzed, quantum), [['.q-prose', 'line-height', '24px']])
})

test('not type A: a declaration that is not type, and one on an element Quantum does not set (B)', () => {
  const quantum = '.q-a { font: var(--type-body) var(--font-sans); color: blue }'
  const exzed = 'html.theme-exzed .q-a { color: red } html.theme-exzed .q-other { font-size: 16px }'

  assert.deepEqual(typeA(exzed, quantum), [])
})

// 59.7: a Quantum rule sets size, weight or tracking only by reading a role, except the off-role list. The literals are what the guard lists.
test('literal type: a size, a weight, a tracking or a font shorthand that does not read a role; a role read, a line, a family and a theme rule are not', () => {
  const rules = parseRules(`
    .a { font: var(--type-body) var(--font-sans); letter-spacing: var(--type-caps-tracking); line-height: 1.2; font-family: x }
    .b { font-size: 15px; font-weight: 600; letter-spacing: 0.04em }
    .c { font: 500 13px/1.2 var(--font-mono) }
    .d, .e { font: inherit }
    html.theme-exzed .f { font-size: 16px }
    @media (max-width: 10px) { .g { font-size: 12px } }
  `)

  assert.deepEqual(
    literalTypeDeclarations(rules).map((d) => [d.selector, d.property, d.value]),
    [
      ['.b', 'font-size', '15px'],
      ['.b', 'font-weight', '600'],
      ['.b', 'letter-spacing', '0.04em'],
      ['.c', 'font', '500 13px/1.2 var(--font-mono)'],
      ['.d, .e', 'font', 'inherit'],
      ['.g', 'font-size', '12px'],
    ],
  )
})

// 59.0: every Quantum rule that sets type, mapped onto one of H-038's ten roles (or the off-role list), by the rule-by-rule table.
const TABLE = {
  mapped: [
    { role: 't-title', selectors: ['.q-title'], change: 'line 1.02→1.1', note: null },
    { role: 't-button', selectors: ['.q-btn', '.q-fold'], change: null, note: null },
    { role: 't-heading', selectors: ['.q-group .name b'], change: 'tracking 0.01em→none', note: null },
    { role: 't-caps', selectors: ['.q-vb-sort'], change: null, note: null },
    { role: 't-body', selectors: ['.q-never-used'], change: null, note: null },
  ],
  offRole: ['.q-handle'],
  modifiers: [{ selectors: ['.q-btn.primary'], role: 't-button', change: 'drop the size', note: null }],
  keptInRole: ['.q-vb-name::after'],
  glyphs: ['.q-tick'],
  baseRules: [{ selector: 'body', note: 'the root' }, { selector: 'button', note: 'a reset' }],
}
const mapRules = (css) => mapTypeRules(parseRules(css, 'x.css'), TABLE)

test('type is the properties of size, weight, line height, tracking, case and the font shorthand: colour and the family alone are not', () => {
  const { rows } = mapRules('.q-title { color: red; font-family: var(--font); } .q-btn { font-size: 13px } .q-vb-sort { text-transform: uppercase }')

  assert.deepEqual(rows.map((r) => r.key), ['.q-btn', '.q-vb-sort'])
})

test('a rule maps onto the entry its selector ends with, by the last compounds, each selector of a list on its own', () => {
  const { rows } = mapRules('.q-home-head .q-title { line-height: 1.02 } .q-btn, .q-fold { font: 600 13px/1 var(--font) } .q-list .q-group .name b { letter-spacing: .01em }')

  assert.deepEqual(rows.map((r) => [r.key, r.kind, r.role]), [
    ['.q-home-head .q-title', 'mapped', 't-title'],
    ['.q-btn', 'mapped', 't-button'],
    ['.q-fold', 'mapped', 't-button'],
    ['.q-list .q-group .name b', 'mapped', 't-heading'],
  ])
})

test('a state does not make another rule: :hover and :where(:not(:disabled)) come off, a class and ::after stay', () => {
  assert.equal(typeKey('.q-btn:where(:not(:disabled)):hover'), '.q-btn')
  assert.equal(typeKey('.q-vb-sort:focus-visible'), '.q-vb-sort')
  assert.equal(typeKey('.q-a   >   .q-b::after'), '.q-a > .q-b::after')
  assert.equal(typeKey('.q-vb-cat.on'), '.q-vb-cat.on')
})

test('the most specific entry wins: a modifier over its base, and an entry is not matched by a longer class that merely starts with it', () => {
  const { rows } = mapRules('.q-btn.primary { font-size: 14px } .q-btn-other { font-size: 9px } .q-vb-name::after { font-weight: 600 } .q-tick { font-size: 10px } .q-handle { font-size: 11px }')

  assert.deepEqual(rows.map((r) => [r.key, r.kind, r.role ?? null]), [
    ['.q-btn.primary', 'modifier', 't-button'],
    ['.q-btn-other', 'unmapped', null],
    ['.q-vb-name::after', 'kept', null],
    ['.q-tick', 'glyph', null],
    ['.q-handle', 'off', null],
  ])
})

test('a rule that matches nothing is unmapped, a theme selector is not Quantum\'s, and an entry nothing sets is reported unused', () => {
  const result = mapRules('.q-new-thing { font-size: 20px } html.theme-exzed .q-title { font-size: 16px }')

  assert.deepEqual(result.rows.map((r) => [r.key, r.kind]), [['.q-new-thing', 'unmapped']])
  assert.ok(result.unused.includes('.q-title'))
  assert.ok(result.unused.includes('.q-never-used'))
  assert.ok(!result.unused.includes('.q-new-thing'))
})

test('a row carries what the rule sets today and design\'s change for the entry', () => {
  const { rows } = mapRules('.q-title { font-size: 24px; line-height: 1.02; color: red }')

  assert.deepEqual(rows[0].set, [['font-size', '24px'], ['line-height', '1.02']])
  assert.equal(rows[0].change, 'line 1.02→1.1')
  assert.equal(rows[0].file, 'x.css')
})

test('the same element with another class on it is a variant, for a person to read; the entry it varies is named', () => {
  const { rows } = mapRules('.q-list .q-btn.wide { font-size: 15px } .q-group .name b.on { font-weight: 700 }')

  assert.deepEqual(rows.map((r) => [r.key, r.kind, r.role, r.entry]), [
    ['.q-list .q-btn.wide', 'variant', 't-button', '.q-btn'],
    ['.q-group .name b.on', 'variant', 't-heading', '.q-group .name b'],
  ])
})

test('the root and the form resets are base rules: named, not a role, and only on exactly that selector (a rule below another selector is not one)', () => {
  const { rows } = mapRules('body { font-size: 15px } button { font: inherit } .q-wrap button { font: inherit }')

  assert.deepEqual(rows.map((r) => [r.key, r.kind]), [['body', 'base'], ['button', 'base'], ['.q-wrap button', 'unmapped']])
})

test('design\'s "from" values are checked against what the code sets today: a longhand, the font shorthand, and "none" for no tracking', () => {
  const rows = mapRules(`
    .q-title { font: 700 22px/1.2 var(--font-sans) }
    .q-btn { font-size: 14px; letter-spacing: 0.02em }
    .q-fold { font-weight: 600 }
  `).rows.map((row) => ({ ...row }))
  const withChange = (key, change) => ({ ...rows.find((r) => r.key === key), change })

  assert.deepEqual(fromMismatches([withChange('.q-title', 'size 22px→24px, line 1.2→1.1, tracking none→-0.022em')]), [])
  assert.deepEqual(fromMismatches([withChange('.q-btn', 'size 12px→13px, tracking 0.02em→none')]).map((m) => [m.key, m.property, m.from, m.found]), [['.q-btn', 'size', '12px', '14px']])
  assert.deepEqual(fromMismatches([withChange('.q-fold', 'weight 500→600')]).map((m) => [m.property, m.from, m.found]), [['weight', '500', '600']])
})

test('a change that is not a plain "from→to" (a note, a word) is not checked', () => {
  const { rows } = mapRules('.q-title { font-size: 20px }')

  assert.deepEqual(fromMismatches([{ ...rows[0], change: 'drop the size' }]), [])
})


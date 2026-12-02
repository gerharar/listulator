// The theme inventory's sorting (task 54.0), on small stylesheets: `node --test scripts/theme-inventory.test.mjs` from the repo root.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { baseSelector, classify, parseRules, quantumLiterals } from './theme-inventory.mjs'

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

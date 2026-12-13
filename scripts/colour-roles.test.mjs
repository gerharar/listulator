// The colour-roles map (task 60.0, Phase 60), on small stylesheets: `node --test scripts/colour-roles.test.mjs` from the repo root.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseRules } from './theme-inventory.mjs'
import { collectColour } from './colour-roles-report.mjs'
import { colourDeclarations, colourStates, exzedColourRows, mapColourRules, todayTokens } from './colour-roles.mjs'

const roles = {
  'c-text': { group: 'Text', quantum: { ink: 'ink' }, exzed: { ink: 'ink' } },
  'c-text-2': { group: 'Text', quantum: { ink: 'ink2' }, exzed: { ink: 'ink2' } },
  'c-surface': { group: 'Grounds', quantum: { ground: 'card' }, exzed: { ground: 'paper' } },
  'c-line': { group: 'Lines', quantum: { line: 'line' }, exzed: { line: 'frame' } },
  'c-rule': { group: 'Lines', quantum: { line: 'rule' }, exzed: { line: 'frame' } },
  'c-hover': { group: 'States', quantum: { ground: 'hover', ink: '(unchanged)', line: 'rule' }, exzed: { ground: 'acc', ink: 'acc-ink', line: 'acc' } },
  'c-disabled': { group: 'Controls', quantum: { look: 'opacity .45' }, exzed: { look: 'ink2, a dotted outline' } },
  'c-accent': { group: 'Actions', quantum: { ink: 'accent' }, exzed: { ink: 'acc' } },
  'c-veil': { group: 'Grounds', quantum: { ground: 'bg at .94' }, exzed: { ground: '(none)' } },
}
const map = {
  stateDefaults: {
    hover: { ground: 'c-hover', ink: 'c-hover', line: 'c-hover' },
    focus: { line: 'c-accent' },
    disabled: { look: 'c-disabled' },
  },
  entries: [
    { selectors: ['.q-row'], ground: 'c-surface', ink: 'c-text', line: 'c-line' },
    { selectors: ['.q-note'], ink: 'c-text-2' },
    { selectors: ['.q-box'], ground: 'c-surface', line: 'c-rule', fill: 'c-rule', states: { hover: { line: 'c-line' } } },
    { selectors: ['.q-veil'], ground: 'c-veil', accept: { ground: 'veil is bg at .94' } },
  ],
  notRoles: [{ selectors: ['.q-art'], reason: 'art' }],
}
const tokens = ['bg', 'card', 'ink', 'ink2', 'ink3', 'line', 'rule', 'accent', 'accentInk', 'hover', 'veil']
const rowsOf = (css) => colourDeclarations(parseRules(css, 'x.css'), { tokens })
const mapped = (css, side = 'quantum') => mapColourRules(rowsOf(css), map, roles, side, { tokens })

test('a colour declaration is a colour property whose value names a colour token, a literal colour, transparent, currentColor or inherit', () => {
  const rows = rowsOf(`
    .a { color: var(--ink); background: transparent; border: 1px solid var(--line); border-bottom: 2px solid #fff; outline: 2px solid var(--accent) }
    .b { fill: var(--rule); box-shadow: 0 0 0 1px rgba(0,0,0,.3); color: inherit; background-image: linear-gradient(var(--line), var(--line)) }
  `)

  assert.deepEqual(rows.map((r) => [r.selector, r.property, r.slot]), [
    ['.a', 'color', 'ink'],
    ['.a', 'background', 'ground'],
    ['.a', 'border', 'line'],
    ['.a', 'border-bottom', 'line'],
    ['.a', 'outline', 'line'],
    ['.b', 'fill', 'fill'],
    ['.b', 'box-shadow', 'line'],
    ['.b', 'color', 'ink'],
    ['.b', 'background-image', 'ground'],
  ])
})

test('what sets no colour is not one: border 0 or none, a custom property, a size, a literal opacity', () => {
  const rows = rowsOf('.a { border: 0; border-bottom: none; background: none; --c: var(--ink); padding: 4px; opacity: 0.5; width: 3px; color: unset }')

  assert.deepEqual(rows, [])
})

test('a look is an opacity or a filter that names a token (a disabled fade, a hover brightness), and nothing else', () => {
  const rows = rowsOf('.a { opacity: var(--o-disabled); filter: var(--hover-filter); } .b { filter: brightness(1.1) } .c { filter: blur(2px); opacity: 0.3 }')

  assert.deepEqual(rows.map((r) => [r.selector, r.property, r.slot]), [
    ['.a', 'opacity', 'look'],
    ['.a', 'filter', 'look'],
    ['.b', 'filter', 'look'],
  ])
})

test('each selector of a list is its own row, with the file, the line and the context', () => {
  const rows = rowsOf('@media (min-width: 9px) { .a, .b:hover { color: var(--ink2) } }')

  assert.deepEqual(rows.map((r) => [r.selector, r.context, r.file, r.line]), [
    ['.a', '@media (min-width: 9px)', 'x.css', 1],
    ['.b:hover', '@media (min-width: 9px)', 'x.css', 1],
  ])
})

test('a state is not another element: :hover, :focus-visible, :disabled, an aria state and :where() come off the element and are named', () => {
  assert.deepEqual(colourStates('.q-btn:where(:not(:disabled)):hover'), { element: '.q-btn', states: ['hover'] })
  assert.deepEqual(colourStates('.q-btn:disabled'), { element: '.q-btn', states: ['disabled'] })
  assert.deepEqual(colourStates('.q-x:focus-visible'), { element: '.q-x', states: ['focus'] })
  assert.deepEqual(colourStates("button.q-chip[aria-pressed='true']:hover"), { element: 'button.q-chip', states: ['pressed', 'hover'] })
  assert.deepEqual(colourStates("[data-theme='dark-blue'] .q-plate > .h"), { element: "[data-theme='dark-blue'] .q-plate > .h", states: [] })
  assert.deepEqual(colourStates('.q-input::placeholder'), { element: '.q-input::placeholder', states: [] })
  assert.deepEqual(colourStates('.q-item[data-pointer]'), { element: '.q-item', states: ['hover'] })
})

test('eX-Zed\'s guards and states: :not() and :has() come off, a lit class, a flash, aria-disabled, :checked and a :has() of a state are states', () => {
  assert.deepEqual(colourStates(".q-btn:not(.primary):not(.danger):where(:not(:disabled)):hover"), { element: '.q-btn', states: ['hover'] })
  assert.deepEqual(colourStates('.q-btn:not(.primary).is-lit'), { element: '.q-btn', states: ['open'] })
  assert.deepEqual(colourStates("html:not(.theme-exzed) .q-item[data-flash='dim'] .title"), { element: '.q-item .title', states: ['pulse'] })
  assert.deepEqual(colourStates("html.theme-exzed .q-chip[aria-disabled='true']"), { element: 'html.theme-exzed .q-chip', states: ['disabled'] })
  assert.deepEqual(colourStates('.q-settings-check:has(input:disabled)'), { element: '.q-settings-check', states: ['disabled'] })
  assert.deepEqual(colourStates('.q-rail-out:has(> .q-rail-grip:hover)'), { element: '.q-rail-out', states: ['hover'] })
  assert.deepEqual(colourStates('.q-list-cols:has(> .q-rail-out)::before'), { element: '.q-list-cols::before', states: [] })
  assert.deepEqual(colourStates('.q-settings-check input:checked::after'), { element: '.q-settings-check input::after', states: ['checked'] })
  assert.deepEqual(colourStates('.q-spinner rect:nth-child(7)'), { element: '.q-spinner rect', states: [] })
  assert.deepEqual(colourStates('.q-tabs button:last-child'), { element: '.q-tabs button', states: [] })
})

test('a declaration takes the role its element\'s entry gives its slot; a property named in the entry wins over the slot', () => {
  const { rows } = mapped('.q-row { background: var(--card); color: var(--ink); border-bottom: 1px solid var(--line) } .q-box { fill: var(--rule); background: var(--card) }')

  assert.deepEqual(rows.map((r) => [r.selector, r.property, r.role, r.slot, r.kind]), [
    ['.q-row', 'background', 'c-surface', 'ground', 'mapped'],
    ['.q-row', 'color', 'c-text', 'ink', 'mapped'],
    ['.q-row', 'border-bottom', 'c-line', 'line', 'mapped'],
    ['.q-box', 'fill', 'c-rule', 'line', 'mapped'],
    ['.q-box', 'background', 'c-surface', 'ground', 'mapped'],
  ])
})

test('a state takes the entry\'s own role for it, else the global default for that state, else the entry\'s rest role is not assumed', () => {
  const { rows } = mapped(`
    .q-row:hover { background: var(--hover) }
    .q-box:hover { border-color: var(--rule) }
    .q-note:hover { color: var(--ink) }
    .q-note[aria-expanded='true'] { color: var(--ink) }
    .q-row:focus-visible { outline: 2px solid var(--accent) }
    .q-row:disabled { opacity: var(--o-disabled) }
  `)

  assert.deepEqual(rows.map((r) => [r.selector, r.role, r.slot, r.kind]), [
    ['.q-row:hover', 'c-hover', 'ground', 'mapped'],
    ['.q-box:hover', 'c-line', 'line', 'mapped'],
    ['.q-note:hover', 'c-hover', 'ink', 'mapped'],
    ['.q-note[aria-expanded=\'true\']', null, null, 'unmapped'],
    ['.q-row:focus-visible', 'c-accent', 'line', 'noSlot'],
    ['.q-row:disabled', 'c-disabled', 'look', 'mapped'],
  ])
})

test('an element with no role for the declaration\'s slot is unmapped, and a role may name its slot (c-accent.ink) when the property\'s own kind is not the role\'s slot', () => {
  const lines = mapped('.q-box { border: 1px solid var(--rule); } .q-note { border: 1px solid var(--line); background: var(--card) }').rows

  assert.deepEqual(lines.map((r) => [r.selector, r.property, r.role, r.kind]), [
    ['.q-box', 'border', 'c-rule', 'mapped'],
    ['.q-note', 'border', null, 'unmapped'],
    ['.q-note', 'background', null, 'unmapped'],
  ])
  const named = mapColourRules(rowsOf('.q-ring { outline: 2px solid var(--accent) }'), { ...map, entries: [{ selectors: ['.q-ring'], line: 'c-accent.ink' }] }, roles, 'quantum', { tokens }).rows

  assert.deepEqual(named.map((r) => [r.role, r.slot, r.kind, r.agrees]), [['c-accent', 'ink', 'mapped', true]])
})

test('what the code draws today is set against design\'s slot value: the same token agrees, another differs, "(unchanged)" and a look are read by a person', () => {
  const { rows } = mapped(`
    .q-row { background: var(--card); color: var(--ink2); border-bottom: 1px solid var(--line) }
    .q-row:hover { background: var(--hover); border-color: var(--rule) }
    .q-row:disabled { opacity: var(--o-disabled) }
    .q-veil { background: var(--veil) }
  `)
  const read = (r) => [r.selector, r.property, r.today, r.design, r.agrees]

  assert.deepEqual(rows.map(read), [
    ['.q-row', 'background', 'card', 'card', true],
    ['.q-row', 'color', 'ink2', 'ink', false],
    ['.q-row', 'border-bottom', 'line', 'line', true],
    ['.q-row:hover', 'background', 'hover', 'hover', true],
    ['.q-row:hover', 'border-color', 'rule', 'rule', true],
    ['.q-row:disabled', 'opacity', 'o-disabled', 'opacity .45', null],
    ['.q-veil', 'background', 'veil', 'bg at .94', true],
  ])
})

test('an entry accepts a pair the code writes another way (veil is bg at .94) and says why; the row keeps its own token', () => {
  const { rows } = mapped('.q-veil { background: var(--veil) }')

  assert.equal(rows[0].agrees, true)
  assert.equal(rows[0].accepted, 'veil is bg at .94')
})

test('a Not role is named with its reason, and a rule nothing names is unmapped; an entry nothing used is reported', () => {
  const result = mapped('.q-art { background: var(--ink) } .q-new { color: var(--ink) }')

  assert.deepEqual(result.rows.map((r) => [r.selector, r.kind, r.reason ?? null]), [['.q-art', 'notRole', 'art'], ['.q-new', 'unmapped', null]])
  assert.ok(result.unused.includes('.q-row'))
  assert.ok(!result.unused.includes('.q-art'))
})

test('a keyword reset on an element that has an entry (transparent, inherit) is a reset, not a role\'s value and not unmapped', () => {
  const { rows } = mapped('.q-row { background: transparent; color: inherit } .q-note { background: transparent } .q-row:hover { background: var(--hover) }')

  assert.deepEqual(rows.map((r) => [r.selector, r.property, r.kind]), [
    ['.q-row', 'background', 'mapped'],
    ['.q-row', 'color', 'mapped'],
    ['.q-note', 'background', 'reset'],
    ['.q-row:hover', 'background', 'mapped'],
  ])
})

test('a keyword paint on an element no entry names is a reset too (currentColor, transparent), and a notRole or an entry still wins over it', () => {
  const { rows } = mapped('.q-glyph::before { background: currentColor } .q-glyph { color: inherit; border-top: 2px solid transparent } .q-glyph { color: var(--ink2) } .q-art { background: transparent }')

  assert.deepEqual(rows.map((r) => [r.selector, r.property, r.kind]), [
    ['.q-glyph::before', 'background', 'reset'],
    ['.q-glyph', 'color', 'reset'],
    ['.q-glyph', 'border-top', 'reset'],
    ['.q-glyph', 'color', 'unmapped'],
    ['.q-art', 'background', 'notRole'],
  ])
})

test('an entry may give eX-Zed its own role for a slot (`exzed`), which the Quantum side does not read', () => {
  const withExzed = { ...map, entries: [{ selectors: ['.q-row'], ground: 'c-surface', exzed: { ground: 'c-hover' } }] }
  const both = (side) => mapColourRules(rowsOf('.q-row { background: var(--card) }'), withExzed, roles, side, { tokens }).rows[0].role

  assert.equal(both('quantum'), 'c-surface')
  assert.equal(both('exzed'), 'c-hover')
})

test('an entry may say a declaration is a reset (`reset`): it undoes or restates, so it is not a role\'s value even when its value is a token', () => {
  const withReset = { ...map, entries: [{ selectors: ['.q-row'], ground: 'c-surface', states: { hover: { line: 'reset' } } }] }
  const { rows } = mapColourRules(rowsOf('.q-row:hover { border-color: var(--line) } .q-row { background: var(--card) }'), withReset, roles, 'quantum', { tokens })

  assert.deepEqual(rows.map((r) => [r.selector, r.kind, r.role]), [['.q-row:hover', 'reset', null], ['.q-row', 'mapped', 'c-surface']])
})

test('the tokens a value names: var() names that are colour tokens, in order, once; currentColor and transparent count; a gradient is a compound', () => {
  assert.deepEqual(todayTokens('1px solid var(--line)', tokens), ['line'])
  assert.deepEqual(todayTokens('linear-gradient(var(--hover), var(--hover)) var(--card)', tokens), ['hover', 'card'])
  assert.deepEqual(todayTokens('currentColor', tokens), ['currentColor'])
  assert.deepEqual(todayTokens('var(--o-disabled)', tokens), ['o-disabled'])
  assert.deepEqual(todayTokens('2px solid #fff', tokens), ['literal'])
})

test('eX-Zed: the theme comes off the selector, the role is the element\'s, and A / A= / B say whether Quantum sets that colour there; its value is set against design\'s eX-Zed slot', () => {
  const quantum = parseRules('.q-row { background: var(--card); color: var(--ink) } .q-note { color: var(--ink2) }', 'q.css')
  const exzed = parseRules(`
    html.theme-exzed .q-row { background: var(--zx-paper); color: var(--zx-ink2) }
    html.theme-exzed .q-note { color: var(--zx-ink2) }
    html.theme-exzed .q-new { color: var(--zx-acc) }
    html.theme-exzed .q-row:hover { background: var(--zx-acc) }
  `, 'exzed-x.css')
  const quantumRows = mapColourRules(colourDeclarations(quantum, { tokens }), map, roles, 'quantum', { tokens }).rows
  const rows = exzedColourRows(exzed, quantum, map, roles, { tokens })
  const read = (r) => [r.base, r.property, r.kind, r.role, r.today, r.design, r.agrees]

  assert.equal(quantumRows.length, 3)
  assert.deepEqual(rows.map(read), [
    ['.q-row', 'background', 'A', 'c-surface', 'paper', 'paper', true],
    ['.q-row', 'color', 'A', 'c-text', 'ink2', 'ink', false],
    ['.q-note', 'color', 'A=', 'c-text-2', 'ink2', 'ink2', true],
    ['.q-new', 'color', 'B', null, 'acc', null, null],
    ['.q-row:hover', 'background', 'B', 'c-hover', 'acc', 'acc', true],
  ])
})

test("the stylesheets as they are: design's 45 roles, and every colour declaration is mapped, a reset, a not role, or has no slot on purpose (H-044's chip edges); no entry of the table names an element nothing sets", () => {
  const { data, quantum, exzed, map } = collectColour()
  const kind = (r) => r.mapKind ?? r.kind
  const noSlot = (rows) => [...new Set(rows.filter((r) => kind(r) === 'noSlot').map((r) => `${r.role}.${r.slot}`))].sort()

  assert.equal(Object.keys(data.roles).length, 45)
  assert.deepEqual(quantum.rows.filter((r) => kind(r) === 'unmapped').map((r) => r.selector), [])
  assert.deepEqual(exzed.filter((r) => kind(r) === 'unmapped').map((r) => r.base), [])
  // Design (2026-12-13): H-044 removes a chip's edge, so these have no slot on purpose until Phases 61 and 62; a new one is a question.
  assert.deepEqual(noSlot(quantum.rows), ['c-chip.line', 'c-mark-done.line', 'c-mark-new.line', 'c-mark-ok.line', 'c-mark-ongoing.line'])
  assert.deepEqual(noSlot(exzed), ['c-chip.line'])
  const elements = new Set([...quantum.rows.map((r) => r.element), ...exzed.map((r) => colourStates(r.selector).element)])
  const meetsEntry = (key, entry) => key === entry || key.endsWith(` ${entry}`) || key.endsWith(` > ${entry}`)
  const unused = [...map.entries, ...map.notRoles].flatMap((e) => e.selectors).filter((s) => ![...elements].some((el) => meetsEntry(el, s)))

  assert.deepEqual(unused, [])
})

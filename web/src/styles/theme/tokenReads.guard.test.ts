import { describe, expect, it } from 'vitest'
import { declarations, read, stylesheets } from './cssGuard.js'

/**
 * Task 54.1 (Phase 54): Quantum's stylesheets read the tokens that already exist instead of writing their values again, one group at a time, so a third
 * theme changes a value in one place. The token files and eX-Zed's own stylesheets are not Quantum's component CSS and are left out.
 */
const OWN = (path: string) => path === 'styles/quantum/tokens.css' || path === 'styles/theme/contract.css' || /^styles\/theme\/exzed[\w-]*\.css$/.test(path)
const quantum = () => stylesheets().filter((path) => !OWN(path))

describe('Quantum reads the layer tokens (54.1, z-index)', () => {
  it('writes every app layer as a `--z-*` token; only a local order inside one component (0 to 9) stays a number', () => {
    const literal = quantum().flatMap((path) =>
      declarations(read(path))
        .filter((d) => d.property === 'z-index' && /^-?\d+$/.test(d.value) && Number(d.value) >= 10)
        .map((d) => `${path}: ${d.selector} { z-index: ${d.value} }`),
    )

    expect(literal).toEqual([])
  })
})

/** The tokens of one family in `tokens.css`, by value: `{ '300': '--d-layer-shift', … }` for durations in milliseconds. */
const tokenValues = (prefix: string, normalise: (value: string) => string) =>
  new Map(
    declarations(read('styles/quantum/tokens.css'))
      .filter((d) => d.property.startsWith(prefix))
      .map((d) => [normalise(d.value), d.property] as const),
  )
const ms = (value: string) => String(value.endsWith('ms') ? Number(value.slice(0, -2)) : Number(value.slice(0, -1)) * 1000)
const curve = (value: string) => value.replace(/\s+/g, '').replace(/\b0\./g, '.')

/**
 * A duration that equals a token's value but means something else (54.0: an equal value is not the same meaning). Each stays a number, with its reason;
 * a new one has to be added here, so a coincidence is a decision.
 */
const NOT_THE_TOKEN: Record<string, string> = {
  'components/quantum/GroupTriangle/GroupTriangle.css 140ms': "the triangle's turn, not the scrim's fade (--d-scrim)",
  'screens/list/ListScreen.css 300ms': "the busy list's wait before it dims (H-012), not the layer shift (--d-layer-shift)",
  'styles/theme/moebius-states.css 300ms': "the same wait, before Moebius's dashed look prints over the busy list",
}

describe('Quantum reads the motion tokens (54.1, durations and easing)', () => {
  it('writes a duration that is a token, by meaning, as that token; a coincidence is named with its reason', () => {
    const tokens = tokenValues('--d-', ms)
    const literal = quantum().flatMap((path) =>
      declarations(read(path))
        .filter((d) => /^(transition|animation)(-duration|-delay)?$/.test(d.property))
        .flatMap((d) => d.value.replace(/var\([^)]*\)/g, '').match(/(?<![\w.-])\d*\.?\d+m?s\b/g) ?? [])
        .filter((value) => tokens.has(ms(value)))
        .map((value) => `${path} ${value}`)
        .filter((key) => !(key in NOT_THE_TOKEN))
        .map((key) => `${key} (= ${tokens.get(ms(key.split(' ')[1]!))})`),
    )

    expect([...new Set(literal)]).toEqual([])
  })

  it('writes the easing curve as `--ease`, never as its numbers', () => {
    const ease = curve(declarations(read('styles/quantum/tokens.css')).find((d) => d.property === '--ease')!.value)
    const literal = quantum().flatMap((path) =>
      declarations(read(path))
        .filter((d) => (d.value.match(/cubic-bezier\([^)]*\)/g) ?? []).some((c) => curve(c) === ease))
        .map((d) => `${path}: ${d.selector} { ${d.property} }`),
    )

    expect(literal).toEqual([])
  })
})

/**
 * The sizes a token holds by meaning (54.1): read one by one from the inventory's list, where most equal values are coincidences (a 20px icon is not
 * `--stage-gap`, a 26px button is not `--header-gutter`, which eX-Zed sets to its own value). Each is the rule, the property and the token it reads.
 */
const SIZE_READS: [path: string, selector: string, property: string, token: string][] = [
  ['components/quantum/Popover/Popover.css', '.q-pop.w240', 'width', '--pop-plat'],
  ['components/quantum/Popover/Popover.css', '.q-pop.w300', 'width', '--pop-key'],
  ['components/quantum/Popover/Popover.css', '.q-pop.w320', 'width', '--pop-md'],
  ['components/quantum/Popover/Popover.css', '.q-pop.w340', 'width', '--pop-reset'],
  ['components/quantum/Popover/Popover.css', '.q-pop.w360', 'width', '--pop-lg'],
  ['components/quantum/Popover/Popover.css', '.q-pop-tail', 'width', '--tail'],
  ['components/quantum/Popover/Popover.css', '.q-pop-tail.up, .q-pop-tail.down', 'height', '--tail'],
  ['components/quantum/Sheet/Sheet.css', '.q-sheet', 'max-width', '--sheet-max'],
  ['components/quantum/DoneCheckbox/DoneCheckbox.css', '.q-done > span', 'width', '--box'],
  ['components/quantum/DoneCheckbox/DoneCheckbox.css', '.q-done > span', 'height', '--box'],
  ['components/quantum/MeterBar/MeterBar.css', '.q-meter', 'height', '--cell-h'],
  ['components/quantum/MeterBar/MeterBar.css', '.q-meter.lg', 'height', '--cell-h-lg'],
  ['components/quantum/ProgressBar/ProgressBar.css', '.q-pbar-track', 'height', '--progress-h'],
  ['screens/list/JumpRail.css', '.q-rail', 'width', '--rail-w'],
  ['screens/list/Spine.css', '.q-handle', 'width', '--handle-w'],
  ['components/quantum/CategoryPicker/CategoryPicker.css', '.q-tile', 'min-height', '--tile-min-h'],
  ['components/quantum/PreviewRow/PreviewRow.css', '.q-preview-row', 'height', '--preview-row-h'],
  ['components/quantum/PreviewLayer/PreviewLayer.css', '.q-preview-group', 'height', '--preview-row-h'],
]

describe('Quantum reads the size tokens it means (54.1, sizes)', () => {
  it.each(SIZE_READS)('%s %s { %s } reads %s', (path, selector, property, token) => {
    const found = declarations(read(path)).filter((d) => d.selector === selector && d.property === property)

    expect(found.map((d) => d.value)).toEqual([`var(${token})`])
  })
})

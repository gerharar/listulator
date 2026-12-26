import { describe, expect, it } from 'vitest'
import { declared, plain, read, stylesheets } from './cssGuard.js'

/**
 * Phase 61, task 61.5 (H-043, owner 2026-12-06): even sizes and shared names. The done box is 20 (`--box`), a meter 14 tall in a row and 18 in a header (`--cell-h`, `--cell-h-lg`), the status mark
 * 19 (the token `--mark`), no text at 12.5px (`t-small` is 12), and the elevation levels carry design's names (pop, toast, sheet, window, tooltip, button), `e-button` being none. A row is 46, so the
 * box and the meter stand on whole pixels in it.
 *
 * The dash of a half-ticked box: it was 9 x 3 at 4px and 7px, centred in the old 17px interior of a 19px box; in the 18px interior of the 20px box that is half a pixel off on both axes, and 18 is even,
 * so a bar of even size centres on whole pixels: 10 x 2 at 4px and 8px (4 + 10 + 4, 8 + 2 + 8).
 */
const token = (name: string) => plain(new RegExp(`${name}:\\s*([^;]+);`).exec(read('styles/quantum/tokens.css'))?.[1] ?? '')

describe('the sizes are even (61.5, H-043)', () => {
  it('has design’s tokens give a box of 20, meters of 14 and 18, a mark of 19 and a row of 46', () => {
    expect([token('--box'), token('--cell-h'), token('--cell-h-lg'), token('--mark'), token('--row-h')]).toEqual(['20px', '14px', '18px', '19px', '46px'])
  })

  it('has the done box and the meters read those tokens', () => {
    const box = read('components/quantum/DoneCheckbox/DoneCheckbox.css')
    expect(declared(box, '.q-done > span', 'width')).toBe('var(--box)')
    expect(declared(box, '.q-done > span', 'height')).toBe('var(--box)')
    const meter = read('components/quantum/MeterBar/MeterBar.css')
    expect(declared(meter, '.q-meter', 'height')).toBe('var(--cell-h)')
    expect(declared(meter, '.q-meter.lg', 'height')).toBe('var(--cell-h-lg)')
  })

  it('has the status mark read `--mark`, not a number of its own', () => {
    const chip = read('components/quantum/StatusChip/StatusChip.css')
    expect(declared(chip, '.q-status-mark', 'width')).toBe('var(--mark)')
    expect(declared(chip, '.q-status-mark', 'height')).toBe('var(--mark)')
  })
})

describe('a row’s content is centred on the row (61.5)', () => {
  it('has an item row, 46 tall with its 1px divider inside, pad 1px at the top so the content’s centre is the row’s (23), and the box sits 13px from the top', () => {
    const css = read('screens/list/Spine.css')
    expect(declared(css, '.q-item', 'height')).toBe('var(--row-h)')
    expect(plain(declared(css, '.q-item', 'padding') ?? '')).toBe('var(--line-w) 8px 0 4px')
  })

  it('has eX-Zed’s row keep its own padding (no divider there, so nothing to balance)', () => {
    expect(plain(declared(read('styles/theme/exzed-rows.css'), 'html.theme-exzed .q-item', 'padding') ?? '')).toBe('0 8px 0 0')
  })
})

describe('the half-ticked box’s dash is centred on whole pixels (61.5)', () => {
  it('is 10 x 2 at 4px and 8px: the same space on both sides in the 18px interior', () => {
    const css = read('components/quantum/DoneCheckbox/DoneCheckbox.css')
    const at = (property: string) => declared(css, ".q-done[aria-checked='mixed'] > span::after", property)
    expect([at('left'), at('top'), at('width'), at('height')]).toEqual(['4px', '8px', '10px', '2px'])
    // Both axes: before + size + after is the 18px interior (20 less the 1px border on each side).
    expect(4 + 10 + 4).toBe(18)
    expect(8 + 2 + 8).toBe(18)
  })
})

describe('no text is drawn at 12.5px (61.5: `t-small` is 12)', () => {
  it.each(stylesheets().filter((file) => !file.includes('exzed')))('has %s no font of 12.5px', (file) => {
    expect(read(file)).not.toMatch(/font(-size)?:[^;{}]*\b12\.5px/)
  })
})

describe('the elevation levels carry design’s names (61.5, H-043)', () => {
  it('has pop, toast, sheet, window (`e-layer-rest`), tooltip and button in the tokens, and a button casts none', () => {
    for (const name of ['--e-pop', '--e-toast', '--e-sheet', '--e-layer-rest', '--e-tooltip']) expect(token(name), name).not.toBe('')
    expect(token('--e-button')).toBe('none')
  })
})

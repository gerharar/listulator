import { describe, expect, it } from 'vitest'
import { contrastRatio, declared, definitions, plain, read, stylesheets } from './cssGuard.js'

/**
 * Phase 61, task 61.2 (H-042, owner 2026-12-05): a field you type in has a `rule` border (`c-field`, 3:1 on the surface in every skin) and sits on the surface it is on (`c-surface`), with no wash of its
 * own; a done row has no background (it is told by its `ink3`, struck title and ticked box). So the two washes, `--field` (5.5%) and `--done` (3.5%), are retired: no stylesheet defines or reads them.
 * `tokens.json` of the design system still lists both (the snapshot is byte for byte), so the generator drops them (generateTokens.ts, RETIRED_COLOURS).
 */
const FIELDS: readonly { file: string; selector: string }[] = [
  { file: 'components/quantum/Field/Field.css', selector: '.q-input' },
  { file: 'screens/list/ListScreen.css', selector: '.q-filter-input' },
  { file: 'components/quantum/PlatformPanel/PlatformPanel.css', selector: '.q-platpanel-search' },
]

describe('fields: a `rule` border on the surface (61.2, H-042)', () => {
  it.each(FIELDS)('$selector in $file is on the surface, with the field role’s border', ({ file, selector }) => {
    const css = read(file)
    expect(declared(css, selector, 'background')).toBe('var(--c-surface-ground)')
    expect(declared(css, selector, 'border')).toBe('var(--line-w) solid var(--c-field-line)')
  })

  it('draws the group-name field (a rename in a group head) as the other fields are drawn', () => {
    const border = declared(read('screens/list/Spine.css'), '.q-group-input', 'border')
    const background = declared(read('screens/list/Spine.css'), '.q-group-input', 'background')
    expect(border).toBe('var(--line-w) solid var(--c-field-line)')
    expect(background).toBe('var(--c-surface-ground)')
  })

  it('has the helper sheets’ two fields on the surface and the field in a sentence on the tint (the Boss’s target and the Surprise Me digits are not fields: `c-tint`)', () => {
    const css = read('components/quantum/HelperSheet/HelperSheet.css')
    expect(css).not.toMatch(/--c-(surface|tint)-field/)
  })

  it('has `c-field`’s line be `rule` in Quantum, as design says', () => {
    expect(definitions('--c-field-line', ['styles/theme/contract.css']).map(plain)).toEqual(['var(--rule)'])
  })

  it('has `rule` measure 3:1 or more against the card in all six skins (design: 3.08 to 3.10 in the dark skins, 3.01 in light-bone)', () => {
    const tokens = read('styles/quantum/tokens.css')
    const blocks = [...tokens.matchAll(/html, html\[data-theme="([a-z-]+)"\][^{]*\{([^}]*)\}|html\[data-theme="([a-z-]+)"\][^{]*\{([^}]*)\}/g)]
    const skins = new Map<string, string>()
    for (const block of blocks) skins.set((block[1] ?? block[3])!, (block[2] ?? block[4])!)
    expect([...skins.keys()].sort()).toEqual(['dark-blue', 'dark-green', 'dark-orange', 'dark-violet', 'light-bone', 'light-grey'])

    for (const [skin, body] of skins) {
      const card = /--card:\s*(#[0-9a-f]{6});/i.exec(body)![1]!
      const [, r, g, b, a] = /--rule:\s*rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/.exec(body)!.map(Number) as [number, number, number, number, number]
      const under = [1, 3, 5].map((at) => parseInt(card.slice(at, at + 2), 16))
      const over = [r, g, b].map((channel, index) => Math.round(channel * a + under[index]! * (1 - a)))
      const flat = `#${over.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
      expect(contrastRatio(flat, card), skin).toBeGreaterThanOrEqual(3)
    }
  })
})

describe('done rows: no background, and the washes `--field` and `--done` are retired (61.2, H-042)', () => {
  it('draws no background on a done row', () => {
    expect(declared(read('screens/list/Spine.css'), '.q-item.is-done', 'background')).toBeUndefined()
  })

  it('has no stylesheet define or read `--field`, `--done`, or the role tokens that carried them', () => {
    const found = stylesheets().flatMap((path) => {
      const css = read(path)
      return /--field\b|--done\b|--c-surface-field|--c-tint-field|--c-surface-done|--c-field-line-rule/.test(css) ? [path] : []
    })
    expect(found).toEqual([])
  })
})

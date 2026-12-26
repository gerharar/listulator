import { describe, expect, it } from 'vitest'
import { declarations, definitions, plain, read, stylesheets } from './cssGuard.js'

/**
 * Phase 62, task 62.2 (H-045, owner 2026-12-07; eX-Zed X-022 point 2): every control at rest has a `rule` edge (3:1 on `card`; `line` was 1.38 to 1.45:1); under the pointer a control changes its
 * ground and its words, never its edge (so no hover rule of a control declares a border, and the facet's and the status picker's brightness step goes); joined buttons draw each shared edge once, in
 * the opaque `ruleSolid` (`rule` laid on `card`), so a wrapped run's seams are as dark as its outer edge off 100% zoom. Quantum's own rules: eX-Zed draws its chips by its own (the joined bar is retired there).
 */
const slot = (token: string) => plain(definitions(token, ['styles/theme/contract.css'])[0] ?? '')
const nonTheme = () => stylesheets().filter((file) => !file.startsWith('styles/theme/exzed'))

describe('every control at rest has a rule edge (62.2)', () => {
  it.each(['--c-control-line', '--c-toggle-line', '--c-tool-line'])('has %s read var(--rule)', (token) => {
    expect(slot(token)).toBe('var(--rule)')
  })

  it('leaves no temporary token of the old edges behind', () => {
    for (const file of stylesheets()) expect(read(file), file).not.toMatch(/--c-control-line-rule|--c-edge-line-line|--c-hover-ink-ink|--c-hover-quiet-line-rule/)
  })

  it('has a button, a tile and a message draw their edge from the role (the stand-in tokens are gone)', () => {
    const edge = (file: string, selector: string, property: string) => plain(declarations(read(file)).find((d) => d.selector === selector && d.property === property)?.value ?? '')
    expect(edge('components/quantum/Button/Button.css', '.q-btn', 'border')).toBe('var(--line-w) solid var(--c-control-line)')
    expect(edge('screens/list/Spine.css', '.q-group-msg', 'border')).toBe('var(--line-w) solid var(--c-edge-line)')
  })
})

describe('under the pointer a control changes its ground, never its edge (62.2)', () => {
  const CONTROLS = [
    '.q-btn',
    '.q-icon-btn',
    '.q-skin-btn',
    '.q-pop-menu button',
    '.q-chip',
    '.q-status-picker button',
    '.q-hide-done',
    '.q-fold',
    '.q-plat',
    '.q-tag-add',
    '.q-rail-toggle',
    '.q-platpanel-source button',
    '.q-tired-picker .option',
    '.q-facet button',
  ]
  const hovered = (selector: string) => selector.split(',').map((part) => part.trim()).filter((part) => part.includes(':hover'))

  it('has no hover rule of a control declare a border', () => {
    const found: string[] = []
    for (const file of nonTheme()) {
      for (const d of declarations(read(file))) {
        if (!/^border(-color)?$/.test(d.property)) continue
        for (const part of hovered(d.selector)) {
          const bare = part.replace(/:where\([^)]*\)|:not\([^)]*\)|:hover|:focus-visible/g, '')
          if (CONTROLS.some((control) => bare === control || bare.startsWith(`${control}.`) || bare.endsWith(` ${control}`))) found.push(`${file} | ${part} | ${d.property}`)
        }
      }
    }
    // Resets that restate a read-only or empty control's own rest look are not a change of edge: they read the same token as the rest.
    expect(found.filter((entry) => !/\.q-plat\.readonly|\.q-chip\.none/.test(entry))).toEqual([])
  })

  it('has the facet and the status picker hover as the wash with ink words on an unpressed button', () => {
    for (const [file, selector] of [
      ['components/quantum/FacetToggle/FacetToggle.css', '.q-facet button'],
      ['components/quantum/StatusPicker/StatusPicker.css', '.q-status-picker button'],
    ] as const) {
      const rules = declarations(read(file)).filter((d) => d.selector.includes(selector) && d.selector.includes(':hover'))
      const unpressed = rules.filter((d) => !d.selector.includes("[aria-pressed='true']"))
      expect(unpressed.find((d) => d.property === 'filter'), `${file}: no brightness step on an unpressed button`).toBeUndefined()
      expect(plain(unpressed.find((d) => d.property === 'background')?.value ?? ''), `${file}: the wash`).toBe('var(--c-hover-quiet-ground)')
      expect(plain(unpressed.find((d) => d.property === 'color')?.value ?? ''), `${file}: ink words`).toBe('var(--c-hover-quiet-ink)')
    }
  })
})

describe('joined buttons draw each shared edge once (62.2)', () => {
  const facet = declarations(read('components/quantum/FacetToggle/FacetToggle.css'))
  const of = (selector: string, property: string) => plain(facet.find((d) => d.selector === selector && d.property === property)?.value ?? '')

  it('has the run draw the first edge and a button none of its own on the left, every edge ruleSolid, the rows overlapping 1px', () => {
    expect(of('.q-facet-seg', 'border-left')).toBe('var(--line-w) solid var(--ruleSolid)')
    expect(of('.q-facet-seg', 'padding')).toBe('0 0 var(--line-w) 0')
    expect(of('.q-facet-seg button', 'border')).toBe('var(--line-w) solid var(--ruleSolid)')
    expect(of('.q-facet-seg button', 'border-left')).toBe('0')
    expect(of('.q-facet-seg button', 'margin')).toBe('0 0 calc(-1 * var(--line-w)) 0')
  })

  it('has eX-Zed’s run draw none of it: no left edge, no padding, its chips 2px on every side', () => {
    const exzed = declarations(read('styles/theme/exzed-chips.css'))
    const run = exzed.filter((d) => d.selector === 'html.theme-exzed .q-facet-seg')
    expect(plain(run.find((d) => d.property === 'border-left')?.value ?? '')).toBe('0')
    expect(plain(run.find((d) => d.property === 'padding')?.value ?? '')).toBe('0')
    const chip = exzed.filter((d) => d.selector.split(',').some((part) => part.trim() === 'html.theme-exzed .q-facet button'))
    expect(plain(chip.find((d) => d.property === 'border')?.value ?? '')).toBe('2px solid var(--zx-frame)')
    expect(plain(chip.find((d) => d.property === 'margin')?.value ?? '')).toBe('0')
  })
})

describe('a tab, a Home row and a rail entry take the hover wash (62.2, design 2026-12-15)', () => {
  const rule = (file: string, selector: string, property: string) => plain(declarations(read(file)).find((d) => d.selector === selector && d.property === property)?.value ?? '')

  it.each([
    ['components/quantum/TabStrip/TabStrip.css', '.q-tabs button:hover'],
    ['components/quantum/HomeRow/HomeRow.css', '.q-home-row:hover'],
    ['screens/list/JumpRail.css', '.q-rail-entry:hover'],
  ])('has %s read the hover wash in %s', (file, selector) => {
    expect(rule(file, selector, 'background')).toBe('var(--c-hover-ground)')
  })

  it('has no token left for the `fill` hover or the tab underline', () => {
    for (const file of stylesheets()) expect(read(file), file).not.toMatch(/--c-hover-ground-fill|--c-hover-ground-line/)
  })
})

describe('Preview’s read-only platform chip is a fact chip (62.2, design 2026-12-15)', () => {
  const file = 'components/quantum/PlatformChip/PlatformChip.css'
  const rule = (selector: string, property: string) => plain(declarations(read(file)).find((d) => d.selector === selector && d.property === property)?.value ?? '')

  it('is the chip role at rest: fill ground, ink2 words, a transparent edge that keeps the control chip’s box', () => {
    expect(rule('.q-plat.readonly', 'border-color')).toBe('transparent')
    expect(rule('.q-plat.readonly', 'background')).toBe('var(--c-chip-ground)')
    expect(rule('.q-plat.readonly', 'color')).toBe('var(--c-chip-ink)')
  })

  it('has no hover: the pointer restates the rest look', () => {
    expect(rule('.q-plat.readonly:hover', 'background')).toBe('var(--c-chip-ground)')
    expect(rule('.q-plat.readonly:hover', 'color')).toBe('var(--c-chip-ink)')
  })
})

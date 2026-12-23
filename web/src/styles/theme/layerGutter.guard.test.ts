import { describe, expect, it } from 'vitest'
import { declared, definitions, plain, read } from './cssGuard.js'

/**
 * Phase 61, task 61.4 (H-043, owner 2026-12-06): the gutter is 28 (`--gutter`, was 24, 26 and 22 by screen): a layer's head, toolbar, banner and list, and a sheet's head, start 28px from the
 * window's inner edge; the layer is `clamp(layer-min, screen - layer-margin, layer-max)` wide (1080 to 1280), the same for every layer; the List Vault's rows are 46. Quantum's own: eX-Zed keeps its
 * own gutters and its own width (`--layer-margin: 0`), and its rows (`--row-h` 32), each by a rule under `html.theme-exzed`.
 *
 * A row's own 4px of padding sits inside its list's body, so a list's or a preview's body is the gutter minus 4: the first column (the drag handle, a preview row's text) is what stands at 28.
 */
const GUTTERS: readonly { file: string; selector: string; padding: string }[] = [
  { file: 'components/quantum/LayerCard/LayerCard.css', selector: '.q-layer-head', padding: '18px var(--gutter) 14px' },
  { file: 'components/quantum/Banner/Banner.css', selector: '.q-banner', padding: '11px var(--gutter)' },
  { file: 'components/quantum/Home/Home.css', selector: '.q-home-head', padding: '20px var(--gutter) 16px' },
  { file: 'components/quantum/Home/Home.css', selector: '.q-help-row', padding: '10px var(--gutter)' },
  { file: 'components/quantum/Home/Home.css', selector: '.q-home-body', padding: '0 var(--gutter) 24px' },
  { file: 'screens/settings/SettingsScreen.css', selector: '.q-settings-head', padding: '18px var(--gutter)' },
  { file: 'screens/settings/SettingsScreen.css', selector: '.q-settings-body', padding: '22px var(--gutter) 26px' },
  { file: 'screens/about/AboutScreen.css', selector: '.q-about-head', padding: '18px var(--gutter)' },
  { file: 'screens/about/AboutScreen.css', selector: '.q-about-body', padding: '26px var(--gutter) 30px' },
  { file: 'screens/list/ListScreen.css', selector: '.q-list-head', padding: '22px var(--gutter) 0' },
  { file: 'screens/list/ListScreen.css', selector: '.q-list-error', padding: '10px var(--gutter) 0' },
  { file: 'screens/list/ListScreen.css', selector: '.q-list-body', padding: '0 calc(var(--gutter) - 4px) 22px' },
  { file: 'screens/list/ListScreen.css', selector: '.q-list-progress', padding: '22px var(--gutter)' },
  { file: 'screens/list/ListScreen.css', selector: '.q-filterbar', padding: '13px var(--gutter) 11px' },
  { file: 'components/quantum/CreateList/CreateList.css', selector: '.q-create-head', padding: '22px var(--gutter) 0' },
  { file: 'components/quantum/CreateList/CreateList.css', selector: '.q-create-body', padding: '22px var(--gutter)' },
  { file: 'components/quantum/CategoryPicker/CategoryPicker.css', selector: '.q-picker-head', padding: '22px var(--gutter)' },
  { file: 'components/quantum/CategoryPicker/CategoryPicker.css', selector: '.q-picker-body', padding: '22px var(--gutter)' },
  { file: 'components/quantum/PreviewLayer/PreviewLayer.css', selector: '.q-preview-head', padding: '22px var(--gutter) 0' },
  { file: 'components/quantum/PreviewLayer/PreviewLayer.css', selector: '.q-preview-body', padding: '0 calc(var(--gutter) - 4px)' },
  { file: 'components/quantum/PreviewLayer/PreviewLayer.css', selector: '.q-preview-footer', padding: '12px var(--gutter)' },
  { file: 'components/quantum/Sheet/Sheet.css', selector: '.q-sheet-head', padding: '18px var(--gutter) 14px' },
  { file: 'components/quantum/VaultBrowser/VaultBrowser.css', selector: '.q-vb-head', padding: '22px var(--gutter)' },
  { file: 'components/quantum/VaultBrowser/VaultBrowser.css', selector: '.q-vb-cat', padding: '9px 20px 9px var(--gutter)' },
  { file: 'components/quantum/VaultBrowser/VaultBrowser.css', selector: '.q-vb-foot', padding: '12px 20px 14px var(--gutter)' },
  { file: 'components/quantum/VaultBrowser/VaultBrowser.css', selector: '.q-vb-pane', padding: '18px var(--gutter)' },
]

describe('the gutter is 28 (61.4, H-043)', () => {
  it('is the token, 28px, in Quantum’s design file', () => {
    expect(plain(/--gutter:\s*([^;]+);/.exec(read('styles/quantum/tokens.css'))![1]!)).toBe('28px')
  })

  it.each(GUTTERS)('has $selector in $file read the gutter', ({ file, selector, padding }) => {
    expect(plain(declared(read(file), selector, 'padding') ?? '')).toBe(padding)
  })

  // At 61.4 design moved only a sheet's head; at Checkpoint N (2026-12-18 and 19) the body and the extra row under the head followed (BL-213).
  it('has a sheet’s body and bar on the gutter too (design, Checkpoint N) and the app header at its own 26', () => {
    const sheet = read('components/quantum/Sheet/Sheet.css')
    expect(plain(declared(sheet, '.q-sheet-body', 'padding') ?? '')).toBe('18px var(--gutter)')
    expect(plain(declared(sheet, '.q-sheet-bar', 'padding') ?? '')).toBe('12px var(--gutter)')
    expect(definitions('--header-gutter', ['styles/theme/contract.css']).map(plain)).toEqual(['26px'])
  })
})

describe('the List Vault’s rows are 46 (61.4, H-043)', () => {
  it('has a row take the row height (`--row-h`, 46) and no vertical padding of its own: the height sets it, so a font’s metrics do not', () => {
    const css = read('components/quantum/VaultBrowser/VaultBrowser.css')
    expect(declared(css, '.q-vb-row', 'height')).toBe('var(--row-h)')
    expect(plain(declared(css, '.q-vb-row', 'padding') ?? '')).toBe('0 14px')
  })

  it('has eX-Zed’s row keep its own 32 (`--row-h` is 32 there too, but the rule is its own)', () => {
    const css = read('styles/theme/exzed-vault.css')
    expect(declared(css, 'html.theme-exzed .q-vb-row', 'height')).toBe('32px')
  })
})

describe('the layer is clamp(layer-min, screen - layer-margin, layer-max) wide (61.4, H-043)', () => {
  it('has Quantum’s design file give 1080, 1280 and a margin of 360', () => {
    const tokens = read('styles/quantum/tokens.css')
    expect(plain(/--layer-min:\s*([^;]+);/.exec(tokens)![1]!)).toBe('1080px')
    expect(plain(/--layer-max:\s*([^;]+);/.exec(tokens)![1]!)).toBe('1280px')
    expect(plain(/--layer-margin:\s*([^;]+);/.exec(tokens)![1]!)).toBe('360px')
  })

  it('has every layer’s width capped by the clamp, less the peek inset of a layer behind', () => {
    const maxWidth = plain(declared(read('components/quantum/LayerCard/LayerCard.css'), '.q-layer', 'max-width') ?? '')
    expect(maxWidth).toBe('calc(clamp(var(--layer-min),calc(100% - var(--layer-margin)),var(--layer-cap,var(--layer-max))) - 2 * var(--peek-inset,0px))')
  })

  it('has eX-Zed take nothing off the screen: its width is its own cap and its own gap (`--layer-margin: 0`, which the rail’s rule reads, and the cap written as it was)', () => {
    expect(definitions('--layer-margin', ['styles/theme/exzed.css']).map(plain)).toEqual(['0px'])
    expect(plain(declared(read('styles/theme/exzed.css'), 'html.theme-exzed .q-layer', 'max-width') ?? '')).toBe('calc(var(--layer-cap) - 2 * var(--peek-inset))')
  })
})

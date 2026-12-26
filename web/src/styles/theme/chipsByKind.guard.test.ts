import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { declared, definitions, plain, read, stylesheets } from './cssGuard.js'

/**
 * Phase 62, task 62.1 (H-044, owner 2026-12-07; eX-Zed X-022): chips by kind, only a control has an edge. A fact (a list's status, the kind tag, In My Lists, Free key needed, the count chips, a key not
 * tested yet) is `c-chip`'s fill with `ink2` words and no edge; NEW is `info` with `card` words; a Test's result is the loudest, Working `ok` and Rejected, Offline and Failed `ink`, both with `card` words;
 * gold is your own progress only and teal is news only; "Click to edit" and the unused KindTag variant are gone. Quantum's own: eX-Zed draws each by its own rule under `html.theme-exzed`.
 */
const slot = (token: string) => plain(definitions(token, ['styles/theme/contract.css'])[0] ?? '')

describe('the chip roles hold design’s values (62.1)', () => {
  it.each([
    ['--c-chip-ground', 'var(--fill)'],
    ['--c-chip-ink', 'var(--ink2)'],
    ['--c-mark-done-ground', 'var(--fill)'],
    ['--c-mark-done-ink', 'var(--ink2)'],
    ['--c-mark-ongoing-ground', 'var(--fill)'],
    ['--c-mark-ongoing-ink', 'var(--ink2)'],
    ['--c-mark-new-ground', 'var(--info)'],
    ['--c-mark-new-ink', 'var(--card)'],
    ['--c-mark-ok-ground', 'var(--ok)'],
    ['--c-mark-ok-ink', 'var(--card)'],
    ['--c-mark-bad-ground', 'var(--ink)'],
    ['--c-mark-bad-ink', 'var(--card)'],
  ])('has %s read %s', (token, value) => {
    expect(slot(token)).toBe(value)
  })
})

describe('the chips read the roles and draw no edge (62.1)', () => {
  const FACTS: readonly [string, string][] = [
    ['components/quantum/StatusChip/StatusChip.css', '.q-status'],
    ['components/quantum/Marks/Marks.css', '.q-tag.kind'],
    ['components/quantum/VaultBrowser/VaultBrowser.css', '.q-vb-count'],
    ['components/quantum/VaultBrowser/VaultBrowser.css', '.q-vb-mine'],
    ['screens/settings/ApiKeysSection.css', '.q-key-pill'],
  ]

  it.each(FACTS)('has %s %s on a transparent 1px border (a fact has no visible edge)', (file, selector) => {
    expect(plain(declared(read(file), selector, 'border') ?? '')).toBe('var(--line-w) solid transparent')
  })

  it('has the count chip and Free key needed on a transparent border, the key chip’s fill drawn on the card (it floats over the tile’s art)', () => {
    const css = read('components/quantum/CategoryPicker/CategoryPicker.css')
    expect(plain(declared(css, '.q-count-chip,\n.q-key-chip', 'border') ?? declared(css, '.q-count-chip', 'border') ?? '')).toBe('var(--line-w) solid transparent')
    expect(plain(declared(css, '.q-key-chip', 'background') ?? '')).toBe('linear-gradient(var(--c-chip-ground),var(--c-chip-ground)),var(--c-surface-ground)')
  })

  it('has NEW a filled `info` with `card` words, the same on a row (it left the accent)', () => {
    const css = read('components/quantum/Marks/Marks.css')
    expect(declared(css, '.q-new', 'background')).toBe('var(--c-mark-new-ground)')
    expect(declared(css, '.q-new', 'color')).toBe('var(--c-mark-new-ink)')
    expect(css).not.toContain('.q-new.item')
  })

  it('has the status mark on My Lists a bare icon: no border, `--mark` wide', () => {
    const css = read('components/quantum/StatusChip/StatusChip.css')
    expect(declared(css, '.q-status-mark', 'border')).toBeUndefined()
    expect(declared(css, '.q-status-mark', 'width')).toBe('var(--mark)')
  })

  it('has a result 26 tall and one width: Working `ok`, Rejected, Offline and Failed `ink`, each with `card` words', () => {
    const css = read('screens/settings/ApiKeysSection.css')
    expect(declared(css, '.q-key-pill', 'height')).toBe('26px')
    expect(declared(css, '.q-key-pill.working', 'background')).toBe('var(--c-mark-ok-ground)')
    expect(declared(css, '.q-key-pill.rejected,\n.q-key-pill.failed,\n.q-key-pill.unreachable', 'background')).toBe('var(--c-mark-bad-ground)')
  })

  it('has no Quantum chip rule keep a `--c-chip-ink-*` or `--c-mark-new-ink-accent` token (they were the temporary ones)', () => {
    for (const file of stylesheets()) expect(read(file), file).not.toMatch(/--c-chip-ink-ink[23]|--c-mark-new-ink-accent/)
  })
})

describe('"Click to edit" and the unused KindTag variant are gone (62.1)', () => {
  it('has no `.q-buffer-hint` rule in any stylesheet and no `clickToEdit` string', () => {
    for (const file of stylesheets()) expect(read(file), file).not.toContain('q-buffer-hint')
    for (const locale of ['en', 'de', 'ru']) expect(readFileSync(new URL(`../../locale/${locale}.ts`, import.meta.url), 'utf8'), locale).not.toContain('clickToEdit')
    expect(readFileSync(new URL('../../components/quantum/Field/Field.tsx', import.meta.url), 'utf8')).not.toContain('q-buffer-hint')
  })

  it('has KindTag draw only the kind tag: no `kind` or `width` prop', () => {
    const source = readFileSync(new URL('../../components/quantum/Marks/Marks.tsx', import.meta.url), 'utf8')
    const props = /export interface KindTagProps \{([^}]*)\}/.exec(source)?.[1] ?? ''
    expect(props).not.toMatch(/\bkind\??:|\bwidth\??:/)
  })
})

describe('eX-Zed draws the refusal (!) from one source (62.1, X-033)', () => {
  const PATH = 'M3 0h2v5H3zM3 6h2v2H3z'

  it('has the (!) path in exactly one place, `--icon-refusal`, and every mask read it', () => {
    const files = stylesheets().filter((file) => read(file).includes(PATH))
    expect(files).toEqual(['styles/theme/exzed-fields.css'])
    expect(read('styles/theme/exzed-fields.css').split(PATH)).toHaveLength(2)
    expect(read('styles/theme/exzed-tags.css')).toContain('mask: var(--icon-refusal)')
    expect(read('styles/theme/exzed-search.css')).toContain('mask: var(--icon-refusal)')
  })
})

import { describe, expect, it } from 'vitest'
import { contrastRatio, read } from './cssGuard.js'

/**
 * The words on a filled button (H-057): `accentInk` on `accent` and on `danger` keeps 4.5:1 (WCAG AA) in every Quantum skin. Breach has its own `accentInk` and `danger`
 * for this. The colours are design's file, generated: a pair that fails is design's to answer.
 */
const css = read('styles/quantum/tokens.css')
const skins = [...css.matchAll(/html\[data-theme="([a-z-]+)"\], html \[data-theme="\1"\] \{([^}]*)\}/g)].map((block) => [block[1]!, block[2]!] as const)
const value = (body: string, name: string) => new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`, 'i').exec(body)![1]!

describe('the words on a filled button, in each Quantum skin', () => {
  it('reads all six', () => {
    expect(skins.map(([skin]) => skin).sort()).toEqual(['dark-blue', 'dark-green', 'dark-orange', 'dark-violet', 'light-bone', 'light-grey'])
  })

  it.each(skins)('%s: at least 4.5:1 on the accent and on the delete fill', (_skin, body) => {
    for (const fill of ['accent', 'danger']) expect(contrastRatio(value(body, 'accentInk'), value(body, fill)), fill).toBeGreaterThanOrEqual(4.5)
  })
})

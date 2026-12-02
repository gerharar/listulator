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

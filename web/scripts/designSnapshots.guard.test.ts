import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { customProperties, read } from '../src/styles/theme/cssGuard.js'
import { EXZED_TOKENS_JSON_PATH } from './generateExzedTokens.js'
import { TOKENS_JSON_PATH } from './generateTokens.js'

/**
 * Phase 62, task 62.0 (X-022: "refresh the token snapshot from the design system before building; the Lotus values changed"). The two token files under `docs/design/claude-design/` are snapshots of the
 * design systems' `project/tokens.json`, copied byte for byte and never edited by hand (CLAUDE.md). This pins which design-system files they are, so a hand edit, or a refresh nobody logged, fails here, and
 * pins what X-022 asks of Lotus in the generated CSS. When design publishes again: copy the new file, run `npm run tokens:generate`, move the hashes here, and log it in DECISIONS.
 *
 * Taken on 2026-12-15 (62.0): the Quantum design system `QCW9afbFc2jBhMAFvrqHLr` at version `1797261358-24bc` and the eX-Zed one `TAx6xi7UsrvAxfGeBN1jC4` at `1797194544-eb6e` were read again and are
 * byte-identical to the snapshots refreshed at 60.0 (2026-12-13), which already carried X-022's Lotus values (58.0 and 60.0).
 *
 * The Quantum file again on 2026-12-16, at version `1797425024-cc41` (design system v89, its answers to H-042 to H-045): `field` and `done` are gone from it. The eX-Zed file has not changed.
 */
const SNAPSHOTS = [
  { name: 'Quantum', path: TOKENS_JSON_PATH, bytes: 50_366, sha256: '272abb867c9436f5f735a323cd72ffce8a1681946d986e6dead96cb2e52daf9a' },
  { name: 'eX-Zed', path: EXZED_TOKENS_JSON_PATH, bytes: 39_240, sha256: '479711a416f2b850528e4fdd64f0aeb36e9a99492bf91bb50b6ed8babadfdd7d' },
] as const

describe('the token snapshots are design’s files, byte for byte (62.0)', () => {
  it.skipIf(!existsSync(TOKENS_JSON_PATH))('is, for each design system, the file last taken from it', () => {
    for (const { name, path, bytes, sha256 } of SNAPSHOTS) {
      const file = readFileSync(path)
      expect([name, file.length, createHash('sha256').update(file).digest('hex')]).toEqual([name, bytes, sha256])
    }
  })

  it.skipIf(!existsSync(TOKENS_JSON_PATH))('lists neither `field` nor `done`, which design retired (H-042), so the generator needs no list of its own', () => {
    const names = (JSON.parse(readFileSync(TOKENS_JSON_PATH, 'utf8')) as { color: { tokens: { name: string }[] } }).color.tokens.map((token) => token.name)
    expect(names).not.toContain('field')
    expect(names).not.toContain('done')
  })
})

describe('Lotus’s colours are X-022’s (62.0): each colour one job', () => {
  const css = read('styles/theme/exzed-tokens.css')
  const lotus = /html\[data-theme="exzed-1l"\][^{]*\{[^}]*\}/.exec(css)?.[0] ?? ''
  const values = customProperties(lotus)
  const lotusValue = (token: string) => values.get(`--zx-${token}`)?.at(-1)

  it.each([
    ['acc', '#0000ff'],
    ['acc-ink', '#ffffff'],
    ['acc-dim', '#000000'],
    ['pri-hv', '#000000'],
    ['pri-hv-line', '#000000'],
    ['ink2', '#595959'],
    ['lab', '#000000'],
    ['ctl', '#0000d7'],
    ['t1', '#0000ff'],
    ['t2', '#000000'],
    ['t3', '#0000d7'],
  ])('has --zx-%s at %s on 1L Lotus', (token, value) => {
    expect(lotusValue(token)).toBe(value)
  })
})

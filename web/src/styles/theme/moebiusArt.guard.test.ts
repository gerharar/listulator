import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MOEBIUS_SKINS } from '../../lib/preferences/moebiusSkins.js'
import { read } from './cssGuard.js'

/**
 * Task 70.4 (M-005): Moebius's thirteen pictures, held to the design system (version `1798285540-e91f`) byte for byte, one CSS rule a skin so that only
 * the skin in force is asked for, and kept out of the web build's precache.
 */
const ART = join(import.meta.dirname, 'art/moebius')

const SHA256: Record<string, string> = {
  's01-deus.webp': '7f0fb56c103ac5e4bbdc0ce15109f255e416862b55bd298441fec33cec9118d2',
  's02-stasis.webp': 'd45cac96a336ca67e747b166c87dba500c8346eca0805b6b6127c9793331387e',
  's03-hurlant.webp': '9791c99323a2b1e16e109e388e2be91a8afdc7cbb6aaf39011372c6696766370',
  's04-blade.webp': 'adfb430219dc837cd7dda6616c46aeacaf51d39c94305b3affaec1882d416166',
  's05-cell.webp': '78f2997b04b46189b42ec5727b5367da91256c89c1c981dfa62048298065e5a1',
  's06-derelict.webp': 'fb3f7e1f40163cf165117eb06636252301dac9f7aa0b0151f8d2288ed1a7b853',
  's07-trench.webp': '5fbc4dee3eb6adc768fa9ba298a622228dbe078db4ea62949942a9ff56fbe62d',
  's08-venus.webp': 'da5d6bdb74c37e7446fc82a24e39be80878c350d3de987cc908ae449cd3dee7a',
  's09-slumber.webp': '53f097b01c2567e4083134ec963835f96f5445e8d99a9542e429337c45a5d119',
  's10-ochros.webp': 'a372aed00eadbd1582065aa9442e0fcaec8c2ce33dbb746a2f98b535289e44c6',
  's11-nox.webp': 'b7a4b8359651586ba2d2ac83ef4ee7f37362c7554109d1abe799dcf34764b296',
  's12-altair.webp': 'f60cdd4ee3f0781134a65fd540c981f178381b7427166f8f5303739944869ab7',
  's13-barren.webp': '96d94878d34acdbd3c9601f967f2f77ba3a5f1b51498bc925dfd733d796b3179',
}

const css = read('styles/theme/moebius-art.css')
const drawn = [...css.matchAll(/data-theme='(moebius-\d\d)'\] \.q-backdrop > \[data-slot='art'\] \{\s*background-image: url\('\.\/art\/moebius\/([^']+)'\)/g)].map((match) => [match[1], match[2]] as const)

describe('Moebius’s skin art (70.4)', () => {
  it('is design’s thirteen files and no other', () => {
    // A dot file or folder (a tool's, or the desktop's) is not art.
    expect(readdirSync(ART).filter((name) => !name.startsWith('.')).sort()).toEqual(Object.keys(SHA256).sort())
    for (const [file, hash] of Object.entries(SHA256)) expect(createHash('sha256').update(readFileSync(join(ART, file))).digest('hex'), file).toBe(hash)
  })

  it('has one rule a skin, each naming the picture of its own number', () => {
    expect(drawn.map(([skin]) => skin)).toEqual([...MOEBIUS_SKINS])
    for (const [skin, file] of drawn) expect(file!.slice(1, 3), skin).toBe(skin!.slice(-2))
    expect(css.match(/url\(/g)).toHaveLength(MOEBIUS_SKINS.length)
  })

  it('is kept out of the web build’s precache and cached as it is first drawn', () => {
    const config = readFileSync(join(import.meta.dirname, '../../../vite.config.ts'), 'utf8')

    expect(/globPatterns: \['([^']+)'\]/.exec(config)![1]).not.toContain('webp')
    expect(/urlPattern: (\/.+\/),/.exec(config)![1]).toContain('webp')
  })
})

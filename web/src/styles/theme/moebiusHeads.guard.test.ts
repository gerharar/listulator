import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Task 71.1 (M-007): the three halftone masks of the window heads, held to the design system (version `1798285540-e91f`) byte for byte. */
const RAMPS = join(import.meta.dirname, 'art/moebius-heads')

const SHA256: Record<string, string> = {
  'halftone-ramp.png': '587751ac471e31f36f16092e6d9ba648c7828322ad4435d9d430f0bc8118317d',
  'halftone-ramp-slant.png': 'e3d04e53849d72495d690b11f20d15d51e75f3b16111c9d2a405a9603d544070',
  'halftone-ramp-sun.png': 'c790c105ef28d53c79f48760306788df70de81be76afc3746946ceb83730a1ce',
}

describe('Moebius’s halftone ramps (71.1)', () => {
  it('are design’s three masks and no other', () => {
    expect(readdirSync(RAMPS).sort()).toEqual(Object.keys(SHA256).sort())
    for (const [file, hash] of Object.entries(SHA256)) expect(createHash('sha256').update(readFileSync(join(RAMPS, file))).digest('hex'), file).toBe(hash)
  })
})

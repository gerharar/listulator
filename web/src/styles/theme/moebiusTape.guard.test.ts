import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Task 71.2 (M-006): the tape's two masks, held to the design system (version `1798285540-e91f`) byte for byte. */
const TAPE = join(import.meta.dirname, 'art/moebius-tape')

const SHA256: Record<string, string> = {
  'tape-fill.png': 'b143260e34e04b26647b61cdc7d50c2b4565803926a8f4ac97b30176ae991dd6',
  'tape-ink.png': 'e60dc6ef84212b01dc51fe2b803677f5176ad96301ec305c7c21ea05e467153b',
}

describe('Moebius’s tape masks (71.2)', () => {
  it('are design’s two files and no other', () => {
    expect(readdirSync(TAPE).sort()).toEqual(Object.keys(SHA256).sort())
    for (const [file, hash] of Object.entries(SHA256)) expect(createHash('sha256').update(readFileSync(join(TAPE, file))).digest('hex'), file).toBe(hash)
  })
})

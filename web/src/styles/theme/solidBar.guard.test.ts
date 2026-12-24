import { describe, expect, it } from 'vitest'
import { declarations, read } from './cssGuard.js'

/**
 * Quantum's progress bar is one solid bar (H-053): a track and a fill element, no mask cutting cells, no cell tokens. The e2e spec reads the pixels (`progress-bar.spec.ts`); this reads
 * the stylesheet, so a rule that brings the cells back fails here by name.
 */
const FILE = 'components/quantum/MeterBar/MeterBar.css'
const of = (selector: string): Record<string, string> =>
  Object.fromEntries(
    declarations(read(FILE))
      .filter((d) => d.selector === selector)
      .map((d) => [d.property, d.value]),
  )

describe('the Quantum progress bar (H-053)', () => {
  it('is 178 by 14 in a row and 318 by 18 in the header, from the tokens', () => {
    expect(of('.q-meter')).toMatchObject({ width: 'var(--meter-w)', height: 'var(--cell-h)' })
    expect(of('.q-meter.lg')).toMatchObject({ width: 'var(--meter-w-lg)', height: 'var(--cell-h-lg)' })
  })

  it('cuts no cells: no mask, no cell size, no pitch, no step count', () => {
    expect(read(FILE)).not.toMatch(/mask|--pitch|--n\b|--f\b|--w\b|cell-w|cell-cap/)
  })

  it('fills the exact share, at least 3px once started and leaving 3px empty until done, from accentDeep to accent', () => {
    expect(of('.q-meter-fill')).toMatchObject({
      width: 'clamp(3px, calc(var(--p) * 1%), calc(100% - 3px))',
      background: 'linear-gradient(90deg, var(--c-meter-start), var(--c-meter-filled))',
    })
  })

  it('is the gold ramp, over the whole bar, when finished', () => {
    expect(of('.q-meter.full')).toMatchObject({ background: 'var(--c-meter-complete)' })
  })
})

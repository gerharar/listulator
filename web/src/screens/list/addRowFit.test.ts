import { describe, expect, it } from 'vitest'
import { chooseAddRowFit, TITLE_LEAST } from './addRowFit.js'

/** D74.3 (the eX-Zed canvas, 2026-12-02): the add row is one line while Title keeps 240px, else two. */
describe('chooseAddRowFit', () => {
  it('is one line while Title keeps at least 240px', () => {
    expect(TITLE_LEAST).toBe(240)
    expect(chooseAddRowFit((fit) => fit === 'one')).toBe('one')
  })

  it('puts Title on a line of its own when one line does not keep it 240px, and asks nothing more', () => {
    const asked: string[] = []
    expect(
      chooseAddRowFit((fit) => {
        asked.push(fit)
        return false
      }),
    ).toBe('two')
    expect(asked).toEqual(['one'])
  })
})

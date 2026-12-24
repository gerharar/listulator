// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { OverlayManagerProvider } from '../overlay/OverlayManagerContext.js'
import { MeterBar } from './MeterBar.js'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function bar(done: number, total: number, props: { big?: boolean; short?: boolean } = {}): HTMLElement {
  const { container } = render(
    <OverlayManagerProvider>
      <MeterBar done={done} total={total} {...props} />
    </OverlayManagerProvider>,
  )
  return container.querySelector<HTMLElement>('.q-meter')!
}

describe('the bar is one solid bar (H-053)', () => {
  it('is a track with one fill element, sized from the exact share and, for eX-Zed, from the 2px fill', () => {
    const el = bar(16, 38)

    expect(el.querySelectorAll('.q-meter-fill')).toHaveLength(1)
    expect(Number(el.style.getPropertyValue('--p'))).toBeCloseTo(42.1053, 4)
    // 16 of 38 of 160 is 67.4: the nearest even pixel is 68.
    expect(el.style.getPropertyValue('--fill')).toBe('68px')
  })

  it('takes eX-Zed’s fill from its own widths: 80 short, 160 in a row, 320 in the header', () => {
    expect(bar(1, 2, { short: true }).style.getPropertyValue('--fill')).toBe('40px')
    cleanup()
    expect(bar(1, 2).style.getPropertyValue('--fill')).toBe('80px')
    cleanup()
    expect(bar(1, 2, { big: true }).style.getPropertyValue('--fill')).toBe('160px')
  })

  it('has no fill element when nothing is done, and on an empty list', () => {
    const el = bar(0, 12)

    expect(el.classList.contains('none')).toBe(true)
    expect(el.querySelector('.q-meter-fill')).toBeNull()
    cleanup()
    expect(bar(0, 0).querySelector('.q-meter-fill')).toBeNull()
  })

  it('is finished, with no fill element, only when every item is done', () => {
    const el = bar(12, 12)

    expect(el.classList.contains('full')).toBe(true)
    expect(el.querySelector('.q-meter-fill')).toBeNull()
  })

  it('is the same markup at every screen scale: no cell or pitch from the device pixel ratio', () => {
    vi.stubGlobal('devicePixelRatio', 1)
    const at1 = bar(8, 20).outerHTML
    cleanup()
    vi.stubGlobal('devicePixelRatio', 1.25)
    const at125 = bar(8, 20).outerHTML

    expect(at125).toBe(at1)
    expect(at1).not.toContain('--pitch')
    expect(at1).not.toContain('--w:')
  })
})

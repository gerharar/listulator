// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { PreferencesStore } from '../../../lib/preferences/store.js'
import { Tape } from '../Tape/Tape.js'
import { MoebiusOptionsProvider, useMoebiusOptions } from './MoebiusOptions.js'

afterEach(cleanup)

const classes = () => [...document.documentElement.classList].sort()

function Switches() {
  const { set } = useMoebiusOptions()
  return (
    <>
      <button type="button" onClick={() => set('dashed', true)}>dashed</button>
      <button type="button" onClick={() => set('tape', false)}>no tape</button>
      <button type="button" onClick={() => set('fill', 'slant')}>slant</button>
      <button type="button" onClick={() => set('fill', 'sun')}>sun</button>
      <button type="button" onClick={() => set('fill', 'straight')}>straight</button>
      <Tape seed={3} />
    </>
  )
}

const store = () => ({ get: vi.fn(async () => undefined), set: vi.fn(async () => {}) }) satisfies PreferencesStore

describe('Moebius’s options on the page (72.1)', () => {
  it('writes the dashed look and the ramp’s shape as classes on <html>, at once, and remembers them', () => {
    const kept = store()
    render(
      <MoebiusOptionsProvider initial={{ tape: true, dashed: false, fill: 'straight' }} store={kept}>
        <Switches />
      </MoebiusOptionsProvider>,
    )
    expect(classes()).toEqual([])

    fireEvent.click(screen.getByText('dashed'))
    fireEvent.click(screen.getByText('slant'))
    expect(classes()).toEqual(['mb-dashed', 'ramp-slant'])
    fireEvent.click(screen.getByText('sun'))
    expect(classes()).toEqual(['mb-dashed', 'ramp-sun'])
    fireEvent.click(screen.getByText('straight'))
    expect(classes()).toEqual(['mb-dashed'])
    expect(kept.set).toHaveBeenCalledWith('moebius.fill', 'sun')
  })

  it('starts as stored, and takes its classes away with it', () => {
    const view = render(
      <MoebiusOptionsProvider initial={{ tape: true, dashed: true, fill: 'sun' }}>
        <Switches />
      </MoebiusOptionsProvider>,
    )
    expect(classes()).toEqual(['mb-dashed', 'ramp-sun'])
    view.unmount()
    expect(classes()).toEqual([])
  })

  it('takes the tape off the corners when it is switched off', () => {
    const { container } = render(
      <MoebiusOptionsProvider initial={{ tape: true, dashed: false, fill: 'straight' }}>
        <Switches />
      </MoebiusOptionsProvider>,
    )
    expect(container.querySelector('[class*="q-tape"]')).not.toBeNull()

    fireEvent.click(screen.getByText('no tape'))
    expect(container.querySelector('[class*="q-tape"]')).toBeNull()
  })
})

// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { IconButton } from './Button.js'

afterEach(cleanup)

/** H-047 (63.3): the size classes of an icon button. `lg` is the 40 × 40 of an icon button that stands in a group with a 40px control. */
describe('IconButton sizes', () => {
  it('lg draws the 40 × 40 square: its class is lg', () => {
    render(<IconButton size="lg" label="Refresh">x</IconButton>)

    const button = screen.getByRole('button', { name: 'Refresh' })

    expect(button.classList.contains('q-icon-btn')).toBe(true)
    expect(button.classList.contains('lg')).toBe(true)
  })

  it('the default carries no size class: a window icon button is the 36 × 36 square', () => {
    render(<IconButton label="Close">x</IconButton>)

    expect([...screen.getByRole('button', { name: 'Close' }).classList]).toEqual(['q-icon-btn'])
  })

  it.each(['list', 'rail', 'row'] as const)('%s keeps its own class', (size) => {
    render(<IconButton size={size} label={size}>x</IconButton>)

    expect(screen.getByRole('button', { name: size }).classList.contains(size)).toBe(true)
  })
})

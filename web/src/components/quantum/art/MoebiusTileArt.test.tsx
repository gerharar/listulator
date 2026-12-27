// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { MoebiusTileArt } from './MoebiusTileArt.js'

afterEach(cleanup)

/** Task 71.7 (M-013): the art is a file named by the registry key, so a new category's art is a new file and nothing else. */
describe('MoebiusTileArt', () => {
  it.each(['movie', 'tv', 'animation', 'documentary', 'wrestling', 'mma', 'game', 'comic', 'book', 'music', 'youtube', 'mega'])('draws %s from the file of its name', (key) => {
    const { container } = render(<MoebiusTileArt registryKey={key} />)
    const mask = container.querySelector<HTMLElement>('.q-tile-mask')!

    expect(mask.getAttribute('aria-hidden')).toBe('true')
    expect(mask.style.getPropertyValue('--art')).toContain(`moebius-category/${key}.png`)
  })

  it.each(['podcast', 'constructor', '__proto__'])('draws nothing for %s, which has no file', (key) => {
    expect(render(<MoebiusTileArt registryKey={key} />).container.innerHTML).toBe('')
  })
})

// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_MEDIA_TYPES } from '../../../../../server/src/ingestion/mediaTypes.js'
import { CategoryArt, VaultDoorArt } from './CategoryArt.js'

/** H-059: one drawing a registry key, inline so it takes the skin's colours, and List Vault's door. */
const here = import.meta.dirname
// docs/ is a private repo that a public clone and CI do not have: the copies are compared where it is.
const design = join(here, '../../../../../docs/design/category-art')
const keys = DEFAULT_MEDIA_TYPES.map((mediaType) => mediaType.key)

afterEach(cleanup)

const drawn = (key: string) => render(<CategoryArt registryKey={key} />).container

describe('a tile’s drawing', () => {
  it.each(keys)('%s has its own, hidden from a screen reader', (key) => {
    const art = drawn(key).querySelector('.q-tile-art')!

    expect(art.getAttribute('aria-hidden')).toBe('true')
    expect(art.querySelector('svg')!.getAttribute('viewBox')).toBe('0 0 176 126')
    expect(art.querySelectorAll('svg *').length).toBeGreaterThan(0)
  })

  it('differs from every other', () => {
    expect(new Set(keys.map((key) => drawn(key).innerHTML)).size).toBe(keys.length)
  })

  it('is an empty box for a key with no file', () => {
    expect(drawn('podcast').querySelector('.q-tile-art')!.innerHTML).toBe('')
  })
})

describe('the vault door', () => {
  it('is design’s drawing', () => {
    const svg = render(<VaultDoorArt />).container.querySelector('.q-vb-art svg')!

    expect(svg.parentElement!.getAttribute('aria-hidden')).toBe('true')
    expect(svg.querySelectorAll('*').length).toBeGreaterThan(20)
  })
})

describe('the drawings as the app draws them', () => {
  /** Every element with its attributes, in order: what a browser makes of the file against what the component made. */
  const shape = (root: Element): string[] =>
    [root, ...root.querySelectorAll('*')].map((element) =>
      [element.localName, ...[...element.attributes].filter((a) => a.name !== 'xmlns').map((a) => `${a.name}=${a.value}`).sort()].join(' '),
    )
  const file = (name: string) => new DOMParser().parseFromString(readFileSync(join(here, name), 'utf8'), 'image/svg+xml').documentElement

  it.each(keys)('%s: nothing of the file is lost', (key) => {
    expect(shape(drawn(key).querySelector('svg')!)).toEqual(shape(file(`category/${key}.svg`)))
  })

  it('the door: nothing of the file is lost', () => {
    expect(shape(render(<VaultDoorArt />).container.querySelector('svg')!)).toEqual(shape(file('vault.svg')))
  })
})

describe.runIf(existsSync(design))('the app’s copies', () => {
  it('are design’s files, byte for byte, and no others', () => {
    const files = readdirSync(design).filter((name) => name.endsWith('.svg'))
    const copy = (name: string) => join(here, name === 'vault.svg' ? name : `category/${name}`)

    expect([...readdirSync(join(here, 'category')), 'vault.svg'].sort()).toEqual(files.sort())
    for (const name of files) expect(readFileSync(copy(name), 'utf8'), name).toBe(readFileSync(join(design, name), 'utf8'))
  })
})

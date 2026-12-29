import { describe, expect, it } from 'vitest'
import { newFromSource } from './newFromSource.js'

const titled = (...titles: string[]) => titles.map((title) => ({ title }))
const gone = (...titles: string[]) => titles.map((title) => ({ titleKey: title.toLowerCase(), externalRef: null }))
const TV = 'show:1'

describe('what a check calls new (H-062, 72.4i)', () => {
  it('matches by the item id where there is one, else by title, against what is there and what was deleted', () => {
    const found = newFromSource(
      [{ title: 'Renamed', externalRef: 'movie:1' }, { title: 'Here' }, { title: 'Gone' }, { title: 'Fresh' }],
      [{ title: 'Old name', externalRef: 'movie:1' }, { title: ' HERE ' }],
      gone('Gone'),
      'person:2',
    )

    expect(found).toEqual(titled('Fresh'))
  })

  it('knows a retitled TV episode by its code', () => {
    const found = newFromSource(titled('S01E05 The Real Name', 'S01E06 Another', 'S02E05 Episode 5'), titled('S01E05 Episode 5'), gone('S01E06 Episode 6'), TV)

    expect(found).toEqual(titled('S02E05 Episode 5'))
  })

  it('knows an episode with no name of its own by the same code', () => {
    expect(newFromSource(titled('S01E05 Named at last'), titled('S01E05'), [], TV)).toEqual([])
  })

  it('reads no episode codes outside a TV list', () => {
    const upstream = titled('S01E05 A different thing')

    expect(newFromSource(upstream, titled('S01E05 A thing'), [], 'canonical:lists/tv/x.yaml')).toEqual(upstream)
  })
})

import { describe, expect, it } from 'vitest'
import { declared, escapeRegExp } from './cssGuard.js'

describe('escapeRegExp', () => {
  it('matches only the text it was given, backslash included', () => {
    for (const text of ['.q-a > *', 'a|b', '[x] (y) {z}', '^$+?', String.raw`a\.b`, String.raw`\\`]) {
      expect(new RegExp(`^${escapeRegExp(text)}$`).test(text)).toBe(true)
    }
    expect(new RegExp(escapeRegExp('a.b')).test('axb')).toBe(false)
    expect(new RegExp(escapeRegExp(String.raw`a\.b`)).test('a.b')).toBe(false)
  })

  it('lets declared() find a rule whose selector holds a star', () => {
    expect(declared('.q-t > * { display: none; }', '.q-t > *', 'display')).toBe('none')
  })
})

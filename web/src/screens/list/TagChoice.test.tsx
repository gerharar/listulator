// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { setActiveLanguage } from '../../locale/index.js'
import { TagChoice } from './TagChoice.js'
import type { TagField } from './tagFields.js'

afterEach(() => {
  cleanup()
  setActiveLanguage('en')
})

const field: Extract<TagField, { kind: 'choice' }> = {
  kind: 'choice',
  label: 'Type',
  values: [{ tag: 'Album', label: 'Album' }],
  flags: [],
  keepOrder: true,
  main: { key: 'type', label: 'Type' },
  flagDefs: [],
}

/** Canvas H-027 (2026-11-06): the tag choice ends in the 6 x 5 picker triangle, not a stroked chevron. */
describe('TagChoice’s arrow', () => {
  it('is the picker triangle', () => {
    const { container } = render(<TagChoice field={field} current={{ main: 'Album', flags: [] }} onChange={vi.fn()} />)

    const triangle = container.querySelector('.q-tagchoice svg')
    expect(triangle).not.toBeNull()
    expect([triangle!.getAttribute('width'), triangle!.getAttribute('height')]).toEqual(['6', '5'])
    expect(triangle!.getAttribute('class')).toContain('q-triangle')
    expect(triangle!.querySelector('path')!.getAttribute('d')).toBe('M0 0H6L3 5Z')
  })
})

/** BL-152 / SR-119: the pick can be a tag a list file wrote; one named like an inherited object member is shown as written. */
describe('TagChoice with a hostile tag', () => {
  it.each(['__proto__', 'constructor', 'toString'])('shows %s as the pick instead of failing', (tag) => {
    const { container } = render(<TagChoice field={field} current={{ main: tag, flags: [] }} onChange={vi.fn()} />)

    // Exactly the tag: a function or object found on the way would read "function toString() { [native code] }".
    expect(container.querySelector('.q-tagchoice-value')!.textContent).toBe(tag)
  })
})

/**
 * The field's label is the facet's name in the app's language, the one the list's filter shows (the owner at Checkpoint H, 2026-12-02: in Russian, Mega's add row said "MEDIUM").
 * The facet's own label is the registry's English key; the filter translated it, the field did not.
 */
describe('TagChoice’s label', () => {
  const mega: Extract<TagField, { kind: 'choice' }> = { ...field, label: 'Medium', values: [{ tag: 'movie', label: 'Movie' }], keepOrder: false, main: { key: 'type', label: 'Medium' } }

  it.each([
    ['ru', 'Medium', 'Категория'],
    ['ru', 'Type', 'Тип'],
    ['de', 'Medium', 'Medium'],
    ['de', 'Type', 'Typ'],
    ['en', 'Medium', 'Category'],
    ['en', 'Type', 'Type'],
  ] as const)('%s: the %s field says "%s", as the filter does', (language, facet, name) => {
    setActiveLanguage(language)
    const { container } = render(<TagChoice field={facet === 'Medium' ? mega : field} current={{ main: null, flags: [] }} onChange={vi.fn()} />)

    expect(container.querySelector('.q-kicker')!.textContent).toBe(name)
    expect(container.querySelector('.q-tagchoice')!.getAttribute('aria-label')).toContain(name)
    fireEvent.click(container.querySelector('.q-tagchoice')!)
    expect(screen.getByRole('listbox').getAttribute('aria-label')).toBe(name)
  })
})

import { describe, expect, it } from 'vitest'
import { titleLead, titleTail } from './titleTail.js'

describe('titleLead and titleTail (BL-250): the last word travels with the chip', () => {
  it('splits a title after its last space, and the two put the title back together', () => {
    expect(titleLead('Watchmen comic book series')).toBe('Watchmen comic book ')
    expect(titleTail('Watchmen comic book series')).toBe('series')
    expect(titleLead('Watchmen comic book series') + titleTail('Watchmen comic book series')).toBe('Watchmen comic book series')
  })

  it('takes a one-word title whole as the tail', () => {
    expect(titleLead('Watchmen')).toBe('')
    expect(titleTail('Watchmen')).toBe('Watchmen')
  })

  it('keeps punctuation with the last word and reads an empty title as nothing', () => {
    expect(titleTail('Part one (DC; release order)')).toBe('order)')
    expect(titleLead('')).toBe('')
    expect(titleTail('')).toBe('')
  })

  it('leaves the words of a title with a double space as they were', () => {
    const title = 'Two  spaces here'
    expect(titleLead(title) + titleTail(title)).toBe(title)
  })
})

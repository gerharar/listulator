import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { generateListsIndex, listTime } from './generateListsIndex.js'

// Distinct defaults, so a test can tell which category's default a list was given.
const DEFAULTS = new Map([
  ['movie', 100],
  ['mega', 150],
  ['book', 200],
])

describe('generateListsIndex', () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'listulator-index-'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  function write(relativePath: string, contents: string): void {
    const full = join(dir, relativePath)
    mkdirSync(join(full, '..'), { recursive: true })
    writeFileSync(full, contents)
  }

  it('scans nested category folders and returns a sorted, flat manifest', () => {
    write('mega/mcu.yaml', 'title: MCU\ncategory: mega\nitems:\n  - { title: Iron Man }\n')
    write('book/lotr.yaml', 'title: LOTR\ncategory: book\nitems:\n  - { title: Fellowship }\n')

    const entries = generateListsIndex(dir, DEFAULTS)

    expect(entries).toEqual([
      { path: 'lists/book/lotr.yaml', title: 'LOTR', category: 'book', itemCount: 1, totalMinutes: 200, minutesEstimated: true },
      { path: 'lists/mega/mcu.yaml', title: 'MCU', category: 'mega', itemCount: 1, totalMinutes: 150, minutesEstimated: true },
    ])
  })

  it('records how many items each list has, so the app can show it without fetching the file', () => {
    write('book/lotr.yaml', 'title: LOTR\ncategory: book\nitems:\n  - { title: A }\n  - { title: B }\n  - { title: C }\n')
    write('book/short.yaml', 'title: Short\ncategory: book\nitems:\n  - { title: A }\n')

    expect(generateListsIndex(dir, DEFAULTS).map((entry) => [entry.title, entry.itemCount])).toEqual([
      ['LOTR', 3],
      ['Short', 1],
    ])
  })

  it('includes description and status when the YAML sets them, omits them when it does not', () => {
    write(
      'mega/mcu.yaml',
      'title: MCU\ndescription: Every film, in release order.\ncategory: mega\nstatus: complete\nitems:\n  - { title: Iron Man }\n',
    )
    write('book/lotr.yaml', 'title: LOTR\ncategory: book\nitems:\n  - { title: Fellowship }\n')

    const entries = generateListsIndex(dir, DEFAULTS)

    expect(entries).toEqual([
      { path: 'lists/book/lotr.yaml', title: 'LOTR', category: 'book', itemCount: 1, totalMinutes: 200, minutesEstimated: true },
      {
        path: 'lists/mega/mcu.yaml',
        title: 'MCU',
        category: 'mega',
        itemCount: 1,
        totalMinutes: 150,
        minutesEstimated: true,
        description: 'Every film, in release order.',
        status: 'complete',
      },
    ])
  })

  it('ignores non-YAML files', () => {
    write('mega/mcu.yaml', 'title: MCU\ncategory: mega\nitems:\n  - { title: Iron Man }\n')
    write('README.md', '# not a list')

    expect(generateListsIndex(dir, DEFAULTS)).toHaveLength(1)
  })

  it('fails loudly, naming the offending file, rather than writing a partial manifest', () => {
    write('mega/good.yaml', 'title: Good\ncategory: mega\nitems:\n  - { title: A }\n')
    write('mega/bad.yaml', 'title: Bad\ncategory: not-a-real-category\nitems:\n  - { title: A }\n')

    expect(() => generateListsIndex(dir, DEFAULTS)).toThrow(/bad\.yaml/)
  })

  it('says what is wrong in the file and where, not just a code', () => {
    write('mega/bad.yaml', 'title: X\ncategory: mega\nitems:\n  - { title: Mastermind, note: hi }\n')

    expect(() => generateListsIndex(dir, DEFAULTS)).toThrow(
      'lists/mega/bad.yaml: failed to parse: list.fileInvalid: item 1 ("Mastermind"): unknown field "note" (allowed: title, year, minutes, group, tags, notes); did you mean "notes"?',
    )
  })

  describe('the same checks as the pre-commit validator (BL-035, BL-036)', () => {
    it('refuses a list with no items, as the app’s own import does, and names the file', () => {
      write('movie/empty.yaml', 'title: Empty\ncategory: movie\nitems: []\n')

      expect(() => generateListsIndex(dir, DEFAULTS)).toThrow(/lists\/movie\/empty\.yaml: .*no "items"/s)
    })

    it('refuses a platform code outside config/platforms.csv in a Games list, naming today’s code', () => {
      write('game/old.yaml', 'title: Old\ncategory: game\nitems:\n  - { title: Doom, tags: [PC] }\n')

      expect(() => generateListsIndex(dir, new Map([['game', 120]]), new Set(['game']))).toThrow(/lists\/game\/old\.yaml: .*Doom.*PC \(now WIN\)/s)
    })

    it('leaves a category that is not a platform category alone', () => {
      write('mega/a.yaml', 'title: A\ncategory: mega\nitems:\n  - { title: A, tags: [game, PC] }\n')

      expect(generateListsIndex(dir, DEFAULTS, new Set(['game']))).toHaveLength(1)
    })

    it('reports every bad file in one message, not only the first', () => {
      write('movie/a-empty.yaml', 'title: A\ncategory: movie\nitems: []\n')
      write('movie/b-unknown.yaml', 'title: B\ncategory: not-a-real-category\nitems:\n  - { title: A }\n')
      write('movie/c-good.yaml', 'title: C\ncategory: movie\nitems:\n  - { title: A }\n')

      let message = ''
      try {
        generateListsIndex(dir, DEFAULTS)
      } catch (error) {
        message = error instanceof Error ? error.message : String(error)
      }

      expect(message).toContain('a-empty.yaml')
      expect(message).toContain('b-unknown.yaml')
      expect(message).not.toContain('c-good.yaml')
    })
  })

  describe('time', () => {
    const timeOf = (): { totalMinutes?: number; minutesEstimated?: boolean } | undefined => {
      const [entry] = generateListsIndex(dir, DEFAULTS)

      return entry
    }

    it('sums the minutes of the items and does not flag a list whose runtimes are all known', () => {
      write('movie/a.yaml', 'title: A\ncategory: movie\nitems:\n  - { title: One, minutes: 90 }\n  - { title: Two, minutes: 45 }\n')

      expect(timeOf()).toMatchObject({ totalMinutes: 135, minutesEstimated: false })
    })

    it("counts the category's default for an item without minutes, and flags the list", () => {
      write('movie/a.yaml', 'title: A\ncategory: movie\nitems:\n  - { title: One, minutes: 90 }\n  - { title: Two }\n')

      expect(timeOf()).toMatchObject({ totalMinutes: 190, minutesEstimated: true })
    })

    it('gives Mega its own default, not another category\'s', () => {
      write('mega/a.yaml', 'title: A\ncategory: mega\nitems:\n  - { title: One }\n  - { title: Two }\n')

      expect(timeOf()).toMatchObject({ totalMinutes: 300, minutesEstimated: true })
    })

    it('counts a runtime the app would refuse as missing, the same rule as when the list is added', () => {
      // The parser refuses these in a file, so the rule is tested on the helper the generator uses.
      expect(listTime([{ minutes: 0 }, { minutes: 100_000 }, { minutes: 1.5 }], 10)).toEqual({
        totalMinutes: 30,
        minutesEstimated: true,
      })
    })

    it('is zero and not flagged for no items (the generator itself refuses such a list, BL-035)', () => {
      expect(listTime([], 10)).toEqual({ totalMinutes: 0, minutesEstimated: false })
    })
  })
})

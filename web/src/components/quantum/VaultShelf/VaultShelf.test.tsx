// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { LibraryEntry } from '../../../../../server/src/ingestion/customLists.js'
import { api, type MediaType } from '../../../lib/api.js'
import { LayerStackProvider, useLayerStack } from '../layerStack/LayerStackContext.js'
import { VaultShelf } from './VaultShelf.js'
import { en } from '../../../locale/en.js'

vi.mock('../../../lib/api.js', () => ({ api: { libraryUntracked: vi.fn(), library: vi.fn(), createFromSource: vi.fn(), lists: vi.fn(), updateList: vi.fn() } }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function type(key: string, label: string): MediaType {
  return { key, label, sortOrder: 10, defaultDurationMinutes: 30, searchAvailable: true, previewable: true }
}

const TYPES = ['movie', 'tv', 'game', 'book', 'music', 'comic', 'wrestling', 'mma'].map((key) => type(key, key === 'tv' ? 'TV Shows' : key[0]!.toUpperCase() + key.slice(1)))

const entries = (categories: string[], per = 2): LibraryEntry[] =>
  categories.flatMap((category) =>
    Array.from({ length: per }, (_, n): LibraryEntry => ({ externalRef: `canonical:lists/${category}/${n}.yaml`, title: `${category} list ${n}`, category, itemCount: 5 + n })),
  )

function StackReader() {
  const { stack } = useLayerStack()

  return <span data-testid="stack">{stack.map((layer) => `${layer.kind}:${layer.content}`).join(',')}</span>
}

function mount(answer: { entries: LibraryEntry[]; reachable: boolean } | Error, random = () => 0.3, sample = true) {
  if (answer instanceof Error) vi.mocked(api.libraryUntracked).mockRejectedValue(answer)
  else vi.mocked(api.libraryUntracked).mockResolvedValue(answer)
  const view = render(
    <LayerStackProvider home={{ id: 'home', kind: 'home', tabLabel: 'My Lists', content: '/' }}>
      <VaultShelf mediaTypes={TYPES} random={random} sample={sample} />
      <StackReader />
    </LayerStackProvider>,
  )

  return view
}

const cards = () => [...document.querySelectorAll('.q-vault-card')] as HTMLElement[]

describe('VaultShelf', () => {
  it('has its label and its line, and no cards until the library has answered', () => {
    mount({ entries: entries(['movie']), reachable: true })

    expect(screen.getByText(en.quantum.vaultShelf.label)).toBeTruthy()
    expect(screen.getByText(en.quantum.vaultShelf.line)).toBeTruthy()
    expect(cards()).toHaveLength(0)
  })

  it('shows three cards, each from a different category, with the category and the number of items', async () => {
    mount({ entries: entries(['movie', 'tv', 'game', 'book', 'music', 'comic', 'wrestling', 'mma']), reachable: true })

    await waitFor(() => expect(cards()).toHaveLength(3))
    const kinds = cards().map((card) => card.querySelector('.q-vault-meta')!.textContent!.split(' · ')[0])
    expect(new Set(kinds).size).toBe(3)
    for (const card of cards()) expect(card.querySelector('.q-vault-meta')!.textContent).toMatch(/ · \d+ items$/)
  })

  it('names the category as the app does, and says "1 item" for one', async () => {
    mount({ entries: [{ externalRef: 'canonical:lists/tv/a.yaml', title: 'A Show', category: 'tv', itemCount: 1 }], reachable: true })

    await waitFor(() => expect(cards()).toHaveLength(1))
    expect(cards()[0]!.querySelector('.q-vault-title')!.textContent).toBe('A Show')
    expect(cards()[0]!.querySelector('.q-vault-meta')!.textContent).toBe('TV Series · 1 item')
  })

  it('shows a card for each category when the library has fewer than three', async () => {
    mount({ entries: entries(['movie', 'tv']), reachable: true })

    await waitFor(() => expect(cards()).toHaveLength(2))
  })

  it('keeps the same three while the screen stays open, whatever the random source would now say', async () => {
    let calls = 0
    const view = mount({ entries: entries(['movie', 'tv', 'game', 'book', 'music', 'comic', 'wrestling', 'mma']), reachable: true }, () => (calls += 1) / 1000 + 0.1)
    await waitFor(() => expect(cards()).toHaveLength(3))
    const before = cards().map((card) => card.textContent)

    view.rerender(
      <LayerStackProvider home={{ id: 'home', kind: 'home', tabLabel: 'My Lists', content: '/' }}>
        <VaultShelf mediaTypes={TYPES} random={() => 0.99} sample />
        <StackReader />
      </LayerStackProvider>,
    )

    expect(cards().map((card) => card.textContent)).toEqual(before)
  })

  it('opens the existing Preview of the list and adds nothing', async () => {
    mount({ entries: [{ externalRef: 'canonical:lists/movie/bond.yaml', title: 'James Bond', category: 'movie', itemCount: 25 }], reachable: true })
    await waitFor(() => expect(cards()).toHaveLength(1))

    fireEvent.click(cards()[0]!)

    expect(screen.getByTestId('stack').textContent).toContain(
      'preview:/lists/preview?mediaType=movie&externalRef=canonical%3Alists%2Fmovie%2Fbond.yaml&title=James+Bond',
    )
    expect(api.createFromSource).not.toHaveBeenCalled()
  })

  it('says it needs an internet connection when the library cannot be reached, and shows no cards', async () => {
    mount({ entries: [], reachable: false })

    expect(await screen.findByText('List Vault needs an internet connection to show its lists.')).toBeTruthy()
    expect(screen.getByText(en.quantum.vaultShelf.label)).toBeTruthy()
    expect(cards()).toHaveLength(0)
  })

  it('says why Try A Sample List is disabled while the library cannot be reached: it needs an internet connection (design, H-018)', async () => {
    mount({ entries: [], reachable: false })
    await screen.findByText('List Vault needs an internet connection to show its lists.')

    const sample = screen.getByRole('button', { name: 'Try A Sample List' })

    expect(sample.hasAttribute('disabled')).toBe(true)
    expect(sample.getAttribute('aria-description')).toBe('Needs an internet connection')
  })

  it('gives Try A Sample List no such reason while the library is reachable, or still loading', async () => {
    mount({ entries: entries(['movie']), reachable: true })
    expect(screen.getByRole('button', { name: 'Try A Sample List' }).hasAttribute('aria-description')).toBe(false)
    await waitFor(() => expect(cards()).toHaveLength(1))

    expect(screen.getByRole('button', { name: 'Try A Sample List' }).hasAttribute('aria-description')).toBe(false)
  })

  it('says the same when asking the library fails', async () => {
    mount(new Error('offline'))

    expect(await screen.findByText('List Vault needs an internet connection to show its lists.')).toBeTruthy()
  })

  it('keeps Browse List Vault, with no cards, when the library is reachable but every list is already tracked (H-020)', async () => {
    mount({ entries: [], reachable: true })

    await waitFor(() => expect(vi.mocked(api.libraryUntracked)).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Try A Sample List' }).hasAttribute('disabled')).toBe(true))
    expect(screen.getByRole('button', { name: 'Browse List Vault' }).hasAttribute('disabled')).toBe(false)
    expect(cards()).toHaveLength(0)
  })
})

/** H-033 (designed 2026-11-23): the shelf is a section of its own under the tiles: a heading, the description, the buttons on a lane of their own, a caption over the cards. */
describe('VaultShelf as a section of its own (H-033)', () => {
  const section = () => document.querySelector('.q-vault')!
  const caption = () => document.querySelector('.q-vault-caption')
  const follows = (first: Element, second: Element) => Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)

  it('is a region named by its heading, an h2 reading "List Vault", above the description', () => {
    mount({ entries: entries(['movie']), reachable: true })

    const heading = screen.getByRole('heading', { level: 2, name: en.quantum.vaultShelf.label })
    expect(screen.getByRole('region', { name: en.quantum.vaultShelf.label })).toBe(section())
    expect(follows(heading, screen.getByText(en.quantum.vaultShelf.line))).toBe(true)
  })

  it('puts the buttons on a lane of their own after the description, with nothing else on it', () => {
    mount({ entries: entries(['movie']), reachable: true })

    const lane = document.querySelector('.q-vault-actions')!
    expect(lane.parentElement).toBe(section())
    expect(lane.previousElementSibling).toBe(screen.getByText(en.quantum.vaultShelf.line))
    expect([...lane.children].map((child) => child.textContent)).toEqual([en.quantum.vaultShelf.browse, en.quantum.vaultShelf.trySample])
    expect(document.querySelector('.q-vault-head')).toBeNull()
  })

  it('shows the caption between the lane and the cards, once the cards are there', async () => {
    mount({ entries: entries(['movie', 'tv', 'game']), reachable: true })
    expect(caption()).toBeNull()

    await waitFor(() => expect(cards()).toHaveLength(3))

    expect(caption()!.textContent).toBe(en.quantum.vaultShelf.samplesCaption)
    expect(caption()!.previousElementSibling).toBe(document.querySelector('.q-vault-actions'))
    expect(caption()!.nextElementSibling).toBe(document.querySelector('.q-vault-cards'))
  })

  it('shows no caption offline, or when the library has no list to show', async () => {
    mount({ entries: [], reachable: false })
    await screen.findByText(en.quantum.vaultShelf.offline)
    expect(caption()).toBeNull()

    cleanup()
    mount({ entries: [], reachable: true })
    await waitFor(() => expect(vi.mocked(api.libraryUntracked)).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Try A Sample List' }).hasAttribute('disabled')).toBe(true))
    expect(caption()).toBeNull()
  })

  it('keeps the sample-failed sentence under the lane', async () => {
    vi.mocked(api.lists).mockResolvedValue([])
    vi.mocked(api.createFromSource).mockRejectedValue(new Error('network'))
    mount({ entries: entries(['movie']), reachable: true })
    await waitFor(() => expect((screen.getByRole('button', { name: 'Try A Sample List' }) as HTMLButtonElement).disabled).toBe(false))

    fireEvent.click(screen.getByRole('button', { name: 'Try A Sample List' }))

    const failed = await screen.findByRole('alert')
    expect(failed.previousElementSibling).toBe(document.querySelector('.q-vault-actions'))
  })

  it('has the caption on New List too, where there is no sample button', async () => {
    mount({ entries: entries(['movie']), reachable: true }, () => 0.3, false)

    await waitFor(() => expect(cards()).toHaveLength(1))
    expect(caption()!.textContent).toBe(en.quantum.vaultShelf.samplesCaption)
  })
})

describe('VaultShelf without the sample button (New List, 34.3)', () => {
  it('has its label, its line and its cards, and no Try A Sample List', async () => {
    mount({ entries: entries(['movie', 'tv', 'game', 'book']), reachable: true }, () => 0.3, false)

    await waitFor(() => expect(cards()).toHaveLength(3))
    expect(screen.getByText(en.quantum.vaultShelf.label)).toBeTruthy()
    expect(screen.getByText(en.quantum.vaultShelf.line)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try A Sample List' })).toBeNull()
  })

  it('still opens the Preview of a card and adds nothing', async () => {
    mount({ entries: entries(['movie']), reachable: true }, () => 0.3, false)
    await waitFor(() => expect(cards()).toHaveLength(1))

    fireEvent.click(cards()[0]!)

    expect(screen.getByTestId('stack').textContent).toContain('preview:')
    expect(api.createFromSource).not.toHaveBeenCalled()
  })

  it('says it needs a connection when the library cannot be reached, with no button either', async () => {
    mount({ entries: [], reachable: false }, () => 0.3, false)

    await screen.findByText('List Vault needs an internet connection to show its lists.')
    expect(screen.queryByRole('button', { name: 'Try A Sample List' })).toBeNull()
  })
})

describe('Try A Sample List (33.8)', () => {
  const MCU: LibraryEntry = { externalRef: 'canonical:lists/mega/mcu-extended.yaml', title: 'Marvel Cinematic Universe', category: 'mega', itemCount: 559 }
  const OTHER: LibraryEntry = { externalRef: 'canonical:lists/tv/other.yaml', title: 'Other', category: 'tv', itemCount: 5 }
  const button = () => screen.getByRole('button', { name: 'Try A Sample List' }) as HTMLButtonElement

  async function ready(entriesGiven: LibraryEntry[] = [MCU, OTHER]) {
    vi.mocked(api.lists).mockResolvedValue([])
    vi.mocked(api.createFromSource).mockResolvedValue({ id: 'sample-1', title: MCU.title } as never)
    vi.mocked(api.updateList).mockResolvedValue({ id: 'sample-1', isSample: true } as never)
    mount({ entries: entriesGiven, reachable: true })
    await waitFor(() => expect(button().disabled).toBe(false))
  }

  it('is a secondary button next to the label and the line, and does nothing by itself', async () => {
    await ready()

    expect(button().classList.contains('quiet') || button().classList.contains('q-btn')).toBe(true)
    expect(api.createFromSource).not.toHaveBeenCalled()
  })

  it('adds the list the config names, marks it a sample, and opens it with Home under it', async () => {
    await ready()

    fireEvent.click(button())

    await waitFor(() => expect(screen.getByTestId('stack').textContent).toBe('home:/,list:/lists/sample-1'))
    expect(api.createFromSource).toHaveBeenCalledWith({ mediaType: 'mega', externalRef: 'canonical:lists/mega/mcu-extended.yaml', title: 'Marvel Cinematic Universe' })
    expect(api.updateList).toHaveBeenCalledWith('sample-1', { isSample: true })
  })

  it('takes a random list when the configured one is not in the library', async () => {
    await ready([OTHER])
    vi.mocked(api.createFromSource).mockResolvedValue({ id: 'other-1', title: 'Other' } as never)

    fireEvent.click(button())

    await waitFor(() => expect(api.createFromSource).toHaveBeenCalledWith(expect.objectContaining({ externalRef: OTHER.externalRef })))
  })

  it('opens the sample that already exists instead of adding another', async () => {
    await ready()
    vi.mocked(api.lists).mockResolvedValue([{ id: 'have-1', isSample: true } as never, { id: 'mine', isSample: false } as never])

    fireEvent.click(button())

    await waitFor(() => expect(screen.getByTestId('stack').textContent).toBe('home:/,list:/lists/have-1'))
    expect(api.createFromSource).not.toHaveBeenCalled()
  })

  it('is disabled with the line when List Vault cannot be reached', async () => {
    vi.mocked(api.libraryUntracked).mockResolvedValue({ entries: [], reachable: false })
    mount({ entries: [], reachable: false })

    expect(await screen.findByText('List Vault needs an internet connection to show its lists.')).toBeTruthy()
    expect(button().disabled).toBe(true)
  })

  it('says it failed, stays where it is, and can be pressed again, when adding fails', async () => {
    await ready()
    vi.mocked(api.createFromSource).mockRejectedValueOnce(new Error('network'))

    fireEvent.click(button())

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByTestId('stack').textContent).toBe('home:/')
    expect(button().disabled).toBe(false)
  })

  it('keeps the list, unmarked, when only the marking fails: it opens and nothing is lost', async () => {
    await ready()
    vi.mocked(api.updateList).mockRejectedValueOnce(new Error('network'))

    fireEvent.click(button())

    await waitFor(() => expect(screen.getByTestId('stack').textContent).toBe('home:/,list:/lists/sample-1'))
  })

  it('ignores a second press while it is adding', async () => {
    await ready()
    let finish: (value: never) => void = () => {}
    vi.mocked(api.createFromSource).mockReturnValue(new Promise((resolve) => (finish = resolve as never)))

    fireEvent.click(button())
    fireEvent.click(button())
    finish({ id: 'sample-1', title: 'x' } as never)

    await waitFor(() => expect(api.createFromSource).toHaveBeenCalledTimes(1))
  })
})

describe('Browse List Vault (H-020, 36.3)', () => {
  const browse = () => screen.getByRole('button', { name: 'Browse List Vault' })

  it('is a button before Try A Sample List where that shows', async () => {
    mount({ entries: entries(['movie']), reachable: true })

    const names = screen.getAllByRole('button').map((button) => button.textContent)
    expect(names.indexOf('Browse List Vault')).toBeGreaterThanOrEqual(0)
    expect(names.indexOf('Browse List Vault')).toBeLessThan(names.indexOf('Try A Sample List'))
    await waitFor(() => expect(cards()).toHaveLength(1))
  })

  it('is there without the sample button too, on New List', async () => {
    mount({ entries: entries(['movie']), reachable: true }, () => 0.3, false)

    expect(browse()).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try A Sample List' })).toBeNull()
    await waitFor(() => expect(cards()).toHaveLength(1))
  })

  it('says what it opens', () => {
    mount({ entries: [], reachable: true })

    expect(browse().getAttribute('aria-description')).toBe(en.quantum.vaultShelf.browseTip)
  })

  it('opens the browser layer, whether or not the library has answered', () => {
    mount(new Error('offline'))

    fireEvent.click(browse())

    expect(screen.getByTestId('stack').textContent).toBe('home:/,vault:/lists/vault')
  })
})

import type { Page } from '@playwright/test'
import { categoryColumnLabel, categoryLabel, copy, setActiveLanguage } from '../../src/locale/index.js'
import { LANGUAGES, type Language } from '../../src/lib/preferences/language.js'

/**
 * The screens and held-still moments every theme is captured in. One list for all themes: a new screen is added here once and every theme
 * and skin gets it (Phase 48.0). A state may only read; the few that need a write (a toast, a drag) make a list of their own and remove it.
 */
/** The language the screens are driven in (72.2, M-015: the fit check in Russian and German): English unless `IDENTITY_LANGUAGE` says otherwise. */
const asked = process.env['IDENTITY_LANGUAGE'] || 'en'
if (!LANGUAGES.some((known) => known === asked)) throw new Error(`IDENTITY_LANGUAGE=${asked}: one of ${LANGUAGES.join(', ')}`)
export const LANGUAGE = asked as Language
setActiveLanguage(LANGUAGE)
const q = copy.quantum
const KEYS = { Movies: 'movie', Music: 'music', Games: 'game' } as const
type CategoryName = keyof typeof KEYS
/** A category's tile, asked for by its English name. */
const tileName = (category: CategoryName): RegExp => new RegExp(`^${categoryLabel({ key: KEYS[category], label: category })}`)
/** The search tab's field, whatever source it names. */
const SEARCH_FIELD = new RegExp(`^${q.search.queryLabel('\u0000').replace('\u0000', '.*')}$`)

/** What Preview and Surprise Me read from the network, answered the same every time. */
const previewItems = Array.from({ length: 12 }, (_, n) => ({ title: `Preview track ${n + 1}`, timeToConsumeMinutes: 3 + (n % 4), group: n < 6 ? 'Side A' : 'Side B' }))

/** The lists the seed makes. Their titles are the only thing the states and the Home filter need. */
export const SEED = {
  saga: 'Identity Saga',
  tunes: 'Identity Tunes',
  show: 'Identity Show',
  games: 'Identity Games',
} as const

export const SEED_YAML: Record<keyof typeof SEED, string> = {
  saga: [
    `title: ${SEED.saga}`,
    'category: movie',
    'description: A fixed list for the identity tool.',
    'items:',
    ...['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'].map(
      (name, n) => `  - { title: "Saga ${name}", minutes: ${60 + n * 15}, group: "Part ${n < 3 ? 1 : n < 6 ? 2 : 3}" }`,
    ),
    '',
  ].join('\n'),
  tunes: [`title: ${SEED.tunes}`, 'category: music', 'items:', ...['Intro', 'Verse', 'Chorus', 'Outro'].map((name, n) => `  - { title: "Track ${name}", minutes: ${3 + n} }`), ''].join('\n'),
  games: [`title: ${SEED.games}`, 'category: game', 'items:', ...['Alpha', 'Beta'].map((name) => `  - { title: "Game ${name}", minutes: 600, group: "Campaign" }`), ''].join('\n'),
  show: [`title: ${SEED.show}`, 'category: tv', 'items:', ...['Pilot', 'Second', 'Third'].map((name, n) => `  - { title: "Episode ${name}", minutes: ${40 + n}, group: "Season 1" }`), ''].join('\n'),
}

export interface IdentityState {
  id: string
  viewport?: { width: number; height: number }
  /** Leave the pointer where the setup put it (a hover, a drag); every other state parks it in the corner so nothing is hovered. */
  keepPointer?: boolean
  /** A request is meant to stay unanswered (a screen's Loading): the page is never "network idle", so that wait is skipped. */
  pending?: boolean
  /** Brings the app to the state. May return a function that undoes what it wrote. */
  setup(page: Page): Promise<(() => Promise<void>) | void>
}

const home = async (page: Page) => {
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
}

/**
 * About as the desktop app shows it at rest: up to date, Check For Updates enabled. The browser build these captures run in has no updater, and since the owner removed the
 * placeholder state (Checkpoint H, 2026-12-02) its About is the version line alone; the development checker (`?aboutUpdate=latest`, an answer after 600ms) stands in.
 */
const aboutUpToDate = async (page: Page) => {
  await page.goto('/?aboutUpdate=latest')
  await page.locator('.q-home-row').first().waitFor()
  await page.getByRole('button', { name: q.appHeader.about, exact: true }).click()
  // Off the header's About button: the check takes longer than the tooltip's half second, so its hover would be in some captures and not others.
  await page.mouse.move(0, 0)
  await page.waitForFunction(() => document.querySelector('.q-about-update-block .q-btn:not(:disabled)') !== null)
}

const openList = async (page: Page, title: string) => {
  await home(page)
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator('.q-item').first().waitFor()
}

const newList = async (page: Page, category: CategoryName) => {
  await home(page)
  await page.getByRole('button', { name: q.home.newList }).click()
  await page.locator('.q-tile', { hasText: tileName(category) }).click()
}

/** The Music search and expansion answers a Preview needs; `items=true` is answered as asked (the default `preview` state has its own routes). */
const previewRoutes = async (page: Page, answer: 'pending' | 'fail' | 'empty') => {
  await page.route('**/api/media-types/music/search**', (route) =>
    route.fulfill({ json: { sources: [{ externalRef: 'identity-1', title: 'Identity source', detail: 'Group · XX', itemCount: previewItems.length }] } }),
  )
  await page.route('**/api/media-types/music/expansion**', (route) => {
    if (!route.request().url().includes('items=true')) return route.fulfill({ json: { itemCount: previewItems.length } })
    if (answer === 'pending') return new Promise<void>(() => undefined)
    if (answer === 'fail') return route.fulfill({ status: 500, json: { message: 'List Vault took too long to answer' } })

    return route.fulfill({ json: { itemCount: 0, status: 'complete', items: [] } })
  })
}

const openPreviewOf = async (page: Page) => {
  await newList(page, 'Music')
  await page.getByLabel(SEARCH_FIELD).fill('identity')
  await page.getByRole('button', { name: q.search.searchButton, exact: true }).click()
  await page.locator('.q-result').first().click()
  await page.getByRole('button', { name: q.search.previewButton, exact: true }).first().click()
  await page.locator('.q-preview-head').waitFor()
}

/** The library List Vault answers with: three lists in three categories, so the shelf's three cards do not depend on the random pick. */
const vaultLibrary = async (page: Page) => {
  const entries = [
    { externalRef: 'canonical:lists/movie/identity-vault-1.yaml', title: 'Identity Vault Movies', category: 'movie', itemCount: 11 },
    { externalRef: 'canonical:lists/tv/identity-vault-2.yaml', title: 'Identity Vault Series', category: 'tv', itemCount: 24 },
    { externalRef: 'canonical:lists/book/identity-vault-3.yaml', title: 'Identity Vault Books', category: 'book', itemCount: 41 },
  ]
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries, reachable: true } }))
  // The shelf shuffles its picks: fixed, so a capture and a compare draw the cards in the same order (only these two states run it).
  await page.addInitScript(() => (Math.random = () => 0.1))
}

const owned = new WeakMap<Page, Set<string>>()

/** The ids of the lists a state wrote on this page: Home shows them beside the seed lists and shows no one else's. */
export const ownedIds = (page: Page): Set<string> => {
  const ids = owned.get(page) ?? new Set<string>()
  owned.set(page, ids)
  return ids
}

/** A list of its own, for the states that write; removed by the returned function. */
const ownList = async (page: Page, title: string, items: number) => {
  const rows = Array.from({ length: items }, (_, n) => `  - { title: "Own ${n + 1}", minutes: 30, group: "Own group" }`)
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: ${title}\ncategory: movie\nitems:\n${rows.join('\n')}\n` } })
  const { id } = (await made.json()) as { id: string }
  ownedIds(page).add(id)
  return { id, remove: async () => void (await page.request.delete(`/api/lists/${id}`)) }
}

/** A game list whose items carry platforms, so the list screen has a facet bar; removed by the returned function. */
const facetList = async (page: Page, title: string) => {
  const made = await (await page.request.post('/api/lists', { data: { title, mediaType: 'game' } })).json()
  const { id } = made as { id: string }
  const items = ['PS3', 'X360', 'PC', 'NDS'].map((tag, n) => ({ title: `Facet game ${n + 1}`, timeToConsumeMinutes: 60, group: 'Main', tags: [tag] }))
  await page.request.post(`/api/lists/${id}/items/import`, { data: { source: 'manual', items } })
  ownedIds(page).add(id)

  return { id, remove: async () => void (await page.request.delete(`/api/lists/${id}`)) }
}


export const STATES: readonly IdentityState[] = [
  { id: 'home', setup: home },
  {
    id: 'picker',
    setup: async (page) => {
      await home(page)
      await page.getByRole('button', { name: q.home.newList }).click()
      await page.locator('.q-tile').first().waitFor()
    },
  },
  // The List Vault section (H-033, X-014): the library answered with fixed lists (one in each of three categories, so the three cards are the same whatever the order), on New List and on the first run
  // (no lists: the list request is answered empty, and nothing is written).
  {
    id: 'picker-vault',
    setup: async (page) => {
      await vaultLibrary(page)
      await home(page)
      await page.getByRole('button', { name: q.home.newList }).click()
      await page.locator('.q-vault-card').nth(2).waitFor()
    },
  },
  {
    id: 'first-run-vault',
    setup: async (page) => {
      await vaultLibrary(page)
      await page.route('**/api/lists', (route) => (route.request().method() === 'GET' ? route.fulfill({ json: [] }) : route.abort()))
      await page.goto('/')
      await page.locator('.q-vault-card').nth(2).waitFor()
    },
  },
  { id: 'new-list-search', setup: (page) => newList(page, 'Movies') },
  {
    id: 'new-list-hand',
    setup: async (page) => {
      await newList(page, 'Movies')
      await page.getByRole('tab', { name: q.createList.handTab }).click()
    },
  },
  {
    id: 'new-list-import',
    setup: async (page) => {
      await newList(page, 'Movies')
      await page.getByRole('tab', { name: q.createList.importTab }).click()
    },
  },
  {
    // 57.10: the Import tab after a refusal: the field message with the (!) mark before the sentence, and the box ringed.
    id: 'new-list-import-refusal',
    setup: async (page) => {
      await newList(page, 'Movies')
      await page.getByRole('tab', { name: q.createList.importTab }).click()
      await page.getByLabel(q.importFile.boxLabel).fill('title: X\ncategory: board games\nitems:\n  - { title: A }\n')
      await page.getByRole('button', { name: q.importFile.import, exact: true }).click()
      await page.getByRole('alert').waitFor()
    },
  },
  {
    // 57.12k: the Import tab after a file is picked: the read-out beside [Choose File…] (NL17: 16px dim on a 24px line).
    id: 'new-list-import-readout',
    setup: async (page) => {
      await newList(page, 'Movies')
      await page.getByRole('tab', { name: q.createList.importTab }).click()
      await page.locator('.q-import input[type="file"]').setInputFiles({ name: 'drinks.yaml', mimeType: 'text/yaml', buffer: Buffer.from('title: Drinks\ncategory: movie\nitems:\n  - { title: A }\n') })
      await page.locator('.q-import-readout').waitFor()
    },
  },
  {
    // 57.12l: Games' search with no key: the key card (two fields for IGDB, Save, the link) over the search form. The page stands in for the desktop app (the card is drawn only there).
    id: 'new-list-search-nokey',
    setup: async (page) => {
      await page.route('**/api/media-types', async (route) => {
        const response = await route.fetch()
        const types = (await response.json()) as Array<{ key: string; searchAvailable: boolean; keySource?: string }>
        for (const type of types) {
          if (type.key === 'game') {
            type.searchAvailable = false
            type.keySource = 'igdb'
          }
        }
        await route.fulfill({ json: types })
      })
      await home(page)
      await page.evaluate(() => {
        Object.assign(window, {
          __TAURI_INTERNALS__: {
            invoke: async (command: string) => (command === 'plugin:store|load' ? 1 : command === 'plugin:store|get' ? [null, false] : null),
            transformCallback: () => 0,
            metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
          },
        })
      })
      await page.getByRole('button', { name: q.home.newList }).click()
      await page.locator('.q-tile', { hasText: tileName('Games') }).click()
      await page.locator('.q-keycard').waitFor()
    },
  },
  {
    // 57.12l: a search that has not answered: the progress line, no box.
    id: 'new-list-search-searching',
    pending: true,
    setup: async (page) => {
      await page.route('**/api/media-types/music/search**', () => new Promise<void>(() => undefined))
      await newList(page, 'Music')
      await page.getByLabel(SEARCH_FIELD).fill('identity')
      await page.getByRole('button', { name: q.search.searchButton, exact: true }).click()
      await page.locator('.q-search-progress').waitFor()
    },
  },
  {
    // 57.12l: a search the source refuses: the error block, capped at 800px.
    id: 'new-list-search-error',
    setup: async (page) => {
      await page.route('**/api/media-types/music/search**', (route) => route.fulfill({ status: 409, json: { code: 'search.unavailableOffline', params: { category: 'Music' } } }))
      await newList(page, 'Music')
      await page.getByLabel(SEARCH_FIELD).fill('identity')
      await page.getByRole('button', { name: q.search.searchButton, exact: true }).click()
      await page.locator('.q-error-block').waitFor()
    },
  },
  {
    // 57.12m: Music's results: the facets, the head with its dither, the rows 2px apart and the first one open (its description, provenance and actions).
    id: 'new-list-search-results',
    setup: async (page) => {
      await page.route('**/api/media-types/music/search**', (route) =>
        route.fulfill({
          json: {
            sources: [
              { externalRef: 'identity-1', title: 'Identity source one', detail: 'Group · XX', itemCount: 5, description: 'A description long enough to be read as prose in the open row, which stops at 960px: it says what the list holds, in what order, and who made it, so that the line wraps at least once at this width.' },
              { externalRef: 'identity-2', title: 'Identity source two', detail: 'Group · YY', itemCount: 7 },
              { externalRef: 'identity-3', title: 'Identity source three', detail: 'Group · ZZ', itemCount: 9 },
            ],
          },
        }),
      )
      await page.route('**/api/media-types/music/expansion**', (route) => route.fulfill({ json: { itemCount: 5 } }))
      await newList(page, 'Music')
      await page.getByLabel(SEARCH_FIELD).fill('identity')
      await page.getByRole('button', { name: q.search.searchButton, exact: true }).click()
      await page.locator('.q-result').first().click()
      await page.locator('.q-result-more').waitFor()
    },
  },
  {
    // 57.12m: results with a notice over them (the List Vault could not be reached): the strip 24px under the facets and 24px over the head.
    id: 'new-list-search-strip',
    setup: async (page) => {
      await page.route('**/api/media-types/music/search**', (route) =>
        route.fulfill({ json: { libraryUnreachable: true, sources: [{ externalRef: 'identity-1', title: 'Identity source one', detail: 'Group · XX', itemCount: 5 }, { externalRef: 'identity-2', title: 'Identity source two', detail: 'Group · YY', itemCount: 7 }] } }),
      )
      await page.route('**/api/media-types/music/expansion**', (route) => route.fulfill({ json: { itemCount: 5 } }))
      await newList(page, 'Music')
      await page.getByLabel(SEARCH_FIELD).fill('identity')
      await page.getByRole('button', { name: q.search.searchButton, exact: true }).click()
      await page.locator('.q-error-strip').waitFor()
      await page.locator('.q-result').first().waitFor()
    },
  },
  {
    // 57.12n: Music's search over a Mega group: the group's row opened (its block, its lists, [See all]), the band that closes it, and the first results under it.
    id: 'new-list-search-mega',
    setup: async (page) => {
      await page.route('**/api/media-types/music/search**', (route) =>
        route.fulfill({ json: { sources: [{ externalRef: 'identity-1', title: 'Identity source one', detail: 'Group · XX', itemCount: 5 }, { externalRef: 'identity-2', title: 'Identity source two', detail: 'Group · YY', itemCount: 7 }] } }),
      )
      await page.route('**/api/media-types/mega/search**', (route) =>
        route.fulfill({
          json: {
            sources: [
              { externalRef: 'canonical:lists/mega/identity-1.yaml', title: 'Identity saga complete', itemCount: 34, description: 'Every film, in story order' },
              { externalRef: 'canonical:lists/mega/identity-2.yaml', title: 'Identity saga animated', itemCount: 12, description: 'The animated ones' },
              { externalRef: 'canonical:lists/mega/identity-3.yaml', title: 'Identity saga extras', itemCount: 4, description: 'The rest' },
            ],
          },
        }),
      )
      await page.route('**/api/media-types/music/expansion**', (route) => route.fulfill({ json: { itemCount: 5 } }))
      await newList(page, 'Music')
      await page.getByLabel(SEARCH_FIELD).fill('identity')
      await page.getByRole('button', { name: q.search.searchButton, exact: true }).click()
      await page.locator('.q-hint').click()
      await page.locator('.q-hint-more').waitFor()
    },
  },
  {
    // 57.12n: a search with more to show: the "end of the first 20" block under the last row.
    id: 'new-list-search-stop',
    setup: async (page) => {
      await page.route('**/api/media-types/music/search**', (route) =>
        route.fulfill({ json: { hasMore: true, total: 30, sources: [{ externalRef: 'identity-1', title: 'Identity source one', detail: 'Group · XX', itemCount: 5 }, { externalRef: 'identity-2', title: 'Identity source two', detail: 'Group · YY', itemCount: 7 }] } }),
      )
      await page.route('**/api/media-types/music/expansion**', (route) => route.fulfill({ json: { itemCount: 5 } }))
      await newList(page, 'Music')
      await page.getByLabel(SEARCH_FIELD).fill('identity')
      await page.getByRole('button', { name: q.search.searchButton, exact: true }).click()
      await page.locator('.q-search-stop').waitFor()
    },
  },
  {
    // 57.12n: an open row whose source cannot be previewed: the "preview unavailable" line with its (!) mark.
    id: 'new-list-search-unavailable',
    setup: async (page) => {
      await page.route('**/api/media-types', async (route) => {
        const response = await route.fetch()
        const types = (await response.json()) as Array<{ key: string; previewable?: boolean }>
        for (const type of types) if (type.key === 'music') type.previewable = false
        await route.fulfill({ json: types })
      })
      await page.route('**/api/media-types/music/search**', (route) =>
        route.fulfill({ json: { sources: [{ externalRef: 'identity-1', title: 'Identity source one', detail: 'Group · XX', itemCount: 5 }, { externalRef: 'identity-2', title: 'Identity source two', detail: 'Group · YY', itemCount: 7 }] } }),
      )
      await page.route('**/api/media-types/music/expansion**', (route) => route.fulfill({ json: { itemCount: 5 } }))
      await newList(page, 'Music')
      await page.getByLabel(SEARCH_FIELD).fill('identity')
      await page.getByRole('button', { name: q.search.searchButton, exact: true }).click()
      await page.locator('.q-result').first().click()
      await page.locator('.q-result-more .unavailable').waitFor()
    },
  },
  {
    // 57.12j: the list screen's facet bar, a dropdown at rest: a Field (40px, 2px frame on paper, a ctl chevron).
    id: 'list-facet',
    setup: async (page) => {
      const own = await facetList(page, 'Identity Facets')
      await home(page)
      await page.locator('.q-home-row', { hasText: 'Identity Facets' }).click()
      await page.locator('.q-filterbar .q-facet-summary').first().waitFor()
      return own.remove
    },
  },
  {
    // 57.12j: the same dropdown open: lit with an acc border, its 480px popover from the button's left edge with the tail centred.
    id: 'list-facet-open',
    setup: async (page) => {
      const own = await facetList(page, 'Identity Facets')
      await home(page)
      await page.locator('.q-home-row', { hasText: 'Identity Facets' }).click()
      await page.locator('.q-filterbar .q-facet-summary').first().click()
      await page.locator('.q-pop').waitFor()
      return own.remove
    },
  },
  {
    // 57.12j: a pick made and the popover closed: the dropdown is the highlight block with the pick's name.
    id: 'list-facet-picked',
    setup: async (page) => {
      const own = await facetList(page, 'Identity Facets')
      await home(page)
      await page.locator('.q-home-row', { hasText: 'Identity Facets' }).click()
      await page.locator('.q-filterbar .q-facet-summary').first().click()
      await page.getByRole('dialog').getByRole('button', { name: 'PS3', exact: true }).click()
      await page.keyboard.press('Escape')
      await page.locator('.q-pop').waitFor({ state: 'detached' })
      return own.remove
    },
  },
  {
    id: 'vault',
    setup: async (page) => {
      await home(page)
      await page.getByRole('button', { name: q.home.newList }).click()
      await page.getByRole('button', { name: q.vaultShelf.browse }).click()
      await page.locator('.q-vb-cat').first().waitFor()
    },
  },
  {
    // 57.12c: a category picked: the column and the pane with the caption, the head row and the rows, which `vault` above (nothing picked) does not reach.
    id: 'vault-category',
    setup: async (page) => {
      await home(page)
      await page.getByRole('button', { name: q.home.newList }).click()
      await page.getByRole('button', { name: q.vaultShelf.browse }).click()
      await page.getByRole('navigation', { name: q.vaultBrowser.categoriesLabel }).getByRole('button', { name: new RegExp(`^${categoryColumnLabel({ key: 'movie', label: 'Movies' })}`) }).click()
      await page.locator('.q-vb-row').first().waitFor()
    },
  },
  {
    // 57.12c: the Vault while the library has not answered (the request never does): the door, the headline and "Loading".
    id: 'vault-loading',
    pending: true,
    setup: async (page) => {
      await page.route('**/api/library', () => new Promise<void>(() => undefined))
      await home(page)
      await page.getByRole('button', { name: q.home.newList }).click()
      await page.getByRole('button', { name: q.vaultShelf.browse }).click()
      await page.locator('.q-vb-empty-title').waitFor()
    },
  },
  {
    // 57.12c: the Vault out of reach: the door, the headline, the offline line and [Try Again].
    id: 'vault-out',
    setup: async (page) => {
      await page.route('**/api/library', (route) => route.fulfill({ json: { entries: [], reachable: false } }))
      await home(page)
      await page.getByRole('button', { name: q.home.newList }).click()
      await page.getByRole('button', { name: q.vaultShelf.browse }).click()
      await page.getByRole('button', { name: q.vaultBrowser.tryAgain }).waitFor()
    },
  },
  {
    id: 'settings',
    setup: async (page) => {
      await home(page)
      await page.getByRole('button', { name: q.appHeader.settings }).click()
    },
  },
  {
    // 57.10: a setting's (?) with its popover open: the pixel icon lit, and the popover's label and sentence in the theme's type.
    id: 'settings-help-open',
    setup: async (page) => {
      await home(page)
      await page.getByRole('button', { name: q.appHeader.settings }).click()
      await page.getByRole('button', { name: q.settings.aboutLabel(q.settings.markOpenGroups), exact: true }).click()
      await page.getByRole('dialog').waitFor()
    },
  },
  {
    id: 'about',
    setup: (page) => aboutUpToDate(page),
  },
  {
    // 57.12i: About with TMDB's notice shut: the toggle's chevron a quarter turn to the right, and no notice under the row.
    id: 'about-tmdb-shut',
    setup: async (page) => {
      await aboutUpToDate(page)
      await page.locator('.q-about-toggle').click()
      await page.locator('.q-about-toggle[aria-expanded="false"]').waitFor()
    },
  },
  {
    // 57.16 AB-busy: About's update button while the update runs, read where the development checker stops (Restarting…, which stays): busy, not disabled. The offer's notice row is in the card.
    id: 'about-update-busy',
    setup: async (page) => {
      await page.goto('/?aboutUpdate=available')
      await page.locator('.q-home-row').first().waitFor()
      await page.getByRole('button', { name: q.appHeader.about, exact: true }).click()
      const button = page.locator('.q-about-update-block .q-btn')
      await page.waitForFunction(() => document.querySelector('.q-about-update-block .q-btn:not(:disabled)') !== null)
      await button.click()
      await page.waitForFunction((words) => {
        const stack = document.querySelector('.q-about-update-block .q-btn .q-about-stack')
        return stack !== null && [...stack.children].some((variant) => variant.getAttribute('aria-hidden') !== 'true' && variant.textContent === words)
      }, q.about.restarting)
    },
  },
  { id: 'list', setup: (page) => openList(page, SEED.saga) },
  {
    // 59.0 (decided 2026-12-10, after 58.2): no state showed an empty group, so identity could not have caught the old EMPTY chip nor can it catch a later shift of the
    // empty group's trash, which sits in the trash column like a full group's. A list of its own (the Saga list is shared by the states that run beside this one) with one
    // group made empty through the API, opened after the write so the list reads it.
    id: 'list-empty-group',
    setup: async (page) => {
      const list = await ownList(page, 'Identity Empty Group', 2)
      const made = await page.request.post(`/api/lists/${list.id}/groups`, { data: { name: 'Empty group' } })
      if (!made.ok()) throw new Error(`could not add the empty group: ${made.status()}`)
      await openList(page, 'Identity Empty Group')
      await page.locator('.q-group', { hasText: 'Empty group' }).waitFor()

      return list.remove
    },
  },
  { id: 'list-2560', viewport: { width: 2560, height: 1200 }, setup: (page) => openList(page, SEED.saga) },
  { id: 'list-3440', viewport: { width: 3440, height: 1200 }, setup: (page) => openList(page, SEED.saga) },
  {
    id: 'list-more-menu',
    setup: async (page) => {
      await openList(page, SEED.saga)
      await page.getByRole('button', { name: q.list.moreMenu.kicker, exact: true }).click()
      await page.locator('.q-pop').first().waitFor()
    },
  },
  {
    id: 'tooltip',
    keepPointer: true,
    setup: async (page) => {
      await home(page)
      await page.getByRole('button', { name: q.appHeader.settings }).hover()
      await page.getByRole('tooltip').waitFor()
    },
  },
  {
    id: 'toast',
    setup: async (page) => {
      const own = await ownList(page, 'Identity Toast', 3)
      await openList(page, 'Identity Toast')
      await page.locator('.q-item', { hasText: 'Own 1' }).first().focus()
      await page.keyboard.press('Shift+ArrowDown')
      await page.locator('.q-toast').waitFor()
      return own.remove
    },
  },
  {
    id: 'preview',
    setup: async (page) => {
      await page.route('**/api/media-types/music/search**', (route) =>
        route.fulfill({ json: { sources: [{ externalRef: 'identity-1', title: 'Identity source', detail: 'Group · XX', itemCount: previewItems.length }] } }),
      )
      await page.route('**/api/media-types/music/expansion**', (route) =>
        route.fulfill({ json: route.request().url().includes('items=true') ? { itemCount: previewItems.length, status: 'complete', items: previewItems } : { itemCount: previewItems.length } }),
      )
      await newList(page, 'Music')
      await page.getByLabel(SEARCH_FIELD).fill('identity')
      await page.getByRole('button', { name: q.search.searchButton, exact: true }).click()
      await page.locator('.q-result').first().waitFor()
      await page.locator('.q-result').first().click()
      await page.getByRole('button', { name: q.search.previewButton, exact: true }).first().click()
      await page.locator('.q-preview-row').first().waitFor()
    },
  },
  {
    id: 'sheet',
    setup: async (page) => {
      await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [{ externalRef: 'canonical:lists/book/lotr.yaml', title: 'The Lord of the Rings', category: 'book', itemCount: 3, description: 'Three volumes.', status: 'complete' }], reachable: true } }))
      await home(page)
      await page.getByRole('button', { name: q.home.helpButtons.surpriseMe }).click()
      await page.locator('.q-sheet').waitFor()
    },
  },
  {
    // Hold My Beer after the spin (57.12a): the curated star, the name, the meta line and the buttons, which `sheet` above does not reach.
    id: 'sheet-settled',
    setup: async (page) => {
      await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [{ externalRef: 'canonical:lists/book/lotr.yaml', title: 'The Lord of the Rings', category: 'book', itemCount: 3, description: 'Three volumes.', status: 'complete' }], reachable: true } }))
      await home(page)
      await page.getByRole('button', { name: q.home.helpButtons.surpriseMe }).click()
      await page.locator('.q-sheet').waitFor()
      await page.getByRole('button', { name: q.helper.surprise.spin }).click()
      await page.locator('.q-digit.on').nth(2).waitFor()
      await page.locator('.q-reel-name .q-curated').waitFor()
    },
  },
  {
    id: 'item-edit-popover',
    setup: async (page) => {
      await openList(page, SEED.saga)
      await page.getByRole('button', { name: q.list.itemActions.edit('Saga Three') }).click()
      await page.locator('.q-pop').first().waitFor()
    },
  },
  {
    id: 'item-notes-card',
    setup: async (page) => {
      const yaml = ['title: Identity Notes', 'category: movie', 'items:', '  - { title: "Note 1", minutes: 30, notes: "A note from the curator, long enough to wrap onto a second line of the card." }', '  - { title: "Note 2", minutes: 30 }', ''].join('\n')
      const made = await page.request.post('/api/lists/from-file', { data: { yaml } })
      const { id } = (await made.json()) as { id: string }
      ownedIds(page).add(id)
      const { items } = (await (await page.request.get(`/api/lists/${id}`)).json()) as { items: { id: string; title: string }[] }
      await page.request.patch(`/api/lists/${id}/items/${items.find((item) => item.title === 'Note 1')!.id}`, { data: { userNote: 'My own note.\nA second line.' } })
      await openList(page, 'Identity Notes')
      await page.locator('.q-item', { hasText: 'Note 1' }).first().hover()
      await page.getByRole('button', { name: q.list.itemActions.noteFor(q.list.itemActions.notes, 'Note 1') }).click()
      await page.locator('.q-pop .q-info').waitFor()
      return async () => void (await page.request.delete(`/api/lists/${id}`))
    },
  },
  {
    id: 'list-edit-popover',
    setup: async (page) => {
      await openList(page, SEED.saga)
      await page.getByRole('button', { name: q.list.moreMenu.kicker, exact: true }).click()
      await page.getByRole('button', { name: q.list.moreMenu.edit, exact: true }).click()
      await page.locator('.q-pop .q-edit').waitFor()
    },
  },
  {
    id: 'list-filter-clear',
    setup: async (page) => {
      await openList(page, SEED.saga)
      await page.locator('.q-filter-input').fill('Saga')
      await page.locator('.q-filter-clear').waitFor()
    },
  },
  {
    id: 'group-combobox',
    setup: async (page) => {
      await openList(page, SEED.saga)
      await page.locator('.q-add-item').getByLabel(q.list.addItem.groupLabel).click()
      await page.locator('.q-add-item').getByRole('listbox').waitFor()
    },
  },
  {
    id: 'platform-panel',
    setup: async (page) => {
      await openList(page, SEED.games)
      await page.locator('.q-add-plat').click()
      await page.locator('.q-pop').first().waitFor()
    },
  },
  {
    // The panel beside an item's Edit window (PlatformPanel); the add row's picker above is an ordinary popover.
    id: 'item-platform-panel',
    setup: async (page) => {
      await openList(page, SEED.games)
      await page.getByRole('button', { name: q.list.itemActions.edit('Game Alpha') }).click()
      await page.locator('.q-platfield').click()
      await page.locator('.q-platpanel').waitFor()
    },
  },
  {
    // 57.9b: a platform picked in that panel shows its chip, with the remove mark (the pixel close icon under eX-Zed); nothing is saved until the item's Save.
    id: 'item-platform-picked',
    setup: async (page) => {
      await openList(page, SEED.games)
      await page.getByRole('button', { name: q.list.itemActions.edit('Game Alpha') }).click()
      await page.locator('.q-platfield').click()
      await page.locator('.q-platpanel-row').first().click()
      await page.locator('.q-platpanel-token').first().waitFor()
    },
  },
  {
    // 57.9b: Home's update banner (a list with news waiting), read from the pending store the page keeps; the key is put back as it was.
    id: 'home-update-banner',
    setup: async (page) => {
      await home(page)
      const id = (await (await page.request.get('/api/lists')).json()).find((list: { id: string; title: string }) => list.title === SEED.saga).id as string
      await page.evaluate((listId) => localStorage.setItem('updates:pending', JSON.stringify({ [listId]: { count: 2, checkedAt: '2026-01-01T00:00:00.000Z' } })), id)
      await page.reload()
      await page.locator('.q-banner').first().waitFor()
      // The banner lands after the window is drawn and moves what is in it, and about one shot in five then differed at Moebius's two
      // bottom pieces of tape, with the same dump (72.3; Chromium's rasterising is the likely cause). A resize and back stops that.
      const size = page.viewportSize()!
      await page.setViewportSize({ width: size.width, height: size.height - 1 })
      await page.setViewportSize(size)

      return async () => void (await page.evaluate(() => localStorage.removeItem('updates:pending')))
    },
  },
  {
    // 57.12o: the Preview while its items are still being fetched: the loading line (a 24px spinner, its words in ctl) under the head.
    id: 'preview-loading',
    pending: true,
    setup: async (page) => {
      await previewRoutes(page, 'pending')
      await openPreviewOf(page)
      await page.locator('.q-preview-progress').waitFor()
    },
  },
  {
    // 57.12o: the Preview when the items could not be fetched: the error block (720px at most, 24px from every side) with [Retry] under its words.
    id: 'preview-error',
    setup: async (page) => {
      await previewRoutes(page, 'fail')
      await openPreviewOf(page)
      await page.locator('.q-preview-body > .q-error-block').waitFor()
    },
  },
  {
    // 57.12o: the Preview of a source with nothing to add: the empty block.
    id: 'preview-empty',
    setup: async (page) => {
      await previewRoutes(page, 'empty')
      await openPreviewOf(page)
      await page.locator('.q-preview-body > .q-error-block').waitFor()
    },
  },
  {
    // 57.9b: the Preview of a list the person already has: "Open My List" in place of Add This List, reached from the Vault's "In My Lists" row.
    id: 'preview-open-my-list',
    setup: async (page) => {
      const items = previewItems.slice(0, 4)
      await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: [], reachable: true } }))
      await page.route('**/api/library', (route) =>
        route.fulfill({ json: { entries: [{ externalRef: 'canonical:lists/movie/identity.yaml', title: 'Identity mine', category: 'movie', itemCount: 4, tracked: true, trackedListId: 'identity-mine' }], reachable: true } }),
      )
      await page.route('**/api/media-types/*/expansion**', (route) => route.fulfill({ json: { itemCount: 4, status: 'complete', items } }))
      await home(page)
      await page.getByRole('button', { name: q.home.newList }).click()
      await page.getByRole('button', { name: q.vaultShelf.browse }).click()
      await page.getByRole('navigation', { name: q.vaultBrowser.categoriesLabel }).getByRole('button', { name: new RegExp(`^${categoryColumnLabel({ key: 'movie', label: 'Movies' })}`) }).click()
      await page.locator('.q-vb-row', { hasText: 'Identity mine' }).click()
      await page.getByRole('button', { name: q.preview.openMyList }).waitFor()
    },
  },
  {
    id: 'dragging-row',
    keepPointer: true,
    setup: async (page) => {
      await openList(page, SEED.saga)
      const handle = page.locator('.q-item', { hasText: 'Saga Three' }).locator('.q-handle')
      // In a small window the row can be under the Add row's edge (72.2, fit mode): nothing to scroll at the captures' size.
      await handle.scrollIntoViewIfNeeded()
      const from = (await handle.boundingBox())!
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
      await page.mouse.down()
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 12, { steps: 4 })
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 60, { steps: 6 })
      await page.locator('.q-dragging, [class*="dragging"]').first().waitFor()
      // Let go over the page's top corner on the way out, so nothing is saved.
      return async () => {
        await page.keyboard.press('Escape')
        await page.mouse.up()
      }
    },
  },
  {
    id: 'hover-primary',
    keepPointer: true,
    setup: async (page) => {
      await home(page)
      await page.getByRole('button', { name: q.home.newList }).hover()
    },
  },
  {
    id: 'hover-row',
    keepPointer: true,
    setup: async (page) => {
      await openList(page, SEED.saga)
      await page.locator('.q-item', { hasText: 'Saga Three' }).hover()
    },
  },
  {
    // TabStrip: the selected tab's hover is its own brightness (1.1, the others 1.12).
    id: 'hover-tab',
    keepPointer: true,
    setup: async (page) => {
      await newList(page, 'Movies')
      await page.getByRole('tab', { name: q.createList.handTab }).click()
      await page.getByRole('tab', { name: q.createList.handTab }).hover()
    },
  },
  {
    id: 'hover-status',
    keepPointer: true,
    setup: async (page) => {
      await newList(page, 'Movies')
      await page.getByRole('tab', { name: q.createList.handTab }).click()
      await page.locator('.q-status-picker button').last().hover()
    },
  },
  {
    id: 'hover-danger',
    keepPointer: true,
    setup: async (page) => {
      await openList(page, SEED.saga)
      await page.getByRole('button', { name: q.list.moreMenu.kicker, exact: true }).click()
      await page.getByRole('button', { name: q.list.moreMenu.delete }).click()
      await page.locator('.q-btn.danger').hover()
    },
  },
]

import type { Page } from '@playwright/test'
import { categoryColumnLabel, copy } from '../../src/locale/index.js'
import { ownedIds, type IdentityState } from './states.js'

/**
 * The states the fit check needs and the captures do not (H-049): the longest words the shipped lists have, and what opens over a list or Home. Kept apart from `STATES`, so a
 * capture and a compare see the same list of screens as before.
 */
// The language is set by `states.js`, imported above.
const q = copy.quantum

/** The longest list, group and item titles in `lists/` on 2026-12-19. */
const LIST = 'Watchmen comic book series: original and prequels (DC; release order)'
const GROUP = 'Better Call Saul Employee Training: Madrigal Electromotive Security Training'
const ITEM = 'S02E05 Do YOU have what it takes to become a reporter for The Daily Bugle? Duet this and show us if you can handle this #Teleprompter Challenge!'

const home = async (page: Page) => {
  await page.goto('/')
  await page.locator('.q-home-row').first().waitFor()
}

const openList = async (page: Page, title: string) => {
  await home(page)
  await page.locator('.q-home-row', { hasText: title }).first().click()
  await page.locator('.q-item').first().waitFor()
}

const make = async (page: Page, category: string, title: string, rows: string[]) => {
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: ${JSON.stringify(title)}\ncategory: ${category}\ndescription: A list with long names, for the fit check.\nitems:\n${rows.join('\n')}\n` } })
  const { id } = (await made.json()) as { id: string }
  ownedIds(page).add(id)

  return async () => void (await page.request.delete(`/api/lists/${id}`))
}

const row = (title: string, group: string, minutes = 90, more = '') => `  - { title: ${JSON.stringify(title)}, minutes: ${minutes}, group: ${JSON.stringify(group)}${more} }`

/** A game list with long names, platforms and two groups, so it has a jump rail, a facet bar and every row control. */
const longList = async (page: Page) =>
  make(page, 'game', LIST, [
    row(ITEM, GROUP, 6000, ', tags: ["PS3", "X360", "PC", "NDS"]'),
    row('Short one', GROUP, 30, ', tags: ["PC"]'),
    row(`${ITEM.slice(0, 100)} again`, 'Stranger Things x Dungeons & Dragons: The Rise of Hellfire', 600, ', tags: ["Nintendo Switch"]'),
  ])

const onLongList = (id: string, then: (page: Page) => Promise<void>, keepPointer = false): IdentityState => ({
  id,
  keepPointer,
  setup: async (page) => {
    const remove = await longList(page)
    await openList(page, LIST)
    await then(page)

    return remove
  },
})

const firstRow = (page: Page) => page.locator('.q-item').first()

const edit = async (page: Page) => {
  await firstRow(page).hover()
  await firstRow(page).locator('.q-icon-btn.edit').click()
  await page.locator('.q-pop .q-edit').waitFor()
}

/** "I'm Tired, Boss" asks about the list opened last: the long one is opened and closed first. */
const openedLast = async (page: Page) => {
  await openList(page, LIST)
  await page.getByRole('button', { name: q.list.close }).click()
  await page.locator('.q-home-row').first().waitFor()
}

const helper = (id: string, button: string): IdentityState => ({
  id,
  setup: async (page) => {
    const remove = await longList(page)
    await home(page)
    await openedLast(page)
    await page.getByRole('button', { name: button }).click()
    await page.locator('.q-sheet .q-pick').waitFor()

    return remove
  },
})

export const FIT_STATES: readonly IdentityState[] = [
  {
    id: 'long-home',
    setup: async (page) => {
      const remove = await longList(page)
      await home(page)

      return remove
    },
  },
  onLongList('long-list', async () => undefined),
  onLongList('long-list-hover', async (page) => void (await firstRow(page).hover()), true),
  onLongList('long-item-edit', edit),
  onLongList('long-edit-with-platforms', async (page) => {
    await edit(page)
    await page.locator('.q-platfield').click()
    await page.locator('.q-platpanel').waitFor()
  }),
  {
    // The row's [+] is drawn on a row with no platform, in a list where another row has one: its own list.
    id: 'long-row-platform-picker',
    setup: async (page) => {
      const remove = await make(page, 'game', LIST, [row(ITEM, GROUP, 6000, ', tags: ["PC"]'), row('Short one', GROUP, 30)])
      await openList(page, LIST)
      await page.getByRole('button', { name: q.list.tags.addPlatforms('Short one') }).click()
      await page.locator('.q-pop .q-platpanel-head').waitFor()

      return remove
    },
  },
  onLongList('long-list-edit', async (page) => {
    await page.getByRole('button', { name: q.list.moreMenu.kicker, exact: true }).click()
    await page.getByRole('button', { name: q.list.moreMenu.edit, exact: true }).click()
    await page.locator('.q-pop .q-edit').waitFor()
  }),
  onLongList('long-delete-confirm', async (page) => {
    await page.getByRole('button', { name: q.list.moreMenu.kicker, exact: true }).click()
    await page.getByRole('button', { name: q.list.moreMenu.delete }).click()
    await page.locator('.q-pop .q-btn.danger').waitFor()
  }),
  helper('helper-finalizer', q.home.helpButtons.finalizer),
  helper('helper-just-one-fix', q.home.helpButtons.justOneFix),
  helper('helper-tired', q.home.helpButtons.tiredBoss),
  {
    id: 'helper-tired-picker',
    setup: async (page) => {
      const remove = await longList(page)
      await home(page)
      await openedLast(page)
      await page.getByRole('button', { name: q.home.helpButtons.tiredBoss }).click()
      await page.locator('.q-sheet .q-tired-target').click()
      await page.locator('.q-tired-picker').waitFor()

      return remove
    },
  },
  {
    id: 'vault-long',
    setup: async (page) => {
      await page.route('**/api/library', (route) =>
        route.fulfill({ json: { entries: [LIST, 'Marvel Cinematic Universe (MCU) franchise (extended; release order)', "Neil Gaiman's The Sandman comic book series (Vol 2, Vertigo / DC)"].map((title, n) => ({ externalRef: `canonical:lists/movie/fit-${n}.yaml`, title, category: 'movie', itemCount: 1234, status: 'ongoing' })), reachable: true } }),
      )
      await home(page)
      await page.getByRole('button', { name: q.home.newList }).click()
      await page.getByRole('button', { name: q.vaultShelf.browse }).click()
      await page.getByRole('navigation', { name: q.vaultBrowser.categoriesLabel }).getByRole('button', { name: new RegExp(`^${categoryColumnLabel({ key: 'movie', label: 'Movies' })}`) }).click()
      await page.locator('.q-vb-row').first().waitFor()
    },
  },
]

import { expect, test, type Page } from '@playwright/test'
import { q } from './fixtures.js'

const text = q.list.itemActions

/**
 * BL-203: the note card is entered by the keyboard. Opening it moves focus into it, Tab reaches its ✎, and Escape or a Tab past either
 * end closes it and hands focus back to the ⓘ it came from.
 */
async function withNotedList(page: Page, run: () => Promise<void>) {
  const title = `e2e note-keys ${Date.now()} ${Math.random().toString(36).slice(2, 8)}`
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: ${title}\ncategory: movie\nitems:\n  - { title: "Heat", minutes: 170, notes: "From the curator." }\n  - { title: "Ronin", minutes: 120, notes: "Also from the curator." }\n` } })
  expect(made.status()).toBe(201)
  const id = (await made.json()).id as string
  try {
    const { items } = await (await page.request.get(`/api/lists/${id}`)).json()
    const heat = items.find((item: { title: string }) => item.title === 'Heat')
    await page.request.patch(`/api/lists/${id}/items/${heat.id}`, { data: { userNote: 'My own.' } })
    await page.goto('/')
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.locator('.q-item').first().waitFor()
    await run()
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
}

// Heat has both notes, Ronin only the curator's: the ⓘ is named for what it holds.
const info = (page: Page, item: string) => page.getByRole('button', { name: text.noteFor(item === 'Heat' ? text.notes : text.curatorNote, item) })
const card = (page: Page) => page.locator('.q-pop .q-info')

async function open(page: Page, item: string) {
  await info(page, item).focus()
  await page.keyboard.press('Enter')
  await expect(card(page)).toBeFocused()
}

// WebKit reaches a button by Tab only with Option held, as Safari does.
const tabKey = (browserName: string) => (browserName === 'webkit' ? 'Alt+Tab' : 'Tab')

test('opening the card moves into it, Tab reaches its pencil, and a Tab past it returns to the ⓘ', async ({ page, browserName }) => {
  await withNotedList(page, async () => {
    await open(page, 'Heat')
    await expect(page.getByRole('dialog', { name: 'Heat' })).toBeVisible()
    // The card itself takes no ring: it is where the reading starts, not a control.
    expect(await card(page).evaluate((node) => [getComputedStyle(node).outlineStyle, getComputedStyle(node).boxShadow])).toEqual(['none', 'none'])

    await page.keyboard.press(tabKey(browserName))
    await expect(page.getByRole('button', { name: text.editYourNote })).toBeFocused()
    await page.keyboard.press(tabKey(browserName))
    await expect(card(page)).toHaveCount(0)
    await expect(info(page, 'Heat')).toBeFocused()
  })
})

test('Escape, a Tab from a card with nothing in it, and a Shift-Tab back out all return to the ⓘ', async ({ page, browserName }) => {
  await withNotedList(page, async () => {
    await open(page, 'Heat')
    await page.keyboard.press('Escape')
    await expect(card(page)).toHaveCount(0)
    await expect(info(page, 'Heat')).toBeFocused()

    await open(page, 'Ronin')
    await page.keyboard.press(tabKey(browserName))
    await expect(card(page)).toHaveCount(0)
    await expect(info(page, 'Ronin')).toBeFocused()

    await open(page, 'Heat')
    await page.keyboard.press(`Shift+${tabKey(browserName)}`)
    await expect(card(page)).toHaveCount(0)
    await expect(info(page, 'Heat')).toBeFocused()
  })
})

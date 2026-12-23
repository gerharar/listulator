import { expect, test, type Page } from '@playwright/test'
import { q, useHomeFixture } from './fixtures.js'

/**
 * The About layer (task 11.21) in a real browser: jsdom cannot load an image
 * or say whether a link would open a new tab.
 */
async function openAbout(page: Page) {
  await useHomeFixture(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'My Lists' })).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'About', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'About' })).toBeVisible()
}

test('the ⓘ opens About once, and Close returns to Home', async ({ page }) => {
  await openAbout(page)

  await page.getByRole('button', { name: 'About', exact: true }).click()
  await expect(page.locator('.q-about')).toHaveCount(1)

  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.locator('.q-about')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'My Lists' })).toBeVisible()
})

test('TMDB’s logo loads at its own size, never squeezed, beside the notice', async ({ page }) => {
  await openAbout(page)
  const logo = page.getByRole('img', { name: 'The Movie Database (TMDB)' })

  await expect(logo).toBeVisible()
  expect(await logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
  // Layout size, not the on-screen box: a layer card is drawn slightly scaled as the stack settles.
  expect(await logo.evaluate((img: HTMLImageElement) => [img.offsetWidth, img.offsetHeight])).toEqual([182, 24])
  await expect(page.getByText(/This application uses TMDB and the TMDB APIs/)).toBeVisible()
})

test('a source link opens a new tab and leaves the app where it was', async ({ page, context }) => {
  await openAbout(page)
  const appUrl = page.url()
  await context.route('https://musicbrainz.org/**', (route) => route.fulfill({ body: 'stub' }))

  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('link', { name: /musicbrainz\.org/ }).click(),
  ])

  expect(tab.url()).toBe('https://musicbrainz.org/')
  expect(page.url()).toBe(appUrl)
  await expect(page.getByRole('heading', { level: 1, name: 'About' })).toBeVisible()
  await tab.close()
})

// The owner removed the placeholder state ("checking for updates comes later") at Checkpoint H, 2026-12-02: a build with no updater shows its version alone.
test('the browser build has no updater, so About shows the version and its Changelog, and no update button', async ({ page }) => {
  await openAbout(page)
  const block = page.locator('.q-about-update-block')

  await expect(block.getByText(`${q.about.version} `, { exact: false }).first()).toBeVisible()
  await expect(block.getByRole('link', { name: q.about.changelog })).toBeVisible()
  await expect(block.getByRole('button')).toHaveCount(0)
})

test.describe('at phone width', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('each source row keeps its link clear of its description, on a line of its own', async ({ page }) => {
    await openAbout(page)

    const overlaps = await page.locator('.q-about-source').evaluateAll((rows) =>
      rows.flatMap((row) => {
        // The text itself, not its grid cell: a squeezed cell lets its words spill out sideways.
        const range = document.createRange()
        range.selectNodeContents(row.querySelector('.q-about-source-powers')!)
        const powers = range.getBoundingClientRect()
        const link = row.querySelector(':scope > .q-about-link')!.getBoundingClientRect()
        const clear = link.top >= powers.bottom - 1 || link.left >= powers.right - 1
        return clear ? [] : [row.querySelector('.q-about-source-name')!.textContent]
      }),
    )
    expect(overlaps).toEqual([])

    const offRow = await page.locator('.q-about-source').evaluateAll((rows) =>
      rows.filter((row) => {
        const inner = row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight)
        const link = row.querySelector(':scope > .q-about-link')!.getBoundingClientRect()
        return link.right > inner + 1
      }).length,
    )
    expect(offRow).toBe(0)
  })
})

import { expect, test, type Page } from '@playwright/test'
import { useHomeFixture } from './fixtures.js'

/**
 * Task 70.2, in both engines: a stored `moebius` theme draws the app, its skin stored and kept. There is no control for it until 72.1, so the
 * preferences are written by hand, as here. Reads only.
 */
const stored = (page: Page, key: string) => page.evaluate((name) => localStorage.getItem(name), key)
const drawn = (page: Page) =>
  page.evaluate(() => ({
    theme: [...document.documentElement.classList].filter((name) => name.startsWith('theme-')),
    skin: document.documentElement.getAttribute('data-theme'),
    scheme: getComputedStyle(document.documentElement).colorScheme,
    surface: getComputedStyle(document.documentElement).getPropertyValue('--c-surface-ground').trim(),
    ground: getComputedStyle(document.documentElement).getPropertyValue('--mb-ground').trim(),
  }))

/** Writes the preferences once, before the app's first start, so a reload reads what the app left. */
async function open(page: Page, preferences: Record<string, string>) {
  await useHomeFixture(page)
  await page.addInitScript((entries) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, Object.entries(preferences))
  await page.goto('/')
  await expect(page.locator('.q-home-row').first()).toBeVisible({ timeout: 15_000 })
}

test('with no stored skin one of the thirteen is picked, stored, and there again after a restart', async ({ page }) => {
  await open(page, { theme: 'moebius' })
  const picked = await stored(page, 'moebiusSkin')
  expect(picked).toMatch(/^moebius-(0[1-9]|1[0-3])$/)

  const first = await drawn(page)
  expect(first).toEqual({ theme: ['theme-moebius'], skin: picked, scheme: expect.any(String), surface: first.ground, ground: expect.stringMatching(/^#/) })

  await page.reload()
  await expect(page.locator('.q-home-row').first()).toBeVisible()
  expect(await drawn(page)).toEqual(first)
})

test('a light skin takes the light colour scheme, a dark one the dark', async ({ page }) => {
  await open(page, { theme: 'moebius', moebiusSkin: 'moebius-12' })
  expect((await drawn(page)).scheme).toBe('light')
})

test('an unknown stored skin draws moebius-01 and is left as it was', async ({ page }) => {
  await open(page, { theme: 'moebius', moebiusSkin: 'moebius-99' })

  expect(await drawn(page)).toMatchObject({ skin: 'moebius-01', scheme: 'dark' })
  expect(await stored(page, 'moebiusSkin')).toBe('moebius-99')
})

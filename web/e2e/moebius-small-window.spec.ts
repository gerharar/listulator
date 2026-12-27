import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * Task 72.2 (M-014): what Moebius's wider italic cut at 800 × 600, in both engines. The whole walk of screens, sizes and languages is the identity tool's `fit` mode
 * (`e2e-tools/IDENTITY.md`); these two are the findings it had that Quantum did not.
 */
async function open(page: Page) {
  await page.setViewportSize({ width: 800, height: 600 })
  await page.addInitScript(() => {
    localStorage.setItem('theme', 'moebius')
    localStorage.setItem('moebiusSkin', 'moebius-01')
    localStorage.setItem('reducedMotion', 'true')
  })
  await page.goto('/')
  await expect(page.locator('.q-appheader')).toBeVisible({ timeout: 15_000 })
}

/** How many pixels of a field's placeholder do not fit inside its padding; 0 or less when all of it is seen. */
const over = (field: Locator) =>
  field.evaluate(async (input: HTMLInputElement) => {
    await document.fonts.ready
    const style = getComputedStyle(input)
    const context = document.createElement('canvas').getContext('2d')!
    context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    context.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing
    return context.measureText(input.placeholder).width - (input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight))
  })

test('an item’s Edit window shows the whole year example', async ({ page }) => {
  const title = `e2e moebius small ${test.info().project.name.slice(0, 2)} ${test.info().testId.slice(-10)}`
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: ${title}\ncategory: movie\nitems:\n  - { title: "One", minutes: 30 }\n` } })
  expect(made.status()).toBe(201)
  const id = (await made.json()).id as string

  try {
    await open(page)
    await page.locator('.q-home-row', { hasText: title }).click()
    await page.getByRole('button', { name: 'Edit One', exact: true }).click()

    expect(await over(page.locator('.q-edit-year input'))).toBeLessThanOrEqual(1)
  } finally {
    await page.request.delete(`/api/lists/${id}`)
  }
})

test('the key card shows the whole of both examples', async ({ page }) => {
  await page.route('**/api/media-types', async (route) => {
    const response = await route.fetch()
    const types = (await response.json()) as { key: string; searchAvailable: boolean; keySource?: string }[]
    for (const type of types.filter((entry) => entry.key === 'game')) {
      type.searchAvailable = false
      type.keySource = 'igdb'
    }
    await route.fulfill({ json: types })
  })
  await open(page)
  // The key fields are the desktop app's: stand in for its bridge, as the identity tool does.
  await page.evaluate(() => {
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        invoke: async (command: string) => (command === 'plugin:store|load' ? 1 : command === 'plugin:store|get' ? [null, false] : null),
        transformCallback: () => 0,
        metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
      },
    })
  })
  if ((await page.locator('.q-picker').count()) === 0) await page.getByRole('button', { name: 'New List', exact: true }).first().click()
  await page.locator('.q-tile', { hasText: /^Games/ }).click()

  const fields = page.locator('.q-keycard-field input')
  await expect(fields).toHaveCount(2)
  for (const field of await fields.all()) expect(await over(field)).toBeLessThanOrEqual(1)
})

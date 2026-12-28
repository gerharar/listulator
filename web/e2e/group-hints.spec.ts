import { expect, test, type Page } from '@playwright/test'

/**
 * X-058 (BL-273): no hint of the Group field is cut, at rest or in focus, in any language or theme, in the Add row and in the Edit window, at the app's smallest
 * window and at a wide one.
 */
const HINTS = { en: ['None', 'New name'], de: ['Keine', 'Neue'], ru: ['Нет', 'Новая'] } as const
const EDIT = { en: 'Edit Alpha', de: 'Alpha bearbeiten', ru: 'Изменить: Alpha' } as const
const THEMES = ['quantum', 'exzed', 'moebius'] as const

async function open(page: Page, theme: string, language: string, width: number) {
  await page.setViewportSize({ width, height: width < 1000 ? 600 : 1080 })
  await page.addInitScript(
    (entries) => {
      for (const [key, value] of entries) localStorage.setItem(key, value)
    },
    Object.entries({ theme, language, exzedSkin: 'exzed-1d', reducedMotion: 'true' }),
  )
  const title = `Group hints ${theme} ${language} ${width} ${test.info().project.name} ${Date.now()}`
  const list = await (await page.request.post('/api/lists', { data: { title, mediaType: 'game' } })).json()
  await page.request.post(`/api/lists/${list.id}/items/import`, { data: { source: 'manual', items: [{ title: 'Alpha', timeToConsumeMinutes: 30 }] } })
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await page.locator('.q-add-item-row').waitFor()
  await page.evaluate(() => document.fonts.ready)

  return list.id as string
}

/** The hint, and how many px of it the field does not show. */
const hint = (page: Page, field: string) =>
  page.locator(field).evaluate((input: HTMLInputElement) => {
    const own = getComputedStyle(input)
    const drawn = getComputedStyle(input, '::placeholder')
    const context = document.createElement('canvas').getContext('2d')!
    context.font = [drawn.fontStyle, drawn.fontWeight, drawn.fontSize, drawn.fontFamily].join(' ')
    const room = input.clientWidth - parseFloat(own.paddingLeft) - parseFloat(own.paddingRight)

    return { words: input.placeholder, cut: Math.max(0, Math.ceil(context.measureText(input.placeholder).width - room)) }
  })

async function atRestAndFocused(page: Page, field: string, language: keyof typeof HINTS, where: string) {
  const [atRest, focused] = HINTS[language]
  expect(await hint(page, field), `${where}, at rest`).toEqual({ words: atRest, cut: 0 })
  await page.locator(field).focus()
  expect(await hint(page, field), `${where}, in focus`).toEqual({ words: focused, cut: 0 })
  await page.keyboard.press('Escape')
}

for (const theme of THEMES) {
  for (const language of ['en', 'de', 'ru'] as const) {
    for (const width of [800, 1920]) {
      test(`${theme}, ${language}, ${width}px: the Group field’s hints are whole, in the Add row and the Edit window`, async ({ page }) => {
        const id = await open(page, theme, language, width)
        try {
          await atRestAndFocused(page, '.q-add-item .q-combo input', language, 'the Add row')
          await page.getByRole('button', { name: EDIT[language], exact: true }).click()
          await page.locator('.q-pop .q-combo input').waitFor()
          await page.locator('.q-pop input').first().focus()
          await atRestAndFocused(page, '.q-pop .q-combo input', language, 'the Edit window')
        } finally {
          await page.request.delete(`/api/lists/${id}`)
        }
      })
    }
  }
}

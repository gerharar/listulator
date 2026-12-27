import { expect, test, type Locator, type Page } from '@playwright/test'

/** Task 71.7 (M-013: the Tile and Band cards, List Vault, the update block), in both engines. */
const ENTRIES = [
  { externalRef: 'canonical:lists/book/lotr.yaml', title: 'The Lord of the Rings', category: 'book', itemCount: 3, description: 'Three volumes.', status: 'complete' },
  { externalRef: 'canonical:lists/movie/alien.yaml', title: 'Alien', category: 'movie', itemCount: 4, description: 'Four films.', status: 'complete' },
]

async function open(page: Page, skin = 'moebius-01') {
  await page.route('**/api/library/untracked', (route) => route.fulfill({ json: { entries: ENTRIES, reachable: true } }))
  await page.route('**/api/library', (route) => route.fulfill({ json: { entries: ENTRIES, reachable: true } }))
  await page.addInitScript((chosen) => {
    localStorage.setItem('theme', 'moebius')
    localStorage.setItem('moebiusSkin', chosen)
    localStorage.setItem('reducedMotion', 'true')
  }, skin)
  await page.goto('/')
  await expect(page.locator('.q-appheader')).toBeVisible({ timeout: 15_000 })
}

/** The New List screen, over the lists; a first run already is it. */
async function newList(page: Page) {
  if ((await page.locator('.q-picker').count()) === 0) await page.getByRole('button', { name: 'New List', exact: true }).first().click()
  await expect(page.locator('.q-tile').first()).toBeVisible()
}

const colour = (page: Page, value: string) =>
  page.evaluate((wanted) => {
    const probe = document.body.appendChild(document.createElement('span'))
    probe.style.color = wanted
    const found = getComputedStyle(probe).color
    probe.remove()
    return found
  }, value)

const style = (target: Locator, ...names: string[]) => target.evaluate((node, wanted) => wanted.map((name) => getComputedStyle(node).getPropertyValue(name)), names)

test('a tile is 118px of plate B with its art a mask in plate B, and plate A under the pointer', async ({ page }) => {
  await open(page)
  await newList(page)
  const tile = page.locator('.q-tile', { hasText: 'Movies' })
  const mask = tile.locator('.q-tile-mask')

  const [plateA, plateB] = [await colour(page, 'var(--mb-plateA)'), await colour(page, 'var(--mb-plateB)')]
  expect((await tile.boundingBox())!.height).toBe(118)
  expect(await style(mask, 'background-color')).toEqual([plateB])
  expect(await mask.evaluate((node) => getComputedStyle(node).maskImage || getComputedStyle(node).webkitMaskImage)).toContain('movie')
  const [box, art] = [(await tile.boundingBox())!, (await mask.boundingBox())!]
  expect(Math.abs(art.width - (box.width - 4) * 0.62)).toBeLessThan(1)
  expect(Math.abs(art.x + art.width - (box.x + box.width - 2))).toBeLessThan(1)

  // A used category is told by its edge alone.
  expect(await style(page.locator('.q-tile.used').first(), 'border-top-color')).toEqual([await colour(page, 'var(--mb-text2)')])
  expect(await style(page.locator('.q-tile:not(.used)').first(), 'border-top-color')).toEqual([plateB])

  await tile.hover()
  expect(await style(mask, 'background-color')).toEqual([plateA])
  expect(await style(tile, 'border-top-color')).toEqual([plateA])
})

test('the tiles stay in four columns in a wide window', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 })
  await open(page)
  await newList(page)

  const lefts = await page.locator('.q-tile').evaluateAll((nodes) => [...new Set(nodes.map((node) => Math.round(node.getBoundingClientRect().left)))])
  expect(lefts).toHaveLength(4)
})

test('the List Vault section under the tiles has a plate B rule and a short measure', async ({ page }) => {
  await open(page)
  await newList(page)

  expect(await style(page.locator('.q-vault'), 'border-top-color', 'border-top-width')).toEqual([await colour(page, 'var(--mb-plateB)'), '2px'])
  expect(await style(page.locator('.q-vault-line'), 'max-width')).toEqual(['720px'])
})

test('the List Vault has the door before a category is chosen, and the chosen one is marked by the stripe with a plain count', async ({ page }) => {
  await open(page)
  await newList(page)
  await page.locator('.q-vault-actions button').first().click()
  const door = page.locator('.q-vb-door')
  await expect(door).toBeVisible()

  expect((await door.boundingBox())!.width).toBe(300)
  expect((await door.boundingBox())!.height).toBe(300)
  expect(await style(door, 'background-color')).toEqual([await colour(page, 'var(--mb-plateB)')])
  expect(await door.evaluate((node) => getComputedStyle(node).maskImage || getComputedStyle(node).webkitMaskImage)).toContain('vault-door')

  const category = page.locator('.q-vb-cat', { hasText: 'Books' })
  await category.click()
  expect(await style(category, 'background-color', 'font-weight', 'box-shadow')).toEqual([
    await colour(page, 'var(--mb-ground2)'),
    '600',
    `${await colour(page, 'var(--mb-plateA)')} 6px 0px 0px 0px inset`,
  ])
  expect(await style(category.locator('.q-vb-count'), 'background-color', 'padding-left')).toEqual(['rgba(0, 0, 0, 0)', '0px'])
})

test('a band is the ground over a plate B rule, its buttons all secondary', async ({ page }, info) => {
  const title = `Band ${info.project.name.slice(0, 2)} ${info.testId.slice(-10)}`
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: "${title}"\ncategory: game\nstatus: ongoing\nitems:\n  - { title: "Alpha", minutes: 30 }\n` } })
  expect(made.ok()).toBe(true)
  const { id } = (await made.json()) as { id: string }
  // The list answers as the sample list does, so its band is up.
  await page.route(`**/api/lists/${id}`, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const answer = await route.fetch()
    return route.fulfill({ response: answer, json: { ...((await answer.json()) as object), isSample: true } })
  })
  await open(page)
  await page.locator('.q-home-row', { hasText: title }).click()
  const band = page.locator('.q-banner')
  await expect(band).toBeVisible()

  expect(await style(band, 'background-color', 'border-bottom-color', 'border-bottom-width', 'padding-top', 'padding-left')).toEqual([
    await colour(page, 'var(--mb-ground)'),
    await colour(page, 'var(--mb-plateB)'),
    '2px',
    '10px',
    '28px',
  ])
  await expect(band.locator('.q-btn')).toHaveCount(2)
  await expect(band.locator('.q-btn.ghost')).toHaveCount(0)
  await page.request.delete(`/api/lists/${id}`)
})

test('the update block is ground2 with a plate B line and the ramp mirrored over it', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'About' }).click()
  const block = page.locator('.q-about-update-block')
  await expect(block).toBeVisible()

  expect(await style(block, 'background-color', 'border-top-color')).toEqual([await colour(page, 'var(--mb-ground2)'), await colour(page, 'var(--mb-plateB)')])
  const ramp = await block.evaluate((node) => {
    const found = getComputedStyle(node, '::before')
    return [found.maskImage || found.webkitMaskImage, found.opacity, found.transform, found.backgroundColor, found.position]
  })
  expect(ramp[0]).toContain('halftone-ramp')
  expect(ramp.slice(1)).toEqual(['0.55', 'matrix(-1, 0, 0, 1, 0, 0)', await colour(page, 'var(--mb-plateA)'), 'absolute'])
})

test('the failed disc holds its room when it is not shown, so the update block keeps its width', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'About' }).click()
  const block = page.locator('.q-about-update-block')
  await expect(block).toBeVisible()

  // A browser has no updater, so the status line is put in by hand, as the component draws it.
  const [idle, failed] = await block.evaluate((node) => {
    const text = node.querySelector('.q-about-update-text')!
    return ['q-about-status', 'q-about-status failed'].map((name) => {
      const line = document.createElement('span')
      line.className = name
      line.innerHTML = '<span class="q-gl bang">!</span><span>A status line long enough to set the width of the whole block</span>'
      text.prepend(line)
      const disc = line.querySelector('.q-gl')!
      const found = { width: node.getBoundingClientRect().width, seen: getComputedStyle(disc).visibility, first: disc.getBoundingClientRect().left < line.lastElementChild!.getBoundingClientRect().left }
      line.remove()
      return found
    })
  })
  expect(failed!.width).toBe(idle!.width)
  expect([idle!.seen, idle!.first]).toEqual(['hidden', false])
  expect([failed!.seen, failed!.first]).toEqual(['visible', true])
})

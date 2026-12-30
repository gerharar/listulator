import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'

/**
 * Task 71.6 (M-012: the States card), in both engines. The theme's setting "Make disabled controls dashed" is `mb-dashed` on the root (Settings writes it, 72.1); on is the default (the owner, 2026-12-30).
 * What is disabled and the pointer are the app's and are the same both ways: only the drawing changes.
 */
async function withList(page: Page, info: TestInfo, dashed: boolean, skin = 'moebius-01'): Promise<() => Promise<void>> {
  const title = `States ${info.project.name.slice(0, 2)} ${info.testId.slice(-10)}`
  const made = await page.request.post('/api/lists/from-file', { data: { yaml: `title: "${title}"\ncategory: game\nstatus: ongoing\nitems:\n  - { title: "Alpha", minutes: 30 }\n  - { title: "Beta", minutes: 30 }\n` } })
  expect(made.ok()).toBe(true)
  const { id } = (await made.json()) as { id: string }
  await page.addInitScript(([chosen, stylish]) => {
    localStorage.setItem('theme', 'moebius')
    localStorage.setItem('moebiusSkin', chosen!)
    localStorage.setItem('moebius.dashed', stylish!)
    localStorage.setItem('reducedMotion', 'true')
  }, [skin, String(dashed)])
  await page.goto('/')
  await page.locator('.q-home-row', { hasText: title }).click()
  await expect(page.locator('.q-item').first()).toBeVisible()
  return async () => void (await page.request.delete(`/api/lists/${id}`))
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

const disable = (target: Locator) => target.evaluate((node) => ((node as HTMLButtonElement).disabled = true))

for (const dashed of [false, true]) {
  const look = dashed ? 'dashed' : 'faded'

  test(`${look}: the ends button of a list that is whole in view`, async ({ page }, info) => {
    const remove = await withList(page, info, dashed)
    const half = page.locator('.q-ends-half').first()
    await expect(half).toBeDisabled()

    expect(await style(half, 'opacity', 'cursor')).toEqual([dashed ? '1' : '0.45', 'default'])
    expect(await style(page.locator('.q-ends'), 'border-top-style')).toEqual([dashed ? 'dashed' : 'solid'])
    await remove()
  })

  test(`${look}: a disabled toolbar button and a header button`, async ({ page }, info) => {
    const remove = await withList(page, info, dashed)
    const button = page.getByRole('button', { name: 'Add', exact: true })
    await disable(button)
    const header = page.getByRole('button', { name: 'Settings', exact: true })
    await disable(header)
    await page.mouse.move(0, 0)

    const [opacity, border, ground, cursor] = await style(button, 'opacity', 'border-top-style', 'background-color', 'cursor')
    expect([opacity, border, cursor]).toEqual([dashed ? '1' : '0.45', dashed ? 'dashed' : 'solid', 'default'])
    if (dashed) expect(ground).toBe('rgba(0, 0, 0, 0)')
    const [outline, offset, headerCursor] = await style(header, 'outline-style', 'outline-offset', 'cursor')
    expect([outline, headerCursor]).toEqual([dashed ? 'dashed' : 'none', 'default'])
    if (dashed) expect(offset).toBe('-6px')
    await remove()
  })

  // M-012 (design's answer, BL-293): in a window head's dots a button that cannot act keeps the window's ground.
  test(`${look}: a disabled button in a window head keeps the ground under it`, async ({ page }, info) => {
    const remove = await withList(page, info, dashed)
    const button = page.locator('.q-list-head .q-icon-btn').last()
    await disable(button)
    await page.mouse.move(0, 0)

    const ground = await colour(page, 'var(--c-surface-ground)')
    const [opacity, border, background] = await style(button, 'opacity', 'border-top-style', 'background-color')
    expect([opacity, border, background]).toEqual(['1', dashed ? 'dashed' : 'solid', ground])
    if (!dashed) {
      // The ink and the edge fade into the ground instead of the whole button.
      expect(await style(button, 'color', 'border-top-color')).toEqual([
        await colour(page, 'color-mix(in srgb, var(--c-icon-ink) 45%, var(--c-surface-ground))'),
        await colour(page, 'color-mix(in srgb, var(--c-rule-line) 45%, var(--c-surface-ground))'),
      ])
    }
    await remove()
  })

  test(`${look}: a list being rewritten`, async ({ page }, info) => {
    const remove = await withList(page, info, dashed)
    const hold = page.locator('.q-list-cols')
    await hold.evaluate((node) => node.classList.add('is-busy'))
    const veil = () => hold.evaluate((node) => ['content', 'visibility', 'mix-blend-mode', 'background-color'].map((name) => getComputedStyle(node, '::after').getPropertyValue(name)))

    if (dashed) {
      // The list keeps its colours and is printed over, after the same 300ms the app's fade waits.
      expect((await veil())[1]).toBe('hidden')
      await expect.poll(veil).toEqual(['""', 'visible', 'multiply', await colour(page, 'var(--mb-overprint)')])
      expect(await style(hold, 'opacity')).toEqual(['1'])
    } else {
      await expect.poll(() => style(hold, 'opacity')).toEqual(['0.45'])
      expect((await veil())[0]).toBe('none')
    }
    await remove()
  })
}

import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * H-049 (the owner, 2026-12-19): the desktop window cannot be made smaller than 800 x 600. And the first launch, with no saved size, opens at eX-Zed's supported minimum (X-046; the owner,
 * 2026-12-20), so switching theme on a fresh install does not meet the narrow-window warning. A config laid over `tauri.conf.json` that lists windows of its own replaces that list
 * whole, so every config that lists one has to say both again.
 */
const TAURI_DIR = fileURLToPath(new URL('../../apps/desktop/src-tauri/', import.meta.url))

interface WindowConfig {
  width: number
  height: number
  minWidth?: number
  minHeight?: number
}

const configs = readdirSync(TAURI_DIR)
  .filter((name) => /^tauri(\..+)?\.conf\.json$/.test(name))
  .map((name) => ({ name, windows: (JSON.parse(readFileSync(`${TAURI_DIR}${name}`, 'utf8')) as { app?: { windows?: WindowConfig[] } }).app?.windows }))
  .filter((config) => config.windows !== undefined)

describe('the window’s minimum size (H-049)', () => {
  it('is checked in the shipped config and in each one that lists windows of its own', () => {
    expect(configs.map((config) => config.name)).toContain('tauri.conf.json')
  })

  it.each(configs)('is 800 x 600 in $name', ({ windows }) => {
    for (const window of windows!) expect([window.minWidth, window.minHeight]).toEqual([800, 600])
  })
})

describe('the window’s size on a first launch (X-046)', () => {
  const css = readFileSync(fileURLToPath(new URL('../../web/src/styles/theme/exzed.css', import.meta.url)), 'utf8')
  const token = (name: string): number => Number(new RegExp(`${name}:\\s*(\\d+)px`).exec(css)![1])

  it('is eX-Zed’s supported minimum, a layer’s minimum and the stage’s two smallest gaps: 1184', () => {
    expect(token('--layer-min') + 2 * token('--stage-gap-min')).toBe(1184)
  })

  it.each(configs)('opens at 1184 x 600 in $name', ({ windows }) => {
    for (const window of windows!) expect([window.width, window.height]).toEqual([token('--layer-min') + 2 * token('--stage-gap-min'), 600])
  })
})

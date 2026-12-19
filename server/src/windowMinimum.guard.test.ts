import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * H-049 (the owner, 2026-12-19): the desktop window cannot be made smaller than 800 x 600, its opening size. A config laid over `tauri.conf.json` that lists windows of its own replaces that list
 * whole, so every config that lists one has to say the minimum again.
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

  it.each(configs)('is 800 x 600 in $name, and the window opens no smaller', ({ windows }) => {
    for (const window of windows!) {
      expect([window.minWidth, window.minHeight]).toEqual([800, 600])
      expect(window.width).toBeGreaterThanOrEqual(800)
      expect(window.height).toBeGreaterThanOrEqual(600)
    }
  })
})

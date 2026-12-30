import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * BL-149. Each of these tools does its work only if it sees it was started directly (`runDirectly.ts`). Were that ever false, it would end
 * with 0 having checked nothing, so each is really started here, the way `npm run` starts it, and must refuse: this is no GitHub runner.
 */
const tsx = createRequire(import.meta.url).resolve('tsx/cli')
const here = dirname(fileURLToPath(import.meta.url))

describe('a tool started the way the workflows start it', () => {
  it.each(['releaseInstallCheck.ts', 'releaseCanary.ts'])(
    '%s runs: off a GitHub runner it says why it will not, and ends with an error',
    (file) => {
      const env = { ...process.env }
      delete env['GITHUB_ACTIONS']

      const result = spawnSync(process.execPath, [tsx, join(here, file)], { env, encoding: 'utf8', timeout: 60_000 })

      expect(result.status).toBe(1)
      expect(result.stderr).toMatch(/GitHub/)
    },
    90_000,
  )
})

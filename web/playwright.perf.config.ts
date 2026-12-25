import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

// Left in the temp directory afterwards: a run is by hand and rare, and the system empties that directory.
const databaseDir = (process.env['E2E_DB_DIR'] ??= mkdtempSync(join(tmpdir(), 'listulator-perf-')))

/**
 * Phase 25.0 (BACKLOG BL-074): the list screen's cost at 2,500 to 50,000 items, measured in a real browser against the PRODUCTION
 * build (`vite preview`: the dev server's React is several times slower and is not what a person runs). Run by hand, never in
 * the suite (its files end in `.perf.ts`, which the normal config does not match):
 *   cd web && npx playwright test -c playwright.perf.config.ts
 * It builds the lists through the real API and removes them afterwards.
 */
export default defineConfig({
  testDir: './e2e/perf',
  testMatch: '**/*.perf.ts',
  workers: 1,
  fullyParallel: false,
  timeout: 15 * 60_000,
  reporter: 'list',
  // The production build registers a service worker; in WebKit a request that goes through it escapes `page.route`, so the Preview spec's stubbed answers
  // were not applied (26.0). The page's own cost is what is measured, so no worker.
  use: {
    baseURL: 'http://127.0.0.1:4173',
    locale: 'en-US',
    serviceWorkers: 'block',
    // 58.8: the app checks its lists for new items by itself at start, which a spec must not do against a real source or be surprised by; `e2e/start-check.spec.ts` turns it on for itself.
    storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4173', localStorage: [{ name: 'updates:auto', value: 'false' }] }] },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { args: ['--enable-precise-memory-info'] } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: [
    // Its own server on a throw-away database, never a running one: the perf specs write large lists (BL-196).
    { command: 'npm run dev:server', cwd: '../', port: 3001, env: { DATABASE_PATH: join(databaseDir, 'perf.sqlite') }, reuseExistingServer: false, timeout: 60_000 },
    { command: 'npm run build -w @listulator/web && npm run preview -w @listulator/web', cwd: '../', url: 'http://127.0.0.1:4173', reuseExistingServer: true, timeout: 240_000 },
  ],
})

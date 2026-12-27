import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

/**
 * The real-browser checks task 10.7 deferred (jsdom can't lay out real
 * pixels — see docs/DECISIONS.md, "jsdom + `@testing-library/react` added;
 * floating-ui's flip is untestable under jsdom") plus the ones 10.8/10.9c
 * carried forward the same way. `webServer` boots the *whole* app (server +
 * web) from the repo root — `App.tsx`'s boot sequence calls `api.me()`/
 * `mediaTypes()` through the dev proxy, so web alone never gets past the
 * loading state and no test could ever find `.q-skin-btn`.
 */

/**
 * BL-135, BL-196: the run boots its own app on a throw-away database and never uses a running one. A `tauri dev`, an `npm run dev` or a server left
 * over on 3001 or 5173 fails the run instead of taking the specs' lists into the developer's own data.
 */
const databaseDir = (process.env['E2E_DB_DIR'] ??= mkdtempSync(join(tmpdir(), 'listulator-e2e-')))

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5173',
    // BL-069: the dev server has no service worker, but a production build does, and in WebKit the requests its page makes go through the worker, so `page.route` never sees the mocked `/api` calls (10 specs failed against `vite preview`, none on the dev server, none in Chromium). No spec here is about the worker (`e2e/pwa/` has its own config), so it is blocked, and this suite can be pointed at a build (by changing the web server's command below: a preview started by hand is refused).
    serviceWorkers: 'block',
    trace: 'on-first-retry',
    // A click on a label that no longer exists must fail in seconds with its name, not wait out the whole
    // test timeout and surface as an unrelated error in the cleanup that follows (BL-030).
    actionTimeout: 10_000,
    locale: 'en-US',
    // 58.8: the app checks its lists for new items by itself at start, which a spec must not do against a real source or be surprised by; `e2e/start-check.spec.ts` turns it on for itself.
    storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:5173', localStorage: [{ name: 'updates:auto', value: 'false' }] }] },
  },
  projects: [
    // Runs first: makes sure the server has a list, so Home shows (seed.setup.ts). The browser projects wait for it.
    { name: 'seed', testMatch: /seed\.setup\.ts/, teardown: 'cleanup' },
    { name: 'cleanup', testMatch: /cleanup\.teardown\.ts/ },
    // No LCD text (BL-179): the Linux runner smooths text with LCD sub-pixels at 100%, a blend of ink and ground the pixel specs (theme-exzed-stems) count as a third colour; the Mac never does.
    { name: 'chromium', dependencies: ['seed'], use: { ...devices['Desktop Chrome'], launchOptions: { args: ['--disable-lcd-text'] } } },
    /**
     * Not a substitute for the real Tauri/WKWebView desktop shell, but a
     * genuine second engine (WebKit) rather than an assumption that
     * Chromium's result carries over. The CDP-only reduced-transparency
     * spec skips itself outside Chromium (no cross-engine equivalent API);
     * everything else here runs for real under both.
     */
    // Twice the time on CI only: WebKit takes screenshots slower with Quantum's picture drawn behind the windows (H-058), and the Linux runners paint without a GPU.
    { name: 'webkit', dependencies: ['seed'], use: { ...devices['Desktop Safari'] }, ...(process.env['CI'] && { timeout: 60_000 }) },
  ],
  webServer: [
    // `port`, not `url`: a held port fails the run even when what holds it does not answer (BL-196).
    // In CI the app's own output goes to the log: twice the dev server has died mid-run with nothing there to say why (BL-179).
    { command: 'npm run dev:server', cwd: '../', port: 3001, env: { DATABASE_PATH: join(databaseDir, 'e2e.sqlite') }, reuseExistingServer: false, timeout: 90_000, stdout: process.env['CI'] ? 'pipe' : 'ignore' },
    { command: 'npm run dev:web', cwd: '../', url: 'http://127.0.0.1:5173', reuseExistingServer: false, timeout: 90_000, stdout: process.env['CI'] ? 'pipe' : 'ignore' },
  ],
})

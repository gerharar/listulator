import { readFileSync } from 'node:fs'
import { defaultExclude, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * The app's version, shown on the About page (task 11.21): the root
 * package.json's. The desktop build runs this same config. tauri.conf.json,
 * Cargo.toml and the other package.json files carry their own copy: change
 * them all with `npm run version:set -w @listulator/server -- <version>`;
 * server/src/version.guard.test.ts fails when one disagrees (docs/DECISIONS.md).
 */
const appVersion = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version

/** Built by the Tauri CLI for the desktop app, which sets this for its before-build command. */
const desktopBuild = process.env['TAURI_ENV_PLATFORM'] !== undefined

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  build: {
    // eX-Zed's art (X-006) is asked for only where a rule names it, and never by a Quantum user. Vite's default inlines a file under 4 KB into the stylesheet as a data URI, which
    // every user would then download: the category banners are 1 to 3 KB each. So no picture in the art folder is inlined; the build leaves each a file of its own.
    assetsInlineLimit: (file) => (file.includes('/styles/theme/art/') || file.includes('/styles/theme/fonts/moebius/') ? false : undefined),
  },
  // Excludes `e2e/` on top of vitest's own defaults, not instead of them —
  // an `include` override here once silently dropped `scripts/`'s own test
  // file from every run (caught by a file-count regression, task 10.9b).
  // Vitest's default `include` already matches `*.spec.ts` too, and a
  // `@playwright/test` import crashes `vitest run`.
  test: {
    // `*.perf.test.ts` are the by-hand performance runs (`vitest.perf.config.ts`), not part of the suite.
    // `e2e-desktop/` is the Windows update test's Playwright specs (31.7), driven by `npm run test:desktop-update`.
    exclude: [...defaultExclude, 'e2e/**', 'e2e-desktop/**', 'e2e-tools/**', '**/*.perf.test.ts'],
  },
  plugins: [
    react(),
    VitePWA({
      // The PWA is the browser's (task 4.1). The desktop app, which reuses this build (task 5.2), registers no
      // service worker at all (Phase 17): its pages are in the binary, and WebView2, which runs workers at
      // http://tauri.localhost (WebKit's tauri:// never did), cannot update one there: the update check never
      // reaches the app's files, so a caching worker went on serving an old build after every reinstall. The Tauri
      // CLI sets TAURI_ENV_PLATFORM for its before-build command. The sw.js a desktop build still writes removes
      // itself if anything ever registers it. The Windows workflow fails a build whose index.html registers one.
      injectRegister: desktopBuild ? false : 'auto',
      selfDestroying: desktopBuild,
      // A new build takes over on the next visit rather than waiting for every
      // tab to close. This is a personal tracker, not a live document — there
      // is nothing to lose to a reload.
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'Listulator',
        short_name: 'Listulator',
        description: 'Finish the whole list.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        // The dark grey field the design is built around. A manifest carries
        // one colour, so this is fixed even though the app has six themes.
        theme_color: '#454545',
        background_color: '#454545',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            // Cropped to whatever shape the platform uses, so its art sits
            // inside a safe zone.
            src: '/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        /**
         * The shell is precached; API responses are not cached at all.
         *
         * Serving a stale list would be worse than showing nothing — the
         * numbers are the product, and a cached "3/12" that is really "7/12"
         * is a bug the user cannot see. What precaching buys is the app frame
         * loading when the server is unreachable, so the failure reads as
         * "cannot reach the server" rather than a browser error page.
         */
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        // The Spectrum font (`.ttf`, 94 KB) is in the shell since eX-Zed can be chosen (49.13): an offline start in eX-Zed draws in it from the first start. Quantum's
        // users download it with the install too; the alternative, a runtime cache, would leave a first offline start in eX-Zed without it.
        globPatterns: ['**/*.{js,css,html,woff2,ttf}'],
        // Moebius's 24 font files stay out of the precache (70.3, M-004: loaded only for that theme) and are cached as they are first used, like the art below.
        globIgnores: ['**/assets/{jura,geologica,ibm-plex-mono}-*.woff2'],
        /**
         * eX-Zed's art (X-006, 50.11; the owner: "Runtime cache is OK"): about 530 KB of pictures (and the finished bar's two SVGs, 57.11b), **not** in the precache, which would make every Quantum user download them for a
         * theme they never pick. They are cached the first time they are drawn (a skin's the first time it is used; the list header, the picker and the vault door likewise) and served
         * from the cache after that. The art is decoration: the layout and the text work without it, so a first offline start in a skin never used online draws without its art, and
         * that is accepted. Moebius's thirteen pictures (70.4, WebP, 7.8 MB together) are cached the same way, one as each skin is first used. The built app's pictures are all under `/assets/` (its icons are in the root); the build never inlines them into the stylesheet (`assetsInlineLimit`).
         */
        runtimeCaching: [
          {
            urlPattern: /\/assets\/(?:[^/?#]+\.(?:png|svg|webp)|(?:jura|geologica|ibm-plex-mono)-[^/?#]+\.woff2)$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'listulator-art',
              // The files are named by content (a hash), so an old build's pictures only age out: a year, and a ceiling above the 44 pictures and 24 fonts there are now.
              expiration: { maxEntries: 96, maxAgeSeconds: 365 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
      devOptions: {
        // Off in dev: a service worker caching a hot-reloading build is a
        // reliable way to spend an afternoon debugging stale assets.
        enabled: false,
      },
    }),
  ],
  // `vite preview` serves the production build, which is the only way to
  // exercise the service worker — so it needs the same API proxy as dev.
  preview: {
    host: '127.0.0.1',
    port: 4173,
    proxy: { '/api': { target: 'http://127.0.0.1:3001', changeOrigin: true } },
  },
  server: {
    // Bind IPv4 explicitly — matching the API server, and avoiding an IPv6
    // (::1) bind that some environments refuse. Use `vite --host` when you
    // need to reach the dev server from another device (e.g. phone testing).
    host: '127.0.0.1',
    port: 5173,
    fs: {
      // The standalone-app storage layer (docs/DECISIONS.md, "Standalone-app
      // distribution") imports the server's schema and migration SQL
      // directly, rather than duplicating them — Vite's dev server otherwise
      // refuses to serve files outside its own workspace root.
      allow: ['..'],
    },
    proxy: {
      // Server runs separately in dev; the SPA talks to it through this proxy
      // so the frontend never needs to know the API's origin.
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
})

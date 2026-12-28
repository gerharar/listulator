import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Self-hosted rather than loaded from a font CDN: this app is meant to be
// self-hosted and to work offline as a PWA, and it shouldn't leak visits to a
// third party. Quantum (Phase 10, task 10.3, D8) needs Inter 300/800 beyond
// the weights already loaded here, and JetBrains Mono for every mono token
// (`--font-mono`, `web/src/styles/quantum/tokens.css`).
import '@fontsource/inter/300.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/inter/800.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import '@fontsource/jetbrains-mono/600.css'
// Generated (gitignored) and hand-written Quantum stylesheets — imported
// only here, never from a file a test imports, since tokens.css doesn't
// exist until `tokens:generate` has run (task 10.3, D9).
import './styles/quantum/tokens.css'
import './styles/quantum/base.css'
// The theme contract and eX-Zed's values for it (Phase 48): inert unless `html` carries `theme-exzed`.
import './styles/theme/fonts.css'
import './styles/theme/contract.css'
// eX-Zed's colour roles per skin (Phase 49, generated from design's tokens): `--zx-*`, scoped to the six `exzed-…` skin keys.
import './styles/theme/exzed-tokens.css'
// Moebius's colours and roles (70.1, generated): inert unless `html` carries `theme-moebius`.
import './styles/theme/moebius-tokens.css'
import './styles/theme/moebius.css'
import './styles/theme/moebius-art.css'
import './styles/theme/moebius-header.css'
import './styles/theme/moebius-heads.css'
import './styles/theme/moebius-windows.css'
import './styles/theme/moebius-controls.css'
import './styles/theme/moebius-rows.css'
import './styles/theme/moebius-float.css'
import './styles/theme/moebius-states.css'
import './styles/theme/moebius-screens.css'
import './styles/theme/exzed.css'
// eX-Zed's solid value for each of Quantum's colour tokens (49.3), after tokens.css so it wins at equal specificity.
import './styles/theme/exzed-colours.css'
// eX-Zed's component foundation (51.1, X-007): the highlight, the dotted outline, the scrim and the dither, kickers, the disabled cursor.
import './styles/theme/exzed-components.css'
// eX-Zed's screen titles, window heads and wordmarks (51.1b, X-007).
import './styles/theme/exzed-titles.css'
// eX-Zed's buttons, the roles and the states (51.2a, X-007).
import './styles/theme/exzed-buttons.css'
// eX-Zed's toggle chips, tabs and facet toggles (51.3, X-007).
import './styles/theme/exzed-chips.css'
// eX-Zed's fields and listboxes (51.4, X-007).
import './styles/theme/exzed-fields.css'
// eX-Zed's triangles: one pixel chevron at every site (57.12h, X1).
import './styles/theme/exzed-triangles.css'
// eX-Zed's checkbox and links (51.5, X-007).
import './styles/theme/exzed-checkbox-links.css'
// eX-Zed's tags, marks and chips (51.6, X-007).
import './styles/theme/exzed-tags.css'
// eX-Zed's helper text: the italic face for placeholders and empty values (D21a).
import './styles/theme/exzed-helpers.css'
// eX-Zed's list rows (51.7, X-007).
import './styles/theme/exzed-rows.css'
// eX-Zed's My Lists (51.8, X-007).
import './styles/theme/exzed-home.css'
// eX-Zed's Preview rows (51.8, X-007).
import './styles/theme/exzed-preview.css'
// eX-Zed's search results (51.8, X-007).
import './styles/theme/exzed-search.css'
// eX-Zed's List Vault rows (51.8, X-007).
import './styles/theme/exzed-vault.css'
// eX-Zed's jump rail rows (51.8, X-007).
import './styles/theme/exzed-rail.css'
// eX-Zed's About rows (51.8, X-007).
import './styles/theme/exzed-about-rows.css'
import './styles/theme/exzed-about-status.css'
import './styles/theme/exzed-list-gutters.css'
import './styles/theme/exzed-layer-gutters.css'
// eX-Zed's popovers (51.9, X-007).
import './styles/theme/exzed-popover.css'
// eX-Zed's notices: toast, banner, error strip and block, refusal (51.10, X-007).
import './styles/theme/exzed-notices.css'
// eX-Zed's spinner, busy list and row pulse (51.11, X-007).
import './styles/theme/exzed-motion.css'
// eX-Zed's helper sheets (51.11, X-007).
import './styles/theme/exzed-sheets.css'
// eX-Zed's type, swept: 16, 24 or 32px at weight 400 everywhere (51.12, X-007).
import './styles/theme/exzed-type.css'
// The List Vault section under the tiles (57.15b, design's X-014 and the VaultShelf card).
import './styles/theme/exzed-vault-shelf.css'
// eX-Zed's skin art (Phase 50): each skin's pictures under its own `data-theme`, so only the active skin's files are requested.
import './styles/theme/exzed-art.css'
import './styles/theme/exzed-description.css'
// What the owner found at his first look (51.13, X-007): hovers eX-Zed had not drawn, a caret, Lotus' focus and a source line.
import './styles/theme/exzed-owner-look.css'
// No 1px line anywhere, and the Platform panel drawn (57.9c and 57.9d, design's D59 to D61).
import './styles/theme/exzed-lines.css'
import './styles/theme/exzed-platform-panel.css'
// The (?) that explains the app, drawn (57.10, rule 6).
import './styles/theme/exzed-help.css'
// The progress bar: a 2px frame, 8px steps, a 2px dither (57.11a, X-008, D22).
import './styles/theme/exzed-progress.css'
import { App } from './App.js'
import { startLocalRuntimeFill, startLocalSourceCopySchedule } from './lib/api.local.js'
import { watchArtScale } from './lib/artScale.js'
import { installContextMenuGuard } from './lib/contextMenu.js'
import { keepIsolationFrameAwake } from './lib/isolationFrame.js'
import { watchPictureBox } from './lib/pictureBox.js'
import { previousRunVersion } from './lib/runVersion.js'
import { traceStartAfterUpdate } from './lib/updateTrace.js'
import { AppErrorBoundary } from './components/quantum/AppErrorBoundary/AppErrorBoundary.js'

installContextMenuGuard()
// Before the app is mounted: the cap must be set before anything that reads it on a resize (M-005).
watchPictureBox()
watchArtScale()

// The desktop app keeps fetched lists' stored copies within their sources' limits (12.4).
if ('__TAURI_INTERNALS__' in window) {
  // Before the first call to the backend can be queued behind a throttled frame (isolationFrame.ts).
  keepIsolationFrameAwake()
  // BL-092, temporary: at the first start of a new version, marks how long it took to come up (remove with `lib/updateTrace.ts`).
  void traceStartAfterUpdate({ previous: previousRunVersion() })
  startLocalSourceCopySchedule()
  // Lists left with lengths still to look up when the app was last open are picked up where they were (15.6).
  void startLocalRuntimeFill()
}

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('#root not found')

// No <BrowserRouter> here: a nested <Router> throws ("You cannot render a
// <Router> inside another <Router>"), and each hosted layer is its own
// sibling <Router> (LegacyRouteHost, task 10.9) — there is no single outer
// router left to provide.
createRoot(rootElement).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
)

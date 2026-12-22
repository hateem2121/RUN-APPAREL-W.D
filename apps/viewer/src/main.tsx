// wdth build: carries both weight (100–900) and width (62–125%) axes, so
// display type can use the 122% width (docs/DESIGN.md § Type). Swapping this for
// the weight-only build silently flattens every headline back to normal width.
import '@run-apparel/ui/archivo.css'
import '@run-apparel/ui/instrument-serif.css'
// tokens + base moved to packages/ui on 2026-09-04 so the public marketing site
// (apps/cms) renders from the SAME design system rather than a second copy of it.
// biome.jsonc bans cross-app imports, so a shared workspace is the only way both
// apps can read one source of truth. ORDER IS LOAD-BEARING — tokens define the
// custom properties base.css, notch.css and page.css read; swap these and every
// var() in the three files below resolves to nothing, which is the exact failure
// mode tokens.test.ts was written for (a dropped declaration is silent).
import '@run-apparel/ui/tokens.css'
import '@run-apparel/ui/base.css'
import '@run-apparel/ui/notch.css'
// The two stand-in faces shared with the website (2026-10-25); page.css names them.
import '@run-apparel/ui/fallback-faces.css'
// The colour change's layer, shared with the website (2026-10-26).
import '@run-apparel/ui/dye.css'
import './styles/page.css'
import { noteLanding, type TrackerWindow } from '@run-apparel/shared'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { registerServiceWorker } from './lib/registerServiceWorker'
import { keepLeavingInstant } from './lib/pageTransition'
import { initErrorTracking } from './lib/sentry'
import { initTelemetry } from './lib/telemetry'
import { initWebVitals } from './lib/webVitals'
import { start3DBootstrap } from './lib/bootstrap3d'
import { preload3DAssets } from './lib/preload3d'
import { diagnostic } from './lib/diagnostic'
import { loadRussian } from './lib/loadRussian'
import { pageLocale } from './lib/locale'

// Before the app can rewrite the address (a colour tap drops its `utm_…`): see `noteLanding`.
noteLanding(window as unknown as TrackerWindow)
initErrorTracking()
initTelemetry()

// Reported when the page is hidden. Not on a flush this ordering happens to
// provide — telemetry.ts's `enqueue()` flushes a `web_vitals` item immediately,
// by name, regardless of which of these two runs first (I2, 2026-09-23).
initWebVitals()

// Offline shell only — no garment is cached, deliberately. The four measured reasons
// are in docs/DECISION-OFFLINE-SCOPE.md, and sw.test.ts asserts the absence.
registerServiceWorker()
/**
 * Never restore a previous scroll position here.
 *
 * The browser default is `'auto'`: on a reload, or on a back-navigation into
 * this document, it puts the visitor back where they were. That is right for a
 * long article and wrong for this page — every arrival is a fresh QR scan of a
 * physical garment tag, and the first thing the visitor must see is the garment.
 * Restoring a scroll drops them into the middle of specifications for a product
 * they have not looked at yet.
 *
 * Paired with the `preventScroll` fix in App.tsx (see its comment): that one
 * removed the scroll this app CAUSED, this one removes the scroll the browser
 * causes. Both were needed — fixing only the first still leaves a reload
 * part-way down.
 *
 * Feature-detected because `scrollRestoration` is not in every engine's History
 * implementation, and a throw here would take the whole bundle down before
 * React mounts.
 */
if ('scrollRestoration' in history) {
  history.scrollRestoration = 'manual'
}

// A website card's picture grows INTO this page; leaving it stays instant (polish MO3, page.css).
keepLeavingInstant()

// The page's language, from its address (lib/locale.ts). The Worker already rewrote it on wear-run.com
// (worker/pageLanguage.ts); this holds it wherever the shell came from another way, the service
// worker's offline copy or the e2e fixture server included.
document.documentElement.lang = pageLocale()

/**
 * A Russian page loads its words before it draws (lib/locale.ts says why they are a chunk of their
 * own). Should the chunk fail, the page draws in English rather than not at all: the garment, its
 * colours and both enquiry buttons still work, and the address still says /ru.
 */
const ready: Promise<unknown> =
  pageLocale() === 'ru'
    ? loadRussian().catch(() => {
        diagnostic('module-load-failed', { reason: 'ru' })
        return undefined
      })
    : Promise.resolve()

const root = createRoot(document.getElementById('root')!)

/**
 * ⚠️ `/render` LIVED HERE UNTIL 2026-08-17 — a bare, chrome-less page mounted
 * instead of <App/> so the shrink robot's headless browser had something to
 * photograph. It went with the automatic photography job it existed for (owner
 * decision; Browser Rendering is billed per session-second). Nothing else ever
 * navigated to it.
 *
 * Removing it also takes ~293 lines and their imports out of the bundle EVERY QR
 * SCAN downloads: the route was chosen by a runtime `pathname` check, so
 * `RenderPage` was a static import and shipped in the entry chunk for every
 * visitor, to serve a path only a robot ever requested.
 */

// Dark-mode grain overlay (hidden in light mode via CSS).
const grain = document.createElement('div')
grain.className = 'grain'
grain.setAttribute('aria-hidden', 'true')
document.body.appendChild(grain)

// Start 3D asset preloads and pre-React 3D bootstrap (dynamic model-viewer import, HDR check,
// and Meshopt WASM warm-up) before `loadRussian()` resolves and before React mounts `<App />`.
// `preload3DAssets()` stays on its own line so `scripts/preload.test.ts` (RO-08) sees it.
preload3DAssets()
start3DBootstrap()

// ErrorBoundary sits INSIDE StrictMode but OUTSIDE App, so a throw anywhere in the
// tree — including the lazily-imported polish layer and <Stage> — lands on the
// branded crash screen rather than an empty <div id="root">. Placing it
// outside StrictMode would also work; inside keeps the double-invoke checks
// applying to the fallback too.
void ready.then(() =>
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  ),
)

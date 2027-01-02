import { defineConfig, devices } from '@playwright/test'
import { FIREFOX_USER_PREFS } from './e2e/firefoxPrefs.mjs'
import { checkoutRoot, foreignServer } from './e2e/portOwner.mjs'

/**
 * Browser tests for the PUBLIC marketing site.
 *
 * ⚠️ WHY THIS EXISTS. Until 2026-09-05 nothing in this repo loaded these pages in a
 * browser. All 54 CMS test files read source text or exercise pure functions, and the
 * viewer's suite never touches `/`, `/products` or `/contact` — so if all three pages
 * had rendered completely blank, every gate in CI would have stayed green. That is the
 * single largest finding in the 2026-09-05 site-pages audit (kept privately).
 *
 * ⚠️ THE PORT IS OWNED BY THIS FILE AND PASSED EXPLICITLY through `webServer.env`, so a
 * mismatch cannot end as a two-minute timeout naming nothing. 4174, one above the
 * viewer's 4173, so both suites can run at once.
 */
const PORT = 4174
const ORIGIN = `http://localhost:${PORT}`

/*
 * ⚠️ A SERVER ANOTHER CHECKOUT STARTED IS NEVER REUSED (29 Nov 2026). Locally `reuseExistingServer`
 * takes whatever answers on 4174, and another session's server, in its own worktree, answered one run:
 * a new test passed 20 of 20 on ITS build. Checked once, in the runner (not in each worker), and not
 * in CI, where the port is always fresh. `e2e/portOwner.mjs` says how a server is judged ours.
 */
if (!process.env.CI && process.env.TEST_WORKER_INDEX === undefined) {
  const foreign = foreignServer(PORT, checkoutRoot(import.meta.dirname))
  if (foreign) throw new Error(foreign)
}

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // CI writes a `blob` report per shard for ci.yml's `e2e` job to merge into one HTML
  // report, kept 14 days (2026-09-29). Until then these traces were retained on failure
  // and then thrown away with the runner: nothing uploaded them.
  reporter: process.env.CI ? [['blob'], ['line']] : 'list',
  use: {
    baseURL: ORIGIN,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    /*
     * ⚠️ HINTING OFF, SO CHROMIUM SETS TEXT AS A VISITOR'S BROWSER DOES (2026-10-05). Headless
     * Chromium's `--font-render-hinting` "affects Skia rendering and whether glyph subpixel
     * positioning is enabled", default `full` (headless/public/switches.h): in CI's image every
     * letter was snapped to whole pixels, so Archivo's 60 zeros at 17px were 600.0px against the
     * Mac's 584.1, and five font checks failed on Linux only and were skipped on PR #128. Measured
     * in CI's image: `none` and `slight` give 584.5px, `full` and the default 600.0. Macs, iPhones,
     * Windows and Android place letters between pixels, so `full` measured a browser no visitor
     * has. The site's body-text caps no longer depend on it either (site.css, `p, li`).
     */
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { args: ['--font-render-hinting=none'] },
      },
    },
    /*
     * Firefox earns its place here rather than doubling the runtime for symmetry: it is
     * the one engine that does NOT support the scroll-driven animation the bar uses, and
     * it renders broken-image alt text differently from the other two. Both behaviours
     * are asserted, so a regression in the fallback path is caught in the engine that
     * actually takes it.
     *
     * ⚠️ It runs with Cross-Origin-Opener-Policy OFF, because that header makes
     * Playwright's Firefox driver lose `page.goto`'s navigation (microsoft/playwright#42731).
     * It hung a navigation in 25 of 40 CI runs. Playwright 1.64.0 fixed that, but with COOP on
     * Firefox still drops the context's dark scheme and 2x screen on every COOP page (400 of
     * 400, 2026-10-12), so it stays off. `e2e/firefoxPrefs.mjs` has the measurements, and says
     * when to remove it.
     */
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        launchOptions: { firefoxUserPrefs: FIREFOX_USER_PREFS },
      },
    },
    /*
     * WebKit, for ONE file: `e2e/fontSwap.spec.ts`. The stand-in font metrics differ between
     * engines (`scripts/calibrate-fallback.mjs` prints the per-engine table), and WebKit is the
     * engine behind iOS Safari, where a QR code scanned off a garment tag opens — and it ignores
     * `ascent-override`. Adding it to every file would double this suite's runtime for no other
     * test's benefit, for the same reason Firefox earns its place above rather than by symmetry.
     */
    {
      name: 'fontswap-webkit',
      testMatch: /fontSwap\.spec\.ts/,
      use: { ...devices['Desktop Safari'] },
    },
    /*
     * WebKit for the menu bar's files: the engine behind iOS Safari, where a QR code scanned
     * off a garment tag opens, and the owner's decision of 2026-09-11 asks for three engines.
     * Scoped to these files for the reason Firefox's comment gives.
     *
     * `consent` joined 2026-10-01: the cookie card now promises a keyboard user's focus never
     * sits under it, which is scroll and focus behaviour, exactly where engines differ, and a
     * first visit from a QR code is a Safari visit. Run once locally before it joined: two of
     * its tests needed Option-Tab, which WebKit uses for links (`tabKey` in the spec).
     *
     * `sportFilter` joined 2026-10-05 (polish S7): the Teamwear page's sport buttons are radios
     * that CSS answers through `:has()`, and choosing a sport on a phone is a Safari visit too.
     * `familyTickets` the same day (polish D3): masks, `@property`, container queries and grid
     * tracks that glide, each newer in Safari than elsewhere, on a Mac's pointer and an iPhone.
     * `productTickets` the same day (polish D3b), for the same parts on the product cards.
     * `orderTimeline` joined 2026-10-05 (polish D4): the order steps are sticky cards whose sink
     * runs on a named scroll timeline, which Safari draws only since 26.
     * `guides` joined 2026-10-05 (polish X22): the site's first table, on a 320px phone, in the
     * engine every iPhone draws with, which until Safari 17 changed how tables were read.
     * `careersForm` joined 2026-10-07 (Phase 2): its "Something else" box opens through `:has()`,
     * as the sport filter does, and an applicant on an iPhone applies in this engine.
     * `aboutFactory` joined 2026-10-09 (the about-factory build): the /about hero, the timeline
     * and the walkthrough are sticky sections on named scroll timelines with ranges (Safari 26),
     * and the photo viewer's swipe is a scroll-snap strip, all of it an iPhone visit.
     * `productsGroups` joined 2026-10-11: a group drawn late by `content-visibility` (Safari 18+)
     * spilled over the next group on a phone, and an iPhone opens /products in this engine.
     * `galleryArrows` the same day (VA-30): a smooth scroll sent somewhere new mid-glide, which each
     * engine carries on its own way, and the arrows a Mac's pointer gets in Safari.
     * `aboutGround` joined 2026-10-17 (home page audit): the light line between the hero and №01
     * was reported on an iPhone, and the rise that opened it runs on a scroll timeline (Safari 26).
     * `productsDrawing` joined 2026-10-21: the cards' other colours wait to be drawn
     * (`content-visibility`, Safari 18+), and how early a lazy picture starts is each engine's own.
     * `navProgress` joined 2026-10-22 (site check-up #3): the silent 2.3–2.8 s taps were measured in
     * Safari on an iPhone, so the loading line that answers them is proven in its engine.
     * `bigText` the same day: twice-size text on a 320px phone ran off the side in WebKit as well.
     * `garmentPrefetch` joined 2026-10-27 (faster-taps Task 6): the speculation rule is held to what
     * each engine says it supports, and most buyers open a garment from an iPhone.
     * `pressedLink` the same day (look B): the tapped link's mark is drawn through `:has()`, as the
     * sport filter's chips are, and a buyer on a Mac taps the bar in Safari.
     */
    // Footer fitting joins WebKit after the 29 October resize-loop reproduction.
    // `photoHeroes` joined 2026-11-28: the company pages' photo heroes, which iPhones see most.
    // `languageNote` joined 2026-11-16: WebKit does not scroll a focused control out from under a
    // fixed card by itself (measured for the cookie card), and the note leans on the fix for that.
    // `journalFilter` joined 2026-11-30 (audit WEB-15): WebKit, like Chromium, placed the chips' hidden
    // radios outside the scrolling row and the Journal was 475-579 px wider than a phone; Firefox did not.
    // `yarnConverter` joined 2026-12-04: the yarn guide's converter, the first guide tool proven in
    // WebKit (its controlled radio chips and `<output>` are what an iPhone visitor uses).
    // `learnPages` joined 2026-12-12: glossary sticky letter bar and `:root:has(.glossary-letters)`
    // scroll-padding focus visibility (WCAG 2.2 SC 2.4.11) during forward and reverse tabbing.
    // `templateDownload` joined 2026-12-12: verifies native `<details>` progressive disclosure and
    // focus/scroll confirmation on Safari/WebKit as well as Chromium and Firefox.
    // `mobileContactBar` joined 2026-12-13: verifies mobile bar scroll-padding, WebKit `focusin`
    // clearance fallback (WCAG 2.2 SC 2.4.11), `:not(:focus-within)` tuck guard, and short-viewport hide.
    // `fieldErrorLiveRegion` joined 2026-12-14: verifies WCAG 2.2 SC 4.1.3 persistent live-region
    // announcements across contact, careers, file pickers, and guide tools on Safari/WebKit.
    // `turnstile` joined 2026-12-15: verifies immediate Sending feedback, pointerdown warm-up,
    // early error/timeout release, and zero plain-visit Cloudflare requests on Safari/WebKit.
    // `catalogFilter` joined 2026-12-15: verifies inline catalog search, Base UI toggle chips,
    // 44px touch targets, keyboard navigation, and no-JS hide across Chromium, Firefox, and WebKit.
    // `photoStageNarrow` joined 2026-12-17: a phone's Safari shows each whole-photo stage once (visual
    // audit: the blurred copy was laid out as a second photo below 900px).
    // `contactLabels` the same day (visual audit): VoiceOver read each form label twice, and VoiceOver
    // reads Safari's tree, so the fields' names are proven in WebKit too.
    // `menuMotion` and `barEdge` joined 24 Dec 2026 (D64): the menu had no exit at all in WebKit, and
    // the bar that leaves on a phone is an iPhone's.
    // `aboutScroll` the same day (D66): the owner saw the About page break on his phone, an iPhone.
    // `zoomAndContrast` joined 30 Dec 2026: the zoomed cards scroll inside themselves in Safari too.
    // `familyLength` joined 2 Jan 2027: an open sample card keeps the keyboard, which Safari does in its own way.
    {
      name: 'webkit',
      testMatch:
        /(quoteList|footerResize|navbar|themeSwitch|siteBar|globe|consent|sportFilter|familyTickets|productTickets|orderTimeline|inquiryLayout|guides|careersForm|aboutFactory|productsGroups|productsDrawing|galleryArrows|aboutGround|navProgress|bigText|garmentPrefetch|pressedLink|languageNote|photoHeroes|journalFilter|yarnConverter|learnPages|templateDownload|mobileContactBar|fieldErrorLiveRegion|turnstile|catalogFilter|photoStageNarrow|contactLabels|menuMotion|barEdge|aboutScroll|zoomAndContrast|familyLength)\.spec\.ts/,
      use: { ...devices['Desktop Safari'] },
    },
  ],
  webServer: {
    command: 'node e2e/prepare.mjs && node e2e/serve.mjs',
    url: ORIGIN,
    // Pinned, not inherited — see PORT above.
    env: { CMS_E2E_PORT: String(PORT) },
    reuseExistingServer: !process.env.CI,
    // The build runs inside this command from a cold checkout, so the budget covers a
    // full `next build`, not just a server start.
    timeout: 240_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
})

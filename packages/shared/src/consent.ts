/**
 * The cookie choice and the five trackers it gates: Google Analytics, Apollo's website
 * visitor tracker, PostHog, (since 2026-11-26) Ahrefs Web Analytics and (since 2026-12-09, on the
 * live site only) the Meta Pixel. Shared, because the website (apps/cms) and the garment pages
 * (apps/viewer) are one origin, `wear-run.com`, so one stored choice must cover both.
 *
 * PostHog joined on 2026-10-04 (owner decision) for ONE job the other two cannot do: session
 * replay and heatmaps, i.e. seeing HOW a buyer uses the 3D page, not just that they came. It
 * had been evaluated and dropped on 2026-08-25 as a fourth layer of counting on a site with
 * no cookies; the cookie question of 2026-09-30 removed the second half of that reason.
 *
 * ⚠️ THIS REVERSED A DECISION. Until 2026-09-30 the site set no cookies at all and said so
 * (owner decision 2026-09-07, Cloudflare Web Analytics only). The owner then asked for
 * Google Analytics and Apollo on every page, behind a choice shown to every visitor. The
 * rule that keeps the old promise as true as it can be: NOTHING here runs, and nothing is
 * stored, until a visitor presses Accept. A plain visit still contacts nobody new.
 *
 * ⚠️ NO DOM TYPES, ON PURPOSE. `apps/shrink` compiles this package without the DOM library,
 * so the browser objects are described structurally (`TrackerWindow`, `ConsentStorage`)
 * and the two apps pass their real `window` and `localStorage` in.
 */

import { AUTOMATION_UA } from './analyticsBeacon.ts'

/** One key, two possible values. Written only when a visitor presses a button. */
export const CONSENT_STORAGE_KEY = 'run-consent'

type ConsentChoice = 'accepted' | 'declined'

/**
 * Public site tags, not secrets: both are printed in the page source of any site that uses
 * them. Read from each vendor's own set-up screen on 2026-09-30.
 */
export const GA_MEASUREMENT_ID = 'G-YBY5G3HQLD'
export const APOLLO_APP_ID = '69ddf8fa0fd941000d64bc24'

/**
 * PostHog's project token: public by design, like the two above. PostHog's docs call it "a
 * public, client-side key", "safe to expose in client-side code" and write-only: it can send
 * events, never read them (posthog.com/docs/feature-flags/installation, read 2026-10-04). The
 * project is on PostHog's US cloud, read through its own API on 2026-10-04; the owner chose to
 * keep it there.
 */
export const POSTHOG_PROJECT_TOKEN = 'phc_koNg9SmLSye49u8trEjUf9kd5cTYUveERNRDYKbW9p5y'
/**
 * ⚠️ POSTHOG IS REACHED THROUGH THE SITE'S OWN ADDRESS, `/rw` (26 Nov 2026, owner's choice): ad
 * blockers refuse PostHog's own hosts, and PostHog put the loss at 10-30% of events. Both Workers
 * pass `/rw/*` on to PostHog's US hosts (apps/cms/posthogProxy.mjs, which must name the same
 * path; its test pins the two). A RELATIVE address, as PostHog's proxy reference suggests: it is
 * the page's own origin, so `'self'` in both policies admits it and PostHog's hosts leave them.
 * Off the real site the request goes to that host's `/rw` and finds nothing, which is right: no
 * one there should load PostHog.
 *
 * `ui_host` is PostHog's own app: without it, PostHog's docs say, the toolbar and the replay
 * player break when `api_host` is a proxy. No visitor loads anything from it.
 */
const POSTHOG_PROXY_PATH = '/rw'
export const POSTHOG_API_HOST = POSTHOG_PROXY_PATH
export const POSTHOG_UI_HOST = 'https://us.posthog.com'

/**
 * Ahrefs Web Analytics joined on 2026-11-26 (owner decision), under the same Accept as the
 * other three, so Ahrefs' free plan shows visits beside its site audit. Its `data-key` is a
 * public site tag like the ones above: it goes on the `<script>` element of every page that
 * uses it (Ahrefs project settings → Web Analytics, read 2026-11-26).
 *
 * Read out of its script (analytics.js, 7,274 bytes, 2026-11-26): it sends to
 * `<its own origin>/api/event` with `Content-Type: text/plain` (no CORS preflight), keeps no
 * cookie and touches neither localStorage nor sessionStorage, and sends nothing on `localhost`
 * or from an automated browser (`navigator.webdriver`). It finds its key through
 * `document.currentScript`, so it must be a real `<script src>` carrying `data-key`, which is
 * how `startAhrefs` adds it. Ahrefs' help (about-ahrefs-web-analytics, 12 Oct 2026): "uses no
 * cookies", free up to 1M events a month per site.
 */
export const AHREFS_ANALYTICS_KEY = 'oY2SvYisD3eLxX6gb5IkrQ'

/**
 * The Meta Pixel joined on 2026-12-09 (owner decision, plan reviewed to no gaps), under the same
 * Accept, so Facebook and Instagram ads can be judged by inquiries. Its ID is public like the tags
 * above (Business Suite → Datasets and pixels, dataset "wear-run.com", created 2026-12-09 with
 * automatic advanced matching, automatic events and AI page details OFF in Events Manager).
 *
 * Measured on 2026-12-09 (Chromium, fbevents 2.9.444, every event request blocked before it left):
 * it loads `connect.facebook.net/en_US/fbevents.js` and `/signals/config/<id>`, sends every event
 * as an image request to `www.facebook.com/tr/`, keeps the `_fbp` cookie (90 days; `_fbc` too, also
 * 90 days, when the visit came from an ad with `?fbclid=`, re-measured live the same day) and
 * `lastExternalReferrer` / `lastExternalReferrerTime` in localStorage, and counts a move between
 * pages without a reload (`history.pushState`) as a PageView by itself. ⚠️ It sent NOTHING to a
 * browser announcing `HeadlessChrome` or `navigator.webdriver`, so a browser test can only check
 * the calls this file makes, never Meta's own requests.
 *
 * Only three things ever reach it (owner's choice, 2026-12-09): PageView, `Lead` for a sent
 * inquiry and `Contact` for a tap on the WhatsApp, phone or email link (`META_EVENTS`). Never a
 * name, an email or what is typed: no advanced matching, and `autoConfig` off, which stops it
 * reading buttons and page details (Meta's "Advanced" guide, read 2026-12-09).
 */
export const META_PIXEL_ID = '1448198843963792'

/** The site's own event names that Meta hears, and what Meta calls them. Nothing else is sent. */
export const META_EVENTS: Readonly<Record<string, string>> = Object.freeze({
  inquiry_sent: 'Lead',
  contact_click: 'Contact',
})

const GA_SCRIPT = 'https://www.googletagmanager.com/gtag/js'
const APOLLO_SCRIPT = 'https://assets.apollo.io/micro/website-tracker/tracker.iife.js'
// The file PostHog's own snippet loads, through the site's address (`/static/*` goes to its
// asset host: posthogProxy.mjs).
const POSTHOG_SCRIPT = `${POSTHOG_PROXY_PATH}/static/array.js`
const AHREFS_HOST = 'https://analytics.ahrefs.com'
const META_SCRIPT = 'https://connect.facebook.net/en_US/fbevents.js'

/**
 * The hosts each page's Content-Security-Policy must admit for the trackers to work. Both
 * policies (`apps/cms/publicViewerHeaders.mjs`, `apps/viewer/scripts/csp.mjs`) read this
 * list, so the two cannot drift apart.
 *
 * Google's are the ones its own CSP guide for Analytics 4 names; regional collection uses
 * sub-hosts, hence the wildcards. ⚠️ Plus `www.google.com`, EXACTLY: GA4 began sending some
 * hits to `www.google.com/g/collect`, and the garment page refused one on 2026-10-13 (Sentry
 * VIEWER-F). The guide (updated 2026-09-18) says `*.google.com`; that would also admit
 * `docs.google.com`, where a Google Form could receive data an injected script sent it, so
 * the policy names the one host GA4 used (`consent.test.ts`). Apollo's were read out of its script on 2026-09-30:
 * loaded from `assets.apollo.io`, reporting to `aplo-evnt.com`.
 *
 * ⚠️ `d-code.liadm.com` IS LEFT OUT DELIBERATELY. Apollo's script loads it (LiveIntent)
 * when Apollo's server says it may, to fetch a hashed copy of the visitor's email address:
 * identifying a person, not a company. The owner chose company-level tracking only. With
 * the host absent the browser refuses that script whatever the server answers; Apollo's
 * code catches the failure and still reports the visit. `consent.test.ts` pins the absence.
 *
 * ⚠️ POSTHOG NEEDS NO HOST HERE SINCE 26 NOV 2026. Until then the policies named its two exact
 * hosts (`us-assets.i.posthog.com` for code, `us.i.posthog.com` for sending; never the
 * `*.posthog.com` its CSP guide suggests, which would admit code served for ANY PostHog project,
 * as the commit review of 2026-10-04 said). Now it loads and sends through `/rw` on the page's own
 * origin (POSTHOG_PROXY_PATH), which `'self'` admits, so both hosts are gone: a page can no longer
 * reach PostHog any other way. `consent.test.ts` pins their absence.
 *
 * Its recorder starts a worker from a `blob:` address; both pages' `worker-src 'self' blob:`
 * already allows that, for the 3D decoders.
 *
 * Ahrefs' is its one exact host, `analytics.ahrefs.com`: it loads from there and sends there.
 *
 * Meta's are its two exact hosts as measured on 2026-12-09 (META_PIXEL_ID): code from
 * `connect.facebook.net`, which Meta's "Advanced" guide names for a CSP, and events as images to
 * `www.facebook.com`. No fetch, beacon or XHR was seen, so it gets no `connect-src`.
 */
export const TRACKER_CSP = {
  script: [
    'https://www.googletagmanager.com',
    'https://assets.apollo.io',
    'https://analytics.ahrefs.com',
    'https://connect.facebook.net',
  ],
  connect: [
    'https://*.google-analytics.com',
    'https://*.analytics.google.com',
    'https://*.googletagmanager.com',
    'https://www.google.com',
    'https://aplo-evnt.com',
    'https://analytics.ahrefs.com',
  ],
  img: [
    'https://*.google-analytics.com',
    'https://*.googletagmanager.com',
    'https://www.facebook.com',
  ],
} as const

/** Dispatched on `document` to show the choice again (the privacy page's button does it). */
export const CONSENT_OPEN_EVENT = 'run:consent-open'

/**
 * Dispatched on `document` by the question after Accept or Decline, so the privacy
 * page's button (`ConsentChange.tsx`) can ask `questionAvailable` again: under Global Privacy
 * Control a Decline that needs no reload (made before the trackers started) leaves nothing to
 * reopen, and a button that then did nothing is the failure `CONSENT_COPY.change` warns of (fresh
 * review, 9 Dec 2026). Since 17 Dec 2026 the garment pages' question sends it too, and the language
 * note waits for it (`startLanguageNote`, languageNote.ts) so it is never drawn over the question.
 */
export const CONSENT_ANSWERED_EVENT = 'run:consent-answered'

/**
 * Dispatched on `document` by `ConsentBanner` whenever its open state changes (`detail: { open }`),
 * so `MobileContactBar` can step aside without running a document-wide `MutationObserver`.
 */
export const CONSENT_VISIBILITY_EVENT = 'run:consent-visibility'

/**
 * The words on the choice, in one place so the website and the garment pages cannot say
 * different things. The privacy page (`apps/cms`, `/privacy`) explains the detail; this is
 * the short form a visitor reads before deciding.
 *
 * Approved by the owner on 2026-09-30, and with PostHog named on 2026-10-04.
 * ⚠️ SHORT SINCE 2026-12-09 (owner's choice, Meta Pixel): the first Meta wording (285 characters)
 * broke the garment card's three layout rules (5 lines at 1024px, 78.75 of 72px on a sideways phone,
 * the garment's name under the card); this one (167) passed all three in four engines.
 * ⚠️ TWO LEVELS SINCE 2026-12-17 (owner-approved words, visual audit theme C): on a phone's first
 * screen the top bar, this card and the inquiry bar covered 41% of a garment page. The card now
 * says what the visit is used for, ads included, and that nothing is stored until the visitor
 * chooses; its link, `more`, goes to `/privacy#cookies`, the paragraph that names all five
 * services and what each learns (CNIL, "Que dit la loi ?", read 17 Dec 2026: a first level for
 * each purpose, a second for the detail and the list). It must stay TRUE, and that paragraph must
 * keep naming every service the Accept starts (`consent.test.ts`, `apps/cms/e2e/consent.spec.ts`).
 */
export const CONSENT_COPY = {
  label: 'Cookie choice',
  text: 'May we count your visit and use it for our ads? Nothing is stored until you choose.',
  accept: 'Accept',
  decline: 'Decline',
  more: 'Who counts it',
  /**
   * The footer link that brings the question back, on every page of both hosts. It sends
   * `CONSENT_OPEN_EVENT` as a CANCELABLE event and the banner cancels it, so the link can
   * tell "a question opened here" (stay put) from "nothing was listening" (an automated
   * browser, where the banner is absent on purpose): then it goes to `/privacy#cookies`
   * as an ordinary link. A control that silently did nothing would be the worst way to
   * fail at "withdrawing is as easy as giving".
   */
  change: 'Cookies',
} as const

/** The part of `Storage` this file uses. */
export interface ConsentStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
  key(index: number): string | null
  readonly length: number
}

/**
 * ⚠️ FAILS CLOSED. Only the exact word `accepted` starts a tracker; anything else that is
 * not `declined` reads as "no choice yet", so the visitor is asked again. Same shape as
 * `parseSearchVisibility` in the CMS: a typo can never open what it guards.
 */
export function parseConsent(raw: unknown): ConsentChoice | null {
  return raw === 'accepted' || raw === 'declined' ? raw : null
}

const NO_STORAGE: ConsentStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
  key: () => null,
  length: 0,
}

/**
 * The browser's storage, or a stand-in that keeps nothing.
 *
 * ⚠️ TOUCHING `window.localStorage` CAN ITSELF THROW (Safari with storage blocked, some
 * embedded browsers), before any method is called, so the access is what gets wrapped.
 * With the stand-in the visitor is simply asked on each page and nothing is remembered.
 */
export function safeStorage(get: () => ConsentStorage): ConsentStorage {
  try {
    return get() ?? NO_STORAGE
  } catch {
    return NO_STORAGE
  }
}

/** A storage that throws (private mode, blocked storage) reads as no choice. */
export function readConsent(storage: ConsentStorage): ConsentChoice | null {
  try {
    return parseConsent(storage.getItem(CONSENT_STORAGE_KEY))
  } catch {
    return null
  }
}

/**
 * Whether the browser sends Global Privacy Control (owner decision, 9 Dec 2026). The W3C spec
 * (w3c.github.io/gpc, read 2026-12-09) defines `navigator.globalPrivacyControl` as a read-only
 * boolean, sent with every request as `Sec-GPC: 1`. ⚠️ ONLY THE EXACT `true` COUNTS: a browser
 * without it has no property (undefined), and the header is never read here because the question
 * is drawn in the browser, never on the server.
 *
 * No vendor here reads it for us: PostHog's `respect_dnt` names only Do Not Track, and neither
 * Google's consent-mode guide nor Meta's Pixel docs mention it (read 2026-12-09). So the site
 * honours it by never loading them.
 *
 * Typed `unknown` because the DOM library's `Navigator` has no such field yet, and `apps/shrink`
 * compiles this package without the DOM library at all.
 */
export function sendsGpc(nav: unknown): boolean {
  return (
    (nav as { globalPrivacyControl?: unknown } | null | undefined)?.globalPrivacyControl === true
  )
}

/**
 * The answer that applies on this page. ⚠️ A STORED ANSWER WINS OVER GPC (owner's choice,
 * 9 Dec 2026): a visitor who pressed Accept keeps it until they press Decline. With no stored
 * answer, GPC reads as Decline, which is never written down: "nothing is stored until you choose"
 * stays true, and switching GPC off brings the question back.
 */
export function effectiveConsent(storage: ConsentStorage, nav: unknown): ConsentChoice | null {
  const stored = readConsent(storage)
  if (stored !== null) return stored
  return sendsGpc(nav) ? 'declined' : null
}

/**
 * Whether the question may be opened by hand (the footer's "Cookies" link, the privacy page's
 * button). Under GPC only a visitor who accepted may open it, so they can withdraw; everyone else
 * with GPC has nothing to answer, the link goes on to `/privacy#cookies`, which explains why, and
 * the privacy page's button is hidden (owner's choice, 9 Dec 2026).
 */
export function questionAvailable(storage: ConsentStorage, nav: unknown): boolean {
  return !sendsGpc(nav) || readConsent(storage) === 'accepted'
}

/**
 * `/.well-known/gpc.json`, the spec's optional "GPC support resource" (owner's choice, 9 Dec 2026):
 * `gpc: true` says this origin knows the signal and honours it. `lastUpdate` is the day that became
 * true; change it only when the handling changes.
 */
export const GPC_SUPPORT = Object.freeze({ gpc: true, lastUpdate: '2026-12-09' })

export function writeConsent(storage: ConsentStorage, choice: ConsentChoice): void {
  try {
    storage.setItem(CONSENT_STORAGE_KEY, choice)
  } catch {
    /* storage unavailable: the choice still holds for this page view */
  }
}

interface TrackerScript {
  src: string
  async: boolean
  onload: (() => void) | null
  /** Only Ahrefs needs an attribute (`data-key`); a test's stand-in may leave it out. */
  setAttribute?(name: string, value: string): void
}

/**
 * Named events asked for between Accept and the trackers' start: sent after the tag starts,
 * never before its consent default. The queue is also the wait's identity (`startTrackers`),
 * and carries `boot` so a lead event firing during `TRACKERS_DELAY_MS` starts the trackers at once.
 */
type PendingTrackers = [string, Record<string, string>][] & {
  boot?: () => void
  release?: () => void
}

/** The longest each tracker waits for an idle moment before starting anyway. */
export const TRACKERS_IDLE_TIMEOUT_MS = 2000
/** How long after Accept the first tracker may start: past a visitor's first taps (`startTrackers`). */
export const TRACKERS_DELAY_MS = 3000
/**
 * Spacing between tracker boot steps when `requestIdleCallback` is absent (iOS Safari).
 * A 0 ms fallback queued GA4, Apollo, PostHog, Ahrefs, and Meta back-to-back during 3D decode.
 */
export const TRACKERS_STEP_FALLBACK_MS = 600
/** Bounded ceiling for deferring tracker startup while initial 3D load finishes. */
export const TRACKERS_DEFER_MAX_MS = 8000

/** Queued PostHog event waiting for `array.js` to finish loading or for page exit. */
interface QueuedPostHogEvent {
  name: string
  props: Record<string, unknown>
  sent: boolean
  beacon: boolean
}

/** The part of `window` the trackers touch. */
export interface TrackerWindow {
  dataLayer?: unknown[]
  /** Apollo's own; what `onLoad` returns is its business (a promise today), so it is not typed. */
  trackingFunctions?: { onLoad(options: { appId: string }): unknown }
  /** PostHog's queue until its script arrives; its script replaces it with the real thing. */
  posthog?: unknown
  /** Meta's queue until its script arrives (`startMeta`), then its script's own `fbq`. */
  fbq?: unknown
  _fbq?: unknown
  runTrackersStarted?: boolean
  /** Set while the trackers wait for an idle moment; `cancelTrackers` clears it. */
  runTrackersPending?: PendingTrackers
  /** Set while initial 3D load is active so `startTrackers` waits up to `TRACKERS_DEFER_MAX_MS`. */
  runTrackersDeferred?: boolean
  /** Pre-boot PostHog queue, flushed on `array.js` load or via `/rw/capture/` beacon on exit. */
  runPostHogQueue?: QueuedPostHogEvent[]
  /** Guards against binding `pagehide` / `visibilitychange` beacon flush listeners twice. */
  runPostHogFlushBound?: boolean
  /** Where this page load began, in page memory only (`noteLanding`); null once a Decline forgot it. */
  runLanding?: { path: string; search: string } | null
  performance?: { getEntriesByType?(type: 'navigation'): readonly { type?: string }[] }
  /** Ephemeral fallback UUIDs for first-time accepter exit beacons before `array.js` persists IDs. */
  runPostHogFallbackId?: { distinctId: string; sessionId: string }
  /** Absent in some browsers, and in a test that does not care. */
  requestIdleCallback?(callback: () => void, options?: { timeout: number }): number
  setTimeout?(callback: () => void, ms: number): number
  addEventListener?(type: string, listener: () => void): void
  fetch?(
    input: string,
    init?: {
      method?: string
      headers?: Record<string, string>
      body?: string
      keepalive?: boolean
    },
  ): unknown
  localStorage?: Pick<ConsentStorage, 'getItem'>
  sessionStorage?: Pick<ConsentStorage, 'getItem' | 'setItem' | 'removeItem'> &
    Partial<Pick<ConsentStorage, 'key' | 'length'>>
  crypto?: {
    randomUUID?(): string
    getRandomValues?(array: Uint8Array): Uint8Array
  }
  document: {
    createElement(tag: 'script'): TrackerScript
    head: { appendChild(node: TrackerScript): unknown }
    visibilityState?: string
    cookie?: string
    referrer?: string
    addEventListener?(type: string, listener: () => void): void
  }
  /** Where the page is being served from; absent in a test that does not care. */
  location?: { hostname: string; href?: string; pathname?: string; search?: string }
  /** For Global Privacy Control (`sendsGpc`) and `sendBeacon`; absent in a test that does not care. */
  navigator?: unknown
}

/** The one hostname whose visits are real visitors'. Every other host forwards here. */
const LIVE_HOSTNAME = 'wear-run.com'

/** Google's `gtag()`, writing to this window's queue. */
function gtagOn(win: TrackerWindow): (...args: unknown[]) => void {
  const queue: unknown[] = win.dataLayer ?? []
  win.dataLayer = queue
  // gtag.js accepts only real `arguments` objects in this queue; a plain array is ignored.
  return function gtag(..._args: unknown[]) {
    // biome-ignore lint/complexity/noArguments: gtag.js requires the Arguments object itself
    queue.push(arguments)
  }
}

function loadScript(win: TrackerWindow, src: string, onload: (() => void) | null = null): void {
  const script = win.document.createElement('script')
  script.src = src
  script.async = true
  script.onload = onload
  win.document.head.appendChild(script)
}

/**
 * What PostHog is started with. Every privacy setting is written here rather than left to
 * PostHog's project settings, so a click in its dashboard cannot widen what this site sends.
 *
 * - `defaults` is the settings snapshot PostHog's install guide names (read 2026-10-04).
 * - `person_profiles: 'identified_only'`: this site never names a visitor, so no person
 *   profile is ever made. Visits stay anonymous.
 * - `capture_exceptions: false`: errors are Sentry's job. The project setting had exception
 *   capture ON; an explicit `false` here wins over it (read in array.js 1.435.8: the
 *   project's value is used only when this one is left out).
 * - `disable_surveys: true`: no survey is planned, so its script is never fetched.
 * - `maskAllInputs`: what a visitor types into the contact form is replaced with `*` in the
 *   browser, before anything is sent. It is PostHog's default; stated so it cannot be lost.
 * - NO CONSOLE, NO NETWORK IN A RECORDING (PRIV-01, engineering audit of 29 Nov 2026). Left
 *   unset, three things follow PostHog's project settings, so a dashboard click would start
 *   sending the browser console and every request's timing (and could add headers and bodies)
 *   with each replay. Each is pinned here, read in PostHog's own recorder code, version 1.456.0,
 *   on 30 Nov 2026 (`us-assets.i.posthog.com/static/posthog-recorder.js`, which the page loads
 *   on demand):
 *   - `enable_recording_console_log: false`: the recorder uses this value whenever it is set,
 *     and the project's `consoleLogRecordingEnabled` only when it is not.
 *   - `session_recording.recordHeaders` / `recordBody: false`: each is on only when it is not
 *     `false` here AND is on here or in the project, so `false` here always wins.
 *   - `capture_performance.network_timing: false`: the project's network timing is used only
 *     when this one is not a boolean. Web vitals are a separate switch and stay ON.
 *   The privacy page never claimed console or network capture, so its PostHog paragraph stays
 *   true as written.
 * - `capture_performance.web_vitals_attribution`: web vitals stay ON and now carry their
 *   attribution, i.e. the LCP timing breakdown (server, network, render delay), which element
 *   and which handler an INP came from, and which elements shifted for CLS. WHY (measured
 *   3 Nov 2026): 16 Android Chrome visitors in Pakistan had a p75 first paint of 5.8 s (32
 *   samples, 30 days) while a throttled lab phone painted in 1.1-1.8 s; the breakdown tells
 *   server, network and page apart, which no lab run here can. Source: posthog-js
 *   `packages/browser/src/entrypoints/web-vitals-with-attribution.ts` (read 3 Nov 2026),
 *   "Enable via: capture_performance: { web_vitals_attribution: true }"; the attribution build
 *   is about 12 KB against 6 KB. This page loads `array.js` from PostHog's assets host, which is
 *   always the current release, so the `onINP` Map memory leak fixed in posthog-js issue #2949
 *   (closed Jan 2026) is already in what visitors get.
 *
 * ⚠️ ONLY THE REAL SITE IS RECORDED, the rule `startTrackers` applies to Google below.
 * Anywhere else PostHog still loads (so a browser test can see that Accept started it) but
 * is opted out from the first moment and never records: nothing is sent from a developer's
 * machine or a test run. An unknown host counts as "elsewhere".
 */
export function posthogConfig(hostname: string | undefined): Record<string, unknown> {
  const config: Record<string, unknown> = {
    api_host: POSTHOG_API_HOST,
    ui_host: POSTHOG_UI_HOST,
    defaults: '2026-05-30',
    person_profiles: 'identified_only',
    capture_exceptions: false,
    disable_surveys: true,
    session_recording: { maskAllInputs: true, recordHeaders: false, recordBody: false },
    enable_recording_console_log: false,
    capture_performance: { web_vitals: true, web_vitals_attribution: true, network_timing: false },
  }
  if (hostname === LIVE_HOSTNAME) return config
  return { ...config, opt_out_capturing_by_default: true, disable_session_recording: true }
}

/**
 * Start the three trackers. Call ONLY after the visitor has accepted.
 *
 * ⚠️ THEY START WHEN THE BROWSER IS IDLE, NOT AT THE TAP. Measured 3 Nov 2026 (live site,
 * Chromium, CPU x4, 360 px): right after the Accept tap the page fetched about 200 KB of
 * PostHog over 5 files, Google's gtag/js (178 KB) and Apollo's tracker (about 5 KB), and spent
 * 152 ms (home) and 401 ms (/products) in long tasks over the next 8 s, the longest 280 ms,
 * exactly when a visitor makes their first taps. `requestIdleCallback` waits for a quiet
 * moment, with a 2 s ceiling so no visit is lost; browsers without it get a timer.
 * `runTrackersStarted` stays false until the scripts are really added, so Decline in between
 * (`cancelTrackers`) needs no reload.
 *
 * Both are added from bundled code rather than pasted as the vendors' inline snippets: an
 * inline script would need a hash in the garment pages' policy and a nonce on the website's,
 * and a script this file adds needs neither, only its host (`TRACKER_CSP`).
 *
 * ⚠️ `consent default` IS QUEUED BEFORE `config`, AND THAT ORDER IS THE PRIVACY SETTING.
 * Google reads the default only if it is already in the queue when the tag configures.
 * Analytics is granted because this runs after Accept; the three advertising uses stay
 * denied for good, because the owner wants visitor counts, not advertising.
 */
export function startTrackers(win: TrackerWindow): void {
  if (win.runTrackersStarted || win.runTrackersPending) return
  captureVisitSource(win)

  // ⚠️ 3 SECONDS, THEN ONE TRACKER PER QUIET MOMENT (4 Nov 2026). Waiting only for the first idle
  // moment (#312) moved nothing: the page is quiet 0.1-0.2 s after the tap, and each tracker's
  // start-up is its own work wherever it lands. Measured live that day (Chromium, CPU x4, beacons
  // blocked): Google's tag 135-152 ms busy, PostHog 134-137 ms, Apollo none, and with all three at
  // once /products was busy 370-470 ms in the 8 s after Accept. So the first starts 3 s after Accept
  // and each of the others in a later idle moment, which keeps every one in a task of its own,
  // as web.dev's "Optimize long tasks" (updated 19 Dec 2024) asks: split the work, yield between.
  // Google goes first, so a visit is counted soonest. A visitor who leaves inside 3 s of Accept is
  // not counted; that is the price.
  // ⚠️ NO CANCEL CALL, ON PURPOSE. The queue is the whole sequence's identity: a Decline deletes
  // it, so every step still waiting finds another queue, or none, and does nothing. Handles and
  // cancelIdleCallback/clearTimeout put the viewer's scripts 103 B (gzip) over budget in CI.
  const pending: PendingTrackers = []
  win.runTrackersPending = pending
  // Meta's queue starts INSIDE startGoogle (an event waiting there must reach it too); only its
  // file waits for the last quiet moment. PostHog runs ahead of Apollo so delayed boot is less
  // likely to miss early lead events or lose external referrer attribution.
  const steps = [startGoogle, startPostHog, startApollo, startAhrefs, loadMetaScript]
  const next = (i: number) => {
    const run = () => {
      if (win.runTrackersPending !== pending) return
      steps[i]?.(win, pending)
      if (i < steps.length - 1) next(i + 1)
      else delete win.runTrackersPending
    }
    if (win.requestIdleCallback) win.requestIdleCallback(run, { timeout: TRACKERS_IDLE_TIMEOUT_MS })
    else if (win.setTimeout) win.setTimeout(run, TRACKERS_STEP_FALLBACK_MS)
    // Nothing to wait with (a test window): start now.
    else run()
  }
  let booted = false
  let delayElapsed = false
  const boot = () => {
    if (booted || win.runTrackersPending !== pending) return
    booted = true
    next(0)
  }
  pending.boot = boot
  pending.release = () => {
    if (delayElapsed) boot()
  }
  if (win.setTimeout) {
    win.setTimeout(() => {
      delayElapsed = true
      if (!win.runTrackersDeferred) boot()
      else win.setTimeout?.(boot, TRACKERS_DEFER_MAX_MS - TRACKERS_DELAY_MS)
    }, TRACKERS_DELAY_MS)
  } else {
    boot()
  }
}

/**
 * Mark initial 3D load as in progress so `startTrackers` waits for `releaseTrackers`
 * (bounded by `TRACKERS_DEFER_MAX_MS`) instead of booting third-party scripts mid-decode.
 */
export function deferTrackers(win: TrackerWindow): void {
  win.runTrackersDeferred = true
}

/**
 * Signal that initial 3D load finished (or fell back). If `TRACKERS_DELAY_MS` already
 * elapsed while deferred, waiting trackers begin immediately.
 */
export function releaseTrackers(win: TrackerWindow): void {
  win.runTrackersDeferred = false
  win.runTrackersPending?.release?.()
}

/**
 * Stop trackers that were accepted but have not all started yet. A Decline before the first has
 * started loaded nothing, so nothing needs undoing and no reload; after it, the rest never load.
 */
export function cancelTrackers(win: TrackerWindow): void {
  delete win.runTrackersPending
  win.runLanding = null
  delete win.runPostHogFallbackId
  if (win.runPostHogQueue) win.runPostHogQueue.length = 0
  try {
    const session = win.sessionStorage
    session?.removeItem(ATTRIBUTION_STORAGE_KEY)
    // The website's own inquiry-source note (apps/cms/src/lib/inquiryAttribution.ts), only after
    // Accept since 19 Dec 2026 (owner): Decline takes it away with the rest.
    session?.removeItem('run:attribution')
    // PostHog's per-visit store (`register_for_session`) is sessionStorage `ph_<token>_posthog`
    // (read in array.js, 19 Dec 2026), which `forgetTrackers` (localStorage, cookies) never reaches.
    const doomed: string[] = []
    for (let index = 0; index < (session?.length ?? 0); index += 1) {
      const key = session?.key?.(index)
      if (key && isPostHogName(key)) doomed.push(key)
    }
    for (const key of doomed) session?.removeItem(key)
  } catch {
    /* sessionStorage blocked or unavailable */
  }
}

/** Google's tag, then the taps queued while it waited, in the order they were made. */
function startGoogle(win: TrackerWindow, pending: PendingTrackers): void {
  win.runTrackersStarted = true

  const gtag = gtagOn(win)
  gtag('consent', 'default', {
    analytics_storage: 'granted',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  })
  gtag('js', new Date())
  /*
   * ⚠️ ONLY THE REAL SITE COUNTS AS A REAL VISIT. Read from the owner's Analytics on
   * 2026-09-30, before the tag had even deployed: 13 "users", all from hostName
   * `localhost`, which was this project's own checking. Everywhere that is not exactly the
   * live hostname marks itself `traffic_type: internal`, the parameter Analytics' built-in
   * internal-traffic filter drops (Admin → Data filters; it must be set to Active). An
   * unknown host counts as internal: counting too little is the safe mistake.
   */
  if (win.location?.hostname === LIVE_HOSTNAME) gtag('config', GA_MEASUREMENT_ID)
  else gtag('config', GA_MEASUREMENT_ID, { traffic_type: 'internal' })
  loadScript(win, `${GA_SCRIPT}?id=${GA_MEASUREMENT_ID}`)
  // ⚠️ META'S QUEUE BEFORE THE WAITING EVENTS ARE SENT, NOT IN A LATER STEP. `inquiry_sent` fires on
  // the page after Send, before the 3 s delay has run out, so it waits here; emptied into Google
  // alone, it would never reach Meta as a Lead (plan review, 2026-12-09).
  startMeta(win)
  // Drain queued taps into Google and Meta; PostHog leads were already placed in `runPostHogQueue`
  // at the moment of the tap so a fast exit before the 3 s boot delay can still flush via beacon.
  for (const [name, params] of pending.splice(0)) {
    gtagOn(win)('event', name, params)
    metaEvent(win, name)
  }
}

/** Meta's `fbq`, or null when it has not started on this page (no Accept, or not the live site). */
type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void
  queue: unknown[]
  push: unknown
  loaded: boolean
  version: string
}
function metaOn(win: TrackerWindow): Fbq | null {
  return typeof win.fbq === 'function' ? (win.fbq as Fbq) : null
}

/**
 * Meta's queue and its three set-up calls, in the order Meta's guides give: `autoConfig` off before
 * `init`, `init` with no third argument (that is where advanced matching would go), then the
 * PageView. The stand-in does what Meta's own snippet does, written here so no inline script is
 * needed: calls wait in `queue` until `fbevents.js` arrives and sets `callMethod`.
 *
 * ⚠️ ONLY ON THE LIVE SITE. Anywhere else (a developer's machine, a preview, a test) Meta never
 * starts, so no test run can reach the real dataset. (Google still loads there, marked
 * `traffic_type: internal`; PostHog loads opted out.)
 */
function startMeta(win: TrackerWindow): void {
  if (win.location?.hostname !== LIVE_HOSTNAME || metaOn(win)) return
  const fbq = function () {
    // biome-ignore lint/complexity/noArguments: Meta's queue holds the Arguments object, as its snippet does
    if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments as unknown as unknown[])
    // biome-ignore lint/complexity/noArguments: Meta's queue holds the Arguments object, as its snippet does
    else fbq.queue.push(arguments)
  } as Fbq
  fbq.queue = []
  fbq.push = fbq
  fbq.loaded = true
  fbq.version = '2.0'
  win.fbq = fbq
  if (!win._fbq) win._fbq = fbq
  fbq('set', 'autoConfig', false, META_PIXEL_ID)
  fbq('init', META_PIXEL_ID)
  fbq('track', 'PageView')
}

/** Meta's file, last: until it arrives `fbq` only queues. Nothing to load where Meta did not start. */
function loadMetaScript(win: TrackerWindow): void {
  if (metaOn(win)) loadScript(win, META_SCRIPT)
}

/** One of the site's events, for Meta, if it is one of the three Meta hears (`META_EVENTS`). */
function metaEvent(win: TrackerWindow, name: string): void {
  const metaName = Object.hasOwn(META_EVENTS, name) ? META_EVENTS[name] : undefined
  if (metaName) metaOn(win)?.('track', metaName)
}

/** Meta's GDPR guide: `revoke` stops a running Pixel sending, for the moments before the reload. */
function revokeMeta(win: TrackerWindow): void {
  metaOn(win)?.('consent', 'revoke')
}

function startApollo(win: TrackerWindow): void {
  // Apollo's own snippet adds a random `nocache` value; kept, so its script is never stale.
  const nocache = Math.random().toString(36).substring(7)
  loadScript(win, `${APOLLO_SCRIPT}?nocache=${nocache}`, () => {
    // ⚠️ APOLLO'S START-UP CAN FAIL, AND NOBODY ELSE HOLDS ITS PROMISE. Its script reads
    // `localStorage` first, and a browser that blocks site storage refuses: "SecurityError: The
    // operation is insecure." (Sentry VIEWER-K, 2 events: 1 Nov and 21 Nov 2026, both touch
    // devices, both after Accept). `onLoad` is asynchronous, so the refusal is a rejected promise;
    // the try is for a version that throws at once. The tracker cannot count that visitor either
    // way, so there is nothing to do but not report it as our error.
    try {
      Promise.resolve(win.trackingFunctions?.onLoad({ appId: APOLLO_APP_ID })).catch(() => {})
    } catch {}
  })
}

function startPostHog(win: TrackerWindow): void {
  /*
   * PostHog's snippet, minus everything this site does not use. Its script reads
   * `window.posthog._i`, a list of `[token, config, name]`, and starts each one; the rest of
   * the snippet only queues method calls made before the script arrives; this site queues one,
   * `register_for_session` with the visit's source (#971), and `flushPostHogQueue` calls it again
   * once the script is up (read in array.js 1.435.8, 2026-10-04: it needs `_i` to be an array and
   * `init` NOT to be a function, or it takes the object for an already-running PostHog and stops).
   */
  const queue = Object.assign([] as unknown[], {
    _i: [[POSTHOG_PROJECT_TOKEN, posthogConfig(win.location?.hostname), 'posthog']],
    people: [],
  })
  const attribution = readAttribution(win)
  if (Object.keys(attribution).length > 0) {
    // Visit-only (#971 review, 19 Dec 2026): `register` would keep this visit's source on every later visit.
    queue.push(['register_for_session', attribution])
  }
  win.posthog = queue
  loadScript(win, POSTHOG_SCRIPT, () => flushPostHogQueue(win))
}

/** Ahrefs after the other three: its script is the smallest and it starts nothing else. Only Meta's file comes later. */
function startAhrefs(win: TrackerWindow): void {
  const script = win.document.createElement('script')
  script.src = `${AHREFS_HOST}/analytics.js`
  script.async = true
  script.setAttribute?.('data-key', AHREFS_ANALYTICS_KEY)
  win.document.head.appendChild(script)
}

/**
 * How long one loading screen showed, for PostHog (12 Nov 2026, loader fix F3, owner's choice):
 * `loader_timing` with which loader, the whole milliseconds it covered the page and why it left.
 * ⚠️ ONLY AFTER ACCEPT, like everything in this file: with no Accept the trackers never start, so
 * nothing is sent, nothing waits and nothing is stored. A screen that leaves before PostHog has
 * started is held in `runPostHogQueue` and sent when PostHog's script loads (`posthogCapture`,
 * `flushPostHogQueue`).
 */
type LoaderName = 'curtain' | 'garment_opening' | 'model_3d'

export function loaderTiming(
  win: TrackerWindow,
  loader: LoaderName,
  shownMs: number,
  reason: string,
): void {
  posthogCapture(win, 'loader_timing', { loader, shown_ms: Math.round(shownMs), reason })
}

const POSTHOG_CAPTURE_PATH = `${POSTHOG_PROXY_PATH}/capture/`
const POSTHOG_STORAGE_KEY = `ph_${POSTHOG_PROJECT_TOKEN}_posthog`
export const ATTRIBUTION_STORAGE_KEY = 'run-attribution'
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const
/**
 * What an address says about its visit. `googsrc=ai-uk` is on links in Google's AI answers for UK visitors
 * (Google, "Identify Google Search traffic", read 30 Dec 2026); the browser may leave the referrer blank
 * there, and the first inquiry from one (26 Dec 2026) was filed as Direct.
 */
const ADDRESS_KEYS = [...UTM_KEYS, 'googsrc'] as const
const POSTHOG_ATTRIBUTION_KEYS = [
  '$referrer',
  '$referring_domain',
  '$initial_referring_domain',
  ...UTM_KEYS,
] as const
const AUTOMATION_UA_RE = new RegExp(AUTOMATION_UA)

type PostHogCaptureFn = (
  name: string,
  props: Record<string, unknown>,
  options?: { transport?: 'sendBeacon' },
) => void

function isInternalReferrerHost(refHost: string, currentHost: string | undefined): boolean {
  const host = refHost.toLowerCase()
  if (
    host === LIVE_HOSTNAME ||
    host.endsWith(`.${LIVE_HOSTNAME}`) ||
    host === 'wear-run.help' ||
    host.endsWith('.wear-run.help')
  ) {
    return true
  }
  if (currentHost && host === currentHost.toLowerCase()) return true
  return false
}

function sanitizeAttributionPathname(raw: string | undefined): string {
  if (!raw) return ''
  // biome-ignore lint/suspicious/noControlCharactersInRegex: deliberately stripping ASCII control bytes from untrusted input
  const path = (raw.split(/[?#]/, 1)[0] ?? '').replace(/[\u0000-\u001f\u007f\\]/g, '').trim()
  return path.startsWith('/') && !path.startsWith('//') ? path.slice(0, 240) : ''
}

function posthogAttribution(raw: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const key of POSTHOG_ATTRIBUTION_KEYS) {
    if (raw[key]) out[key] = raw[key]
  }
  return out
}

function readStoredAttribution(win: TrackerWindow): Record<string, string> {
  try {
    const raw = win.sessionStorage?.getItem(ATTRIBUTION_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, unknown> | null
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v) out[k] = v
    }
    return out
  } catch {
    return {}
  }
}

/**
 * Remember the address this page load began at, before the page changes it: a colour tap rewrites a
 * garment page's address without its `utm_…`, and the website moves between pages without a reload.
 * ⚠️ PAGE MEMORY ONLY. Nothing is stored before Accept; `captureVisitSource` reads it after.
 */
export function noteLanding(win: TrackerWindow): void {
  if (win.runLanding !== undefined) return
  win.runLanding = { path: win.location?.pathname ?? '', search: win.location?.search ?? '' }
}

/** Was this page opened by a link, a typed address or an app, not reloaded or restored by Back? */
function isFreshArrival(win: TrackerWindow): boolean {
  const type = win.performance?.getEntriesByType?.('navigation')?.[0]?.type
  return type === undefined || type === 'navigate'
}

/**
 * The visit's source (landing path, external referrer, UTM parameters), kept in `sessionStorage`
 * under one name for the website and the garment pages. ⚠️ CALL ONLY AFTER ACCEPT. The ONE writer of
 * that record (22 Dec 2026): the website and the garment pages each kept their own, under two names, so
 * neither saw the other's visit. Returns nothing after a Decline in this page, so a later Accept
 * records no source, never a guessed one.
 */
export function captureVisitSource(win: TrackerWindow): Record<string, string> {
  const attribution = readStoredAttribution(win)
  // The first arrival is the visit's source: a record already kept is never added to, or a later
  // arrival in the same tab would mix two visits into a channel that never happened.
  if (Object.keys(attribution).length > 0 || win.runLanding === null) return attribution
  let changed = false
  let internalReferrer = false
  let hasUrlUtm = false
  const UrlCtor = (
    globalThis as {
      URL?: new (
        input: string,
      ) => {
        protocol: string
        hostname: string
        search: string
      }
    }
  ).URL
  const SearchParamsCtor = (
    globalThis as {
      URLSearchParams?: new (input: string) => { get(name: string): string | null }
    }
  ).URLSearchParams

  if (typeof win.document.referrer === 'string' && win.document.referrer) {
    try {
      const refUrl = UrlCtor ? new UrlCtor(win.document.referrer) : undefined
      if (
        refUrl &&
        (refUrl.protocol === 'https:' || refUrl.protocol === 'http:') &&
        refUrl.hostname
      ) {
        if (isInternalReferrerHost(refUrl.hostname, win.location?.hostname)) {
          internalReferrer = true
        } else {
          attribution.$referrer = win.document.referrer
          attribution.$referring_domain = refUrl.hostname
          attribution.$initial_referring_domain = refUrl.hostname
          changed = true
        }
      }
    } catch {
      /* invalid referrer URL */
    }
  }

  let search = win.runLanding?.search ?? win.location?.search ?? ''
  if (!search && !win.runLanding && win.location?.href && UrlCtor) {
    try {
      search = new UrlCtor(win.location.href).search
    } catch {
      /* invalid location href */
    }
  }
  if (search && SearchParamsCtor) {
    try {
      const params = new SearchParamsCtor(search)
      for (const key of ADDRESS_KEYS) {
        const value = params.get(key)?.trim()
        if (value) {
          hasUrlUtm = true
          attribution[key] = value
          changed = true
        }
      }
    } catch {
      /* invalid query string */
    }
  }

  // The landing page is what makes a visit with no other sign "Direct", so it is kept only for a real
  // arrival. A page reached from inside the site, reloaded, or restored by Back has lost where the
  // visit came from: no source, never a guessed "Direct" (owner, 19 Dec 2026).
  if (hasUrlUtm || attribution.$referrer || (!internalReferrer && isFreshArrival(win))) {
    const landingPage = sanitizeAttributionPathname(
      win.runLanding?.path || posthogPathname(win.location),
    )
    if (landingPage) {
      attribution.landingPage = landingPage
      changed = true
    }
  }

  if (changed && Object.keys(attribution).length > 0) {
    try {
      win.sessionStorage?.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(attribution))
    } catch {
      /* sessionStorage blocked or full: worked out again from this page each time it is asked */
    }
  }
  return attribution
}

function readAttribution(win: TrackerWindow): Record<string, string> {
  /*
   * ⚠️ ONLY WHILE THE STORED ANSWER IS ACCEPT (#971 review, 19 Dec 2026). PostHog's script can
   * finish loading after a Decline and before the reload; its onload ran this and wrote
   * `run-attribution` again, which the next page's Decline clean-up did not know.
   */
  let accepted = false
  try {
    accepted = parseConsent(win.localStorage?.getItem(CONSENT_STORAGE_KEY)) === 'accepted'
  } catch {
    /* storage blocked: treat as not accepted */
  }
  if (!accepted) return {}
  const record = captureVisitSource(win)
  const source = posthogAttribution(record)
  if (source.$referring_domain || !cameFromOwnPage(win)) return source
  /*
   * ⚠️ OUR OWN PAGE IS NEVER A SOURCE (24 Dec 2026). Told nothing, PostHog takes `document.referrer`,
   * and 8 visits in 30 days were credited to wear-run.com. A visit our record calls direct gets
   * PostHog's own word for that; one with no record gets a blank, which it files under "Unknown".
   */
  const from = record.landingPage ? '$direct' : ''
  return { $referrer: from, $referring_domain: from, ...source }
}

function cameFromOwnPage(win: TrackerWindow): boolean {
  const host = /^https?:\/\/([^/:?#]+)/i.exec(win.document.referrer ?? '')?.[1]
  return Boolean(host && isInternalReferrerHost(host, win.location?.hostname))
}

function generateBeaconUuid(win: TrackerWindow): string | undefined {
  try {
    if (typeof win.crypto?.randomUUID === 'function') {
      const id = win.crypto.randomUUID()
      if (typeof id === 'string' && id.trim().length > 0) return id
    }
  } catch {
    /* fall through to getRandomValues */
  }
  try {
    if (typeof win.crypto?.getRandomValues === 'function') {
      const bytes = new Uint8Array(16)
      win.crypto.getRandomValues(bytes)
      bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
      bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
    }
  } catch {
    /* crypto unavailable */
  }
  return undefined
}

function isAutomatedBrowser(nav: unknown): boolean {
  const n = nav as { webdriver?: unknown; userAgent?: unknown } | undefined
  return Boolean(
    n?.webdriver || (typeof n?.userAgent === 'string' && AUTOMATION_UA_RE.test(n.userAgent)),
  )
}

function deviceType(nav: unknown): 'Desktop' | 'Mobile' | 'Tablet' | undefined {
  const ua = (nav as { userAgent?: unknown } | undefined)?.userAgent
  if (typeof ua !== 'string' || !ua) return undefined
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    return 'Tablet'
  }
  if (/Mobi|iPhone|iPod|Android|Windows Phone/i.test(ua)) return 'Mobile'
  return 'Desktop'
}

function posthogPathname(loc: TrackerWindow['location']): string | undefined {
  if (typeof loc?.pathname === 'string' && loc.pathname) return loc.pathname
  if (!loc?.href) return undefined
  try {
    const UrlCtor = (globalThis as { URL?: new (input: string) => { pathname: string } }).URL
    if (UrlCtor) return new UrlCtor(loc.href).pathname || undefined
  } catch {
    /* invalid URL: omit $pathname */
  }
  return undefined
}

function parsePostHogState(raw: string): { distinctId?: string; sessionId?: string } {
  const parsed = JSON.parse(raw) as { distinct_id?: unknown; $sesid?: unknown } | null
  if (!parsed || typeof parsed !== 'object') return {}
  const out: { distinctId?: string; sessionId?: string } = {}
  if (typeof parsed.distinct_id === 'string' && parsed.distinct_id) {
    out.distinctId = parsed.distinct_id
  }
  if (Array.isArray(parsed.$sesid) && typeof parsed.$sesid[1] === 'string' && parsed.$sesid[1]) {
    out.sessionId = parsed.$sesid[1]
  }
  return out
}

function posthogCaptureFn(win: TrackerWindow): PostHogCaptureFn | null {
  // Bind `capture` to `win.posthog`: extracting the method unbound drops `this` in strict mode,
  // which made PostHog's `array.js` throw `TypeError: undefined is not an object (evaluating 'this.qu')`
  // (Sentry VIEWER-T / VIEWER-V).
  const posthog = win.posthog as { capture?: unknown } | undefined
  const capture = posthog?.capture
  return typeof capture === 'function' ? (capture as PostHogCaptureFn).bind(posthog) : null
}

/**
 * Hand one event to PostHog. A lead or an Ask click may be the last thing on the page, so it goes by
 * `sendBeacon`, which outlives the page; PostHog's own batch may not. `transport` is read by PostHog's
 * own script (array.js 1.467.4, read live 22 Dec 2026).
 */
function sendCapture(
  capture: PostHogCaptureFn,
  name: string,
  props: Record<string, unknown>,
  beacon: boolean | undefined,
): void {
  if (beacon) capture(name, props, { transport: 'sendBeacon' })
  else capture(name, props)
}

/** Flush queued PostHog events once `array.js` has initialized `posthog.capture`. */
function flushPostHogQueue(win: TrackerWindow): void {
  const posthog = win.posthog as
    | { capture?: unknown; register_for_session?: (props: Record<string, unknown>) => void }
    | undefined
  const attribution = readAttribution(win)
  const hasAttribution = Object.keys(attribution).length > 0
  if (hasAttribution && typeof posthog?.register_for_session === 'function') {
    try {
      posthog.register_for_session(attribution)
    } catch {
      /* never let a third-party tracker failure break queue flushing */
    }
  }
  const capture = posthogCaptureFn(win)
  const queue = win.runPostHogQueue
  if (!capture || !queue?.length) return
  for (const entry of queue) {
    if (entry.sent) continue
    entry.sent = true
    try {
      const props = hasAttribution ? { ...attribution, ...entry.props } : entry.props
      sendCapture(capture, entry.name, props, entry.beacon)
    } catch {
      /* never let a third-party tracker failure drop remaining events or skip clearing the queue */
    }
  }
  queue.length = 0
}

/**
 * Read PostHog's existing anonymous `distinct_id` and `$sesid` session ID from storage or cookie
 * when present. Writes nothing to storage; when PostHog has not persisted them yet (a first-time
 * accepter), the beacon makes in-memory ids instead (`generateBeaconUuid`, #971).
 */
function posthogIdentity(win: TrackerWindow): {
  distinctId: string | undefined
  sessionId: string | undefined
} {
  let distinctId: string | undefined
  let sessionId: string | undefined
  try {
    const raw = win.localStorage?.getItem(POSTHOG_STORAGE_KEY)
    if (raw) {
      const state = parsePostHogState(raw)
      distinctId = state.distinctId
      sessionId = state.sessionId
    }
  } catch {
    /* storage blocked or malformed JSON */
  }
  if (!distinctId || !sessionId) {
    try {
      const cookies = win.document.cookie ?? ''
      for (const pair of cookies.split(';')) {
        const eq = pair.indexOf('=')
        if (eq < 0 || pair.slice(0, eq).trim() !== POSTHOG_STORAGE_KEY) continue
        const state = parsePostHogState(decodeURIComponent(pair.slice(eq + 1).trim()))
        distinctId ??= state.distinctId
        sessionId ??= state.sessionId
        break
      }
    } catch {
      /* cookies blocked or malformed JSON */
    }
  }
  return { distinctId, sessionId }
}

function sendPostHogBeacon(win: TrackerWindow, payload: string): void {
  try {
    const nav = win.navigator as { sendBeacon?(url: string, data?: string): boolean } | undefined
    if (typeof nav?.sendBeacon === 'function' && nav.sendBeacon(POSTHOG_CAPTURE_PATH, payload)) {
      return
    }
    if (typeof win.fetch === 'function') {
      void Promise.resolve(
        win.fetch(POSTHOG_CAPTURE_PATH, {
          method: 'POST',
          headers: { 'content-type': 'text/plain' },
          body: payload,
          keepalive: true,
        }),
      ).catch(() => {})
    }
  } catch {
    /* never throw from a pagehide / visibilitychange handler */
  }
}

function resolveBeaconIdentity(win: TrackerWindow): {
  distinctId: string | undefined
  sessionId: string | undefined
} {
  let { distinctId, sessionId } = posthogIdentity(win)
  if (distinctId && sessionId) return { distinctId, sessionId }
  const cached = win.runPostHogFallbackId
  distinctId ??= cached?.distinctId ?? generateBeaconUuid(win)
  sessionId ??= cached?.sessionId ?? generateBeaconUuid(win)
  if (distinctId && sessionId && !cached) {
    win.runPostHogFallbackId = { distinctId, sessionId }
  }
  return { distinctId, sessionId }
}

/**
 * Flush unsent PostHog lead events on `pagehide` / `visibilitychange` (hidden) when `array.js`
 * has not booted yet. Strictly gated by consent, `LIVE_HOSTNAME` (`wear-run.com`), and non-automated
 * browsers (`navigator.webdriver` and `AUTOMATION_UA`). Reuses persisted PostHog IDs when present,
 * and falls back to `win.crypto` UUIDs for consented first-time accepters whose PostHog storage has
 * not initialized yet. Deduplicated by `entry.sent` so an event sent by beacon is never sent again
 * when `array.js` loads.
 */
function flushPostHogBeacon(win: TrackerWindow): void {
  if (!win.runTrackersStarted && !win.runTrackersPending) return
  const queue = win.runPostHogQueue
  if (!queue?.length) return
  if (posthogCaptureFn(win)) {
    flushPostHogQueue(win)
    return
  }
  if (win.location?.hostname !== LIVE_HOSTNAME || isAutomatedBrowser(win.navigator)) return
  const { distinctId, sessionId } = resolveBeaconIdentity(win)
  if (!distinctId || !sessionId) return
  const attribution = readAttribution(win)
  const currentUrl = win.location.href
  const pathname = posthogPathname(win.location)
  const device = deviceType(win.navigator)
  for (const entry of queue) {
    if (entry.sent || !entry.beacon) continue
    entry.sent = true
    const payload = JSON.stringify({
      api_key: POSTHOG_PROJECT_TOKEN,
      event: entry.name,
      distinct_id: distinctId,
      properties: {
        ...attribution,
        ...entry.props,
        $process_person_profile: false,
        $host: win.location.hostname,
        $lib: 'web',
        // PostHog's script names its version; this message is sent without it. Named, so a count that
        // keeps only events with a version keeps a real buyer who left at once (25 Dec 2026).
        $lib_version: 'beacon',
        ...(currentUrl ? { $current_url: currentUrl } : {}),
        ...(pathname ? { $pathname: pathname } : {}),
        $session_id: sessionId,
        ...(device ? { $device_type: device } : {}),
      },
    })
    sendPostHogBeacon(win, payload)
  }
}

function bindPostHogFlush(win: TrackerWindow): void {
  if (win.runPostHogFlushBound) return
  win.runPostHogFlushBound = true
  win.addEventListener?.('pagehide', () => flushPostHogBeacon(win))
  win.document.addEventListener?.('visibilitychange', () => {
    if (win.document.visibilityState === 'hidden') flushPostHogBeacon(win)
  })
}

/**
 * One event to PostHog after Accept only. If `array.js` is ready it sends immediately; otherwise
 * it queues for `array.js` onload, and lead events also flush via `/rw/capture/` beacon on exit.
 */
function posthogCapture(
  win: TrackerWindow,
  name: string,
  props: Record<string, unknown>,
  beacon = false,
): void {
  const capture = posthogCaptureFn(win)
  if (capture) {
    flushPostHogQueue(win)
    try {
      sendCapture(capture, name, props, beacon)
    } catch {
      /* never let a third-party tracker failure crash callers */
    }
    return
  }
  if (!win.runTrackersStarted && !win.runTrackersPending) return
  if (!win.runPostHogQueue) win.runPostHogQueue = []
  win.runPostHogQueue.push({ name, props, sent: false, beacon })
  if (beacon) bindPostHogFlush(win)
}

/**
 * The template form's event (owner, 10 Dec 2026, with "Count leads in PostHog"). Until 11 Dec 2026 it
 * meant the file was saved; since then a template is a request the owner approves, and it means a
 * request was sent. The name stays, so the counts before and after read as one series. A plain post
 * with scripting off is not counted: nothing runs to see it.
 */
export const TEMPLATE_DOWNLOADED_EVENT = 'template_downloaded'

/**
 * Lead events that skip the rest of `TRACKERS_DELAY_MS` when they fire after Accept while trackers
 * are still waiting: a buyer who just sent an inquiry, tapped WhatsApp/phone/email, requested a
 * template, or clicked Ask about this garment may leave the page before 3 s elapses. Still strictly
 * after Accept (`runTrackersPending` is only set by `startTrackers`).
 */
const IMMEDIATE_BOOT_EVENTS: readonly string[] = [
  'inquiry_sent',
  'contact_click',
  TEMPLATE_DOWNLOADED_EVENT,
  'ask_about_garment',
]

/**
 * The site's events PostHog hears: the three that mean a buyer reached out (owner, 10 Dec 2026,
 * "Count leads in PostHog"; the media report found PostHog had page views but no lead event), plus
 * the two viewer garment events (`garment_3d_engaged`, `ask_about_garment`, owner-approved fix #2).
 * Google's names, sent by the same path (`trackerEvent`, and the queue `startGoogle` empties), so
 * ⚠️ ONLY AFTER ACCEPT, like everything here. PostHog adds the page and the visit, which is what
 * shows the page a lead came from. Nothing typed is sent: the only values are a contact `method`
 * / `place`, a template's id, or a garment code, colour and engagement `trigger` (`dwell` or
 * `colourway_selected`). The privacy page's "records how you use our pages" covers it.
 */
export const POSTHOG_LEAD_EVENTS: readonly string[] = [
  'inquiry_sent',
  'contact_click',
  TEMPLATE_DOWNLOADED_EVENT,
  'garment_3d_engaged',
  'ask_about_garment',
]

/**
 * One named event for Google Analytics, such as the owner's key event `ask_about_garment` (Q37,
 * polish S10). ⚠️ ONLY WHEN THE VISITOR ACCEPTED: before Accept, or after Decline on a page that
 * has not reloaded, the tag is not running and nothing is queued, so no event can wait in the
 * queue for a tag that a later Accept would start. Names follow Google's rules (GA4 "Event naming
 * rules", read 2026-10-04): a letter first, then letters, digits and underscores, no reserved name.
 */
export function trackerEvent(
  win: TrackerWindow,
  name: string,
  params: Record<string, string> = {},
): void {
  // Before Google's tag has started a tap waits in the queue; once it has, it goes straight in.
  if (!win.runTrackersStarted) {
    if (!win.runTrackersPending) return
    win.runTrackersPending.push([name, params])
    if (IMMEDIATE_BOOT_EVENTS.includes(name)) win.runTrackersPending.boot?.()
  } else {
    gtagOn(win)('event', name, params)
    metaEvent(win, name)
  }
  if (POSTHOG_LEAD_EVENTS.includes(name)) posthogCapture(win, name, params, true)
}

/** How `forgetTrackers` reaches cookies, so it can be tested without a browser. */
export interface CookieJar {
  hostname: string
  readCookies(): string
  writeCookie(value: string): void
}

/** PostHog's names start with one of these, in storage and in cookies (array.js 1.435.8). */
const POSTHOG_PREFIXES = ['ph_', '__ph_']
const isPostHogName = (name: string) => POSTHOG_PREFIXES.some((prefix) => name.startsWith(prefix))
/**
 * Meta's, as measured on 2026-12-09 (META_PIXEL_ID): two cookies and two localStorage keys. `_fbc`
 * is set only for a visit that arrives from an ad (`?fbclid=`), which is why the first measurement,
 * on plain visits, missed it and Decline left it behind until the live re-test of 9 Dec 2026.
 */
const META_COOKIES = ['_fbp', '_fbc']
const META_STORAGE_KEYS = ['lastExternalReferrer', 'lastExternalReferrerTime']

/**
 * Remove what the three trackers stored, for a visitor who accepted and later declines.
 * Withdrawing must undo what accepting did, or "Decline" is only a word.
 *
 * Apollo keeps `apolloAnonId` and keys prefixed with its app id in localStorage (read out of
 * its script, 2026-09-30); Google keeps `_ga` and `_ga_<stream>` cookies. PostHog keeps
 * `ph_<token>_posthog` as a cookie and in localStorage, and `__ph_opt_in_out_<token>` (read
 * out of its script, 2026-10-04). Meta keeps the `_fbp` cookie, the `_fbc` cookie after an ad click,
 * and `lastExternalReferrer` / `lastExternalReferrerTime` in localStorage (measured 2026-12-09). Nothing else is touched: the
 * theme choice and the consent choice itself stay. What Meta keeps on its own domains is not this
 * site's to remove; the privacy page says so.
 */
export function forgetTrackers(storage: ConsentStorage, jar: CookieJar): void {
  try {
    const doomed: string[] = []
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index)
      if (
        key &&
        (key === 'apolloAnonId' ||
          key.startsWith(`${APOLLO_APP_ID}_`) ||
          isPostHogName(key) ||
          META_STORAGE_KEYS.includes(key))
      ) {
        doomed.push(key)
      }
    }
    for (const key of doomed) storage.removeItem(key)
  } catch {
    /* storage unavailable: nothing was stored there either */
  }

  try {
    const names = jar
      .readCookies()
      .split(';')
      .map((pair) => pair.split('=')[0]?.trim() ?? '')
      .filter(
        (name) =>
          name === '_ga' ||
          name.startsWith('_ga_') ||
          isPostHogName(name) ||
          // Two `===`, not `META_COOKIES.includes(name)`: the viewer's script budget had 0 B
          // spare after #616, and `.includes` put CI 6 B over (run 48298722023). Built three
          // ways, gzip level 9 over every viewer script: `.includes` +8 B, this −3 B against main.
          name === META_COOKIES[0] ||
          name === META_COOKIES[1],
      )
    // Google, PostHog and Meta (`.wear-run.com`, measured) set these on the registrable domain; expire them there and on the
    // host itself.
    const domains = [jar.hostname, `.${jar.hostname.split('.').slice(-2).join('.')}`]
    for (const name of names) {
      for (const domain of domains) {
        jar.writeCookie(`${name}=; Max-Age=0; Path=/; Domain=${domain}`)
      }
      jar.writeCookie(`${name}=; Max-Age=0; Path=/`)
    }
  } catch {
    /* cookies unavailable */
  }
}

/** The visitor pressed Accept: remember it, then start the trackers. */
export function acceptTrackers(win: TrackerWindow, storage: ConsentStorage): void {
  writeConsent(storage, 'accepted')
  startTrackers(win)
}

/**
 * The visitor pressed Decline: remember it and remove anything the trackers stored.
 *
 * Returns whether the page must be RELOADED. A script that has started cannot be
 * un-started, so a visitor who accepted earlier on this page and now declines gets a fresh
 * page with neither tracker on it. A first-time Decline needs no reload: nothing ran.
 */
export function declineTrackers(
  win: TrackerWindow,
  storage: ConsentStorage,
  jar: CookieJar,
): boolean {
  writeConsent(storage, 'declined')
  cancelTrackers(win)
  revokeMeta(win)
  forgetTrackers(storage, jar)
  return win.runTrackersStarted === true
}

/**
 * Back or Forward brought this page back from the browser's instant copy, the back/forward
 * cache (polish audit X13, 2026-10-04). The copy returns exactly as it was left, so a choice
 * made on ANOTHER page in between is news to it. Garment pages could always be restored like
 * this; website pages can since X13 dropped their `no-store`. web.dev ("Back/forward cache",
 * updated 2 Jul 2026): update the page on `pageshow` when `event.persisted` is true, and count
 * the restore as a page view, because most analytics tools do not.
 *
 * - Declined, with Google running on this page: it must RELOAD, by `declineTrackers`'s rule
 *   (a started script cannot be stopped).
 * - Declined, nothing running: clear again, as every page load does.
 * - Accepted and running: one page view for the restore.
 * - Accepted on another page, nothing running here: start all three; Google's `config`
 *   counts the view itself.
 *
 * `answered` lets the component close the question it put up unasked. Under GPC with no stored
 * answer it counts as Decline (`effectiveConsent`).
 */
export function restoreTrackers(
  win: TrackerWindow,
  storage: ConsentStorage,
  jar: CookieJar,
): { answered: boolean; reload: boolean } {
  const choice = effectiveConsent(storage, win.navigator)
  if (choice === 'declined') {
    if (win.runTrackersStarted === true) {
      revokeMeta(win)
      return { answered: true, reload: true }
    }
    cancelTrackers(win)
    forgetTrackers(storage, jar)
  } else if (choice === 'accepted') {
    if (win.runTrackersStarted === true) {
      gtagOn(win)('event', 'page_view')
      // Meta counts a `pushState` move by itself (measured 2026-12-09); a restore is not one, so
      // the site sends it, by the plan's rule (whether Meta would count it too is not measured).
      metaOn(win)?.('track', 'PageView')
    } else startTrackers(win)
  }
  return { answered: choice !== null, reload: false }
}

/**
 * The cookie choice was answered in ANOTHER open tab (the window's `storage` event, which fires
 * only in the tabs that did not write). Found 2026-10-22 (site check-up): without this, a tab
 * left open kept asking a question already answered, and one that had accepted kept its trackers
 * after the visitor declined elsewhere until it was reloaded.
 *
 * `change.key` is the key that changed, or null when the other tab cleared the whole storage;
 * any other key is not ours and returns null. Then the stored answer is read afresh:
 *
 * - Declined: anything stored is forgotten, and a tab where Google already runs must RELOAD, by
 *   `declineTrackers`'s rule (a started script cannot be stopped).
 * - Accepted: the three trackers start (`startTrackers` does nothing twice). Unlike
 *   `restoreTrackers` it counts no page view for a tab that already runs them: the visitor did
 *   not come back to this page, an answer arrived.
 * - No answer: nothing happens and the question stays.
 *
 * `answered` lets the component close the question it put up unasked. Under GPC, a cleared
 * storage reads as Decline (`effectiveConsent`), so a tab running on an earlier Accept stops.
 */
export function followOtherTab(
  change: { key: string | null },
  win: TrackerWindow,
  storage: ConsentStorage,
  jar: CookieJar,
): { answered: boolean; reload: boolean } | null {
  if (change.key !== null && change.key !== CONSENT_STORAGE_KEY) return null
  const choice = effectiveConsent(storage, win.navigator)
  if (choice === 'declined') {
    cancelTrackers(win)
    revokeMeta(win)
    forgetTrackers(storage, jar)
    return { answered: true, reload: win.runTrackersStarted === true }
  }
  if (choice === 'accepted') {
    startTrackers(win)
    return { answered: true, reload: false }
  }
  return { answered: false, reload: false }
}

import type { BrowserContext, Page } from '@playwright/test'

/**
 * Pages served AS wear-run.com, from the local test server (Meta Pixel, owner 2026-12-09).
 *
 * WHY. The Meta Pixel starts only when `location.hostname` is exactly `wear-run.com`
 * (consent.ts `startMeta`), so no test run, preview or developer machine can reach the real
 * dataset. A test on localhost therefore never sees it, and a check that "Meta does not leak after
 * Decline" or "the policy admits Meta" would pass whatever the code did. These helpers open
 * `https://wear-run.com/...` in the browser and answer every such request from the local server.
 *
 * ⚠️ NEVER THE REAL SITE (plan review, 9 Dec 2026). Every live-site contact form post emails the
 * team. So:
 * - ONE context route answers ALL of `https://wear-run.com/**` from the local server, and aborts
 *   when that fails; no request is ever passed on to the internet.
 * - Every answer carries `x-run-local-test: 1`, and `openAsLiveSite` fails at once without it.
 * - Callers block service workers (`serviceWorkers: 'block'`): WebKit stopped handing requests to
 *   routes once a service worker controlled the page (apps/viewer/e2e/consent.spec.ts, 2026-10).
 *
 * The local server writes its own address into what it sends: the contact form's 303 is built from
 * the request URL (contact/submit/route.ts, formResult.ts), the website's media links from
 * PUBLIC_MEDIA_BASE_URL (apps/cms/e2e/serve.mjs), the viewer's model and poster links from its
 * origin (apps/viewer/e2e/serve.mjs). Each would leave the "live" address, where Meta never starts,
 * or be refused by the page's policy. So redirects are not followed here, and every local address
 * in a `Location` header or a text answer is rewritten to `https://wear-run.com`. ⚠️ WebKit cannot
 * be handed a redirect from a route at all ("Cannot fulfill with redirect status", a request-listing debug test run while
 * writing this file, 9 Dec 2026; its output was not kept), so
 * a WebKit test must not depend on one; none of these tests posts a form.
 *
 * Tracker stubs stay with the specs (`page.route`). Page routes are asked before context routes;
 * each spec proves it with `/rw/static/array.js`, which must come back as the empty stub, without
 * this file's marker.
 */
const LIVE_ORIGIN = 'https://wear-run.com'
const LOCAL_MARKER = 'x-run-local-test'
const POSTHOG_CODE_PATHS = ['/rw/static/', '/rw/array/']

const isPostHogIngestionPath = (pathname: string) =>
  (pathname === '/rw' || pathname.startsWith('/rw/')) &&
  !POSTHOG_CODE_PATHS.some((prefix) => pathname.startsWith(prefix))

export interface CapturedBeacon {
  url: string
  body: string | null
  transport: 'beacon' | 'fetch'
}

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)
const TEXT = /^(?:text\/|application\/(?:javascript|json|x-component)|image\/svg)/i

export async function serveAsLiveSite(context: BrowserContext, localOrigin: string): Promise<void> {
  const local = new URL(localOrigin)
  // The same server under both names it may print itself as.
  const localNames = [local.origin, `${local.protocol}//127.0.0.1:${local.port}`]
  const toLive = (text: string) =>
    localNames.reduce((out, name) => out.split(name).join(LIVE_ORIGIN), text)

  /*
   * ⚠️ BLOCK TEARDOWN BEACONS IN-BROWSER (22 Dec 2026: PostHog held 660
   * `inquiry_sent` in 30 days, nearly all from our own tests).
   * When Playwright closes a page, `page.route` and `context.route` detach before `pagehide`
   * runs `flushPostHogBeacon` (packages/shared/src/consent.ts), so `navigator.sendBeacon` and
   * `keepalive: true` `fetch` calls to `/rw/capture/` escaped to production `wear-run.com`.
   * Stubbing `Navigator.prototype.sendBeacon` (returning `true`) and wrapping `window.fetch`
   * for `/rw/` ingestion paths stops network egress inside the page regardless of route state,
   * while leaving `GET /rw/static/array.js` untouched so `page.route` tracker stubs still answer.
   */
  await context.addInitScript(() => {
    const captured: CapturedBeacon[] = []
    ;(window as unknown as { __runCapturedBeacons?: CapturedBeacon[] }).__runCapturedBeacons =
      captured

    Object.defineProperty(Navigator.prototype, 'sendBeacon', {
      configurable: true,
      writable: true,
      value(url: string | URL, data?: BodyInit | null): boolean {
        captured.push({
          url: String(url),
          body: typeof data === 'string' ? data : null,
          transport: 'beacon',
        })
        return true
      },
    })

    const originalFetch = window.fetch.bind(window)
    const isRwIngestion = (pathname: string) =>
      (pathname === '/rw' || pathname.startsWith('/rw/')) &&
      !pathname.startsWith('/rw/static/') &&
      !pathname.startsWith('/rw/array/')

    window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      try {
        const rawUrl =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
        const resolved = new URL(rawUrl, window.location.href)
        const method = (
          init?.method ?? (input instanceof Request ? input.method : 'GET')
        ).toUpperCase()
        const keepalive = Boolean(
          init?.keepalive ?? (input instanceof Request ? input.keepalive : false),
        )
        if (isRwIngestion(resolved.pathname) && (method === 'POST' || keepalive)) {
          captured.push({
            url: `${resolved.pathname}${resolved.search}`,
            body: typeof init?.body === 'string' ? init.body : null,
            transport: 'fetch',
          })
          return Promise.resolve(new Response(null, { status: 204 }))
        }
      } catch {
        // Malformed URL: let the browser's own fetch reject it.
      }
      return originalFetch(input, init)
    }
  })

  await context.route(`${LIVE_ORIGIN}/**`, async (route) => {
    const asked = new URL(route.request().url())
    // Guard `/rw/` ingestion paths even when a live-site test omits `watch` / `watchTrackers`.
    // `page.route` runs before `context.route`, and `/rw/static/` + `/rw/array/` stay untouched.
    if (isPostHogIngestionPath(asked.pathname)) {
      await route.fulfill({
        status: 204,
        headers: { [LOCAL_MARKER]: '1' },
      })
      return
    }
    /*
     * Cloudflare's image resizer lives at `/cdn-cgi/image/<options>/<source>` on the live host only;
     * the local server has none, and WebKit and Firefox waited on it for good (the same debug test, 9 Dec 2026;
     * also named in commit b8589d3c's message). Answered with a 1x1 picture from the same origin: a redirect to the source picture
     * failed twice (WebKit refuses to fulfil a redirect from a route; Firefox refused the
     * cross-origin hop), and these tests are about the Pixel, not pictures.
     */
    if (asked.pathname.startsWith('/cdn-cgi/image/')) {
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'image/png', [LOCAL_MARKER]: '1' },
        body: ONE_PIXEL_PNG,
      })
      return
    }
    try {
      const answer = await route.fetch({
        url: `${local.origin}${asked.pathname}${asked.search}`,
        maxRedirects: 0,
      })
      const headers: Record<string, string> = { ...answer.headers(), [LOCAL_MARKER]: '1' }
      delete headers['content-length']
      delete headers['content-encoding']
      if (headers.location) headers.location = toLive(headers.location)
      let body = await answer.body()
      if (TEXT.test(headers['content-type'] ?? ''))
        body = Buffer.from(toLive(body.toString('utf8')))
      await route.fulfill({ status: answer.status(), headers, body })
    } catch {
      // The local server did not answer, or the test ended while it did ("Response has been
      // disposed": the first Chromium run of the website's live-site tests, 9 Dec 2026, fixed in commit b8589d3c): never fall through to the real site.
      await route.abort().catch(() => {})
    }
  })
}

/** Every beacon or keepalive `/rw/` capture intercepted in memory by `serveAsLiveSite`. */
export function capturedBeacons(page: Page): Promise<CapturedBeacon[]> {
  return page.evaluate(
    () =>
      (window as unknown as { __runCapturedBeacons?: CapturedBeacon[] }).__runCapturedBeacons ?? [],
  )
}

/**
 * Open a page of the "live" site, and refuse to go on unless the local server answered it. Call
 * before anything that could send a form.
 */
export async function openAsLiveSite(page: Page, path: string): Promise<void> {
  const response = await page.goto(`${LIVE_ORIGIN}${path}`)
  const marker = response?.headers()[LOCAL_MARKER]
  if (marker !== '1') {
    throw new Error(
      `${path} was not answered by the local server: stopping before anything is sent`,
    )
  }
}

/** Every call this page made to Meta's queue, oldest first (the script is stubbed, so it stays). */
export function metaCalls(page: Page): Promise<unknown[][]> {
  return page.evaluate(() => {
    const fbq = (window as unknown as { fbq?: { queue?: ArrayLike<unknown>[] } }).fbq
    return (fbq?.queue ?? []).map((entry) => Array.from(entry))
  })
}

export const META_SCRIPT = 'connect.facebook.net/en_US/fbevents.js'
/** Meta's two hosts (consent.ts TRACKER_CSP), answered locally like every other tracker. */
export const META_HOSTS = ['connect.facebook.net', 'www.facebook.com']

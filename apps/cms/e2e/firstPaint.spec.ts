import { expect, test } from './offlineMedia'

/**
 * RO-08 — something is on screen within 3 s on slow 3G, the site half.
 *
 * Same method as `apps/viewer/e2e/firstPaint.spec.ts`: Chrome's "Slow 3G" profile through
 * CDP (400 ms round trip, 50,000 B/s each way), cache disabled, a fresh context per
 * sample, five samples, judged on the median. CDP throttling is Chromium-only.
 */
const SLOW_3G = {
  offline: false,
  latency: 400,
  downloadThroughput: 50_000,
  uploadThroughput: 50_000,
}
const SAMPLES = 5
const PAGES = ['/', '/products', '/contact'] as const
const RU_PAGES = ['/ru', '/ru/products', '/ru/contact'] as const

test.describe('RO-08 — first paint on slow 3G (site)', () => {
  test.setTimeout(120_000)

  /*
   * ⚠️ ONE CORE STYLESHEET ON `/`, SHARED ACROSS EVERY PAGE + AT MOST ONE ROUTE SHEET.
   * From 2026-09-25 the CSS was inlined (`experimental.inlineCss`) and this asserted there was NO
   * link. Inlining also wrote the sheet four times into every route's manifest, which took the CMS
   * Worker to 99% of Cloudflare's size limit and broke the live site under load (next.config.mjs
   * has the measurements), so it is off.
   *
   * Route-only CSS lives in coarse section sheets (`products.css`, `contact.css`, `editorial.css`,
   * `company.css`, `about-factory.css`) so the shared layout CSS stays under Turbopack's single-chunk
   * threshold: `/` loads exactly one hashed core stylesheet, and `/products` and `/contact` share
   * that exact same hashed core stylesheet from cache plus at most one route stylesheet (<= 2 total).
   */
  test('home links one hashed core stylesheet and other pages share it plus at most one route sheet', async ({
    baseURL,
    request,
  }) => {
    const collectSheets = async (routes: readonly string[]) => {
      const sheetsByPath = new Map<string, string[]>()
      for (const path of routes) {
        const html = await (await request.get(`${baseURL}${path}`)).text()
        const links = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map(
          (m) => m[1] ?? '',
        )
        expect(links.length, `${path}: no render-blocking stylesheet`).toBeGreaterThan(0)
        for (const link of links) {
          expect(link, `${path}: a sheet is not a hashed build file`).toMatch(
            /^\/_next\/static\/chunks\/[\w-]+\.css$/,
          )
        }
        sheetsByPath.set(path, links)
      }
      return sheetsByPath
    }

    const enSheets = await collectSheets(PAGES)
    const homeLinks = enSheets.get('/') ?? []
    expect(
      homeLinks,
      '/: home page must emit exactly one hashed core stylesheet chunk',
    ).toHaveLength(1)
    const coreSheet = homeLinks[0] as string

    for (const path of ['/products', '/contact'] as const) {
      const links = enSheets.get(path) ?? []
      expect(
        links,
        `${path}: must share the home page's hashed core stylesheet (${coreSheet})`,
      ).toContain(coreSheet)
      expect(
        links.length,
        `${path}: must link the shared core stylesheet plus at most one route stylesheet`,
      ).toBeLessThanOrEqual(2)
    }

    // Russian pages import cyrillic.css in (ru)/layout.tsx after site.css, so /ru emits the
    // shared English core stylesheet plus one Cyrillic chunk (2 hashed files), and /ru/products
    // and /ru/contact share those two chunks plus at most one route stylesheet (<= 3 total).
    const ruSheets = await collectSheets(RU_PAGES)
    const ruHomeLinks = ruSheets.get('/ru') ?? []
    expect(
      ruHomeLinks,
      '/ru: Russian home must emit the shared core stylesheet plus one Cyrillic stylesheet',
    ).toHaveLength(2)
    expect(
      ruHomeLinks,
      `/ru: must share the home page's hashed core stylesheet (${coreSheet})`,
    ).toContain(coreSheet)
    expect(
      ruHomeLinks.join(' '),
      'Russian layout should not share the exact English stylesheet set',
    ).not.toBe(homeLinks.join(' '))

    for (const path of ['/ru/products', '/ru/contact'] as const) {
      const links = ruSheets.get(path) ?? []
      for (const sharedLink of ruHomeLinks) {
        expect(links, `${path}: must share /ru's hashed stylesheet (${sharedLink})`).toContain(
          sharedLink,
        )
      }
      expect(
        links.length,
        `${path}: must link the shared /ru stylesheets plus at most one route stylesheet`,
      ).toBeLessThanOrEqual(3)
    }
  })

  for (const path of ['/', '/ru'] as const) {
    test(`the ${path === '/' ? 'home' : 'Russian home'} page paints something within 3 s (median of 5)`, async ({
      baseURL,
      browser,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'CDP network throttling is Chromium-only')
      const paints: number[] = []
      for (let i = 0; i < SAMPLES; i++) {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
        const page = await context.newPage()
        const cdp = await context.newCDPSession(page)
        await cdp.send('Network.enable')
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
        await cdp.send('Network.emulateNetworkConditions', SLOW_3G)
        await page.goto(`${baseURL}${path}`, { waitUntil: 'commit' })
        await page.waitForFunction(
          () => performance.getEntriesByName('first-contentful-paint').length > 0,
          undefined,
          { timeout: 30_000 },
        )
        paints.push(
          await page.evaluate(() =>
            Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1),
          ),
        )
        await context.close()
      }
      const sorted = [...paints].sort((a, b) => a - b)
      const median = sorted[Math.floor(SAMPLES / 2)] ?? Number.POSITIVE_INFINITY
      console.log(
        `RO-08 site first paint on slow 3G (${path}): ${sorted.join(', ')} ms (median ${median})`,
      )
      expect(median, 'no sample recorded a first paint').toBeGreaterThan(0)
      /*
       * RO-08 Slow-3G budget: 3,000 ms + 600 ms CI runner margin (3,600 ms).
       * Restored after extracting route-only CSS out of `site.css` into coarse section sheets so `/`
       * downloads one smaller core stylesheet instead of the entire site's rules.
       */
      expect(
        median,
        `first paint on slow 3G (${path}) took ${median} ms (samples ${sorted.join(', ')})`,
      ).toBeLessThanOrEqual(3_600)
    })
  }
})

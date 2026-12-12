import { describe, expect, it } from 'vitest'
import { parseViewerPath } from '@run-apparel/shared'
import { isMissingGarment, isWellKnownPath, shouldReturnNotFound } from './notFound'

/**
 * Every unknown URL on this host answered "200 OK" until 2026-09-04 — measured:
 * `/a/b/c`, `/rxps/nonexistent` and `/manifest.webmanifest` all returned the SPA
 * shell with a success status. To a crawler that is a soft 404.
 *
 * The narrow version was chosen deliberately: a well-formed but non-existent
 * product still returns 200, because deciding otherwise means a CMS lookup on every
 * request and that hop was measured and declined.
 */
const HTML = 'text/html; charset=utf-8'

function decide(pathname: string, contentType: string | null = HTML, method = 'GET') {
  return shouldReturnNotFound({
    pathname,
    method,
    routeParsed: parseViewerPath(pathname) !== null,
    contentType,
  })
}

describe('shouldReturnNotFound', () => {
  it('404s a path that cannot be a product page', () => {
    expect(decide('/a/b/c'), 'three segments is not /product/colour').toBe(true)
    expect(decide('/rxps/!!!'), 'a mangled colour is a broken link').toBe(true)
    expect(decide('//'), 'empty segments cannot name a product').toBe(true)
  })

  // Health check 2026-12-03: these answered Cloudflare's bare plain-text 500 live, because the
  // shared parser threw on the clipped escape before the Worker could decide anything.
  it('404s a link clipped mid-escape, instead of crashing the Worker', () => {
    expect(decide('/products/rxps/wine%'), 'a lone % after the colour').toBe(true)
    expect(decide('/products/rxps/wine%E0%A4%A'), 'a cut-off multi-byte escape').toBe(true)
    expect(decide('/rxps/%E0%A4%A'), 'the old bare shape too').toBe(true)
  })

  it('does NOT 404 a real product route', () => {
    expect(decide('/rxps/wine')).toBe(false)
    expect(decide('/rxps'), 'one segment is a product with no colour named').toBe(false)
    expect(decide('/rxps/wine/'), 'a trailing slash is the same page').toBe(false)
  })

  it('does NOT 404 a well-formed but unknown product — the deliberate limit', () => {
    // Deciding this needs a CMS lookup on every request: measured 0.56-0.72s and
    // explicitly declined. The page still adds its own noindex tag for this case.
    expect(decide('/nope/wine')).toBe(false)
    expect(decide('/rxps/nonexistent')).toBe(false)
  })

  it('never 404s the site root', () => {
    // `/` parses to null like every other non-product path, so without the explicit
    // exclusion this would 404 the homepage.
    expect(decide('/')).toBe(false)
  })

  it('never 404s a real file Static Assets served', () => {
    // Checked by CONTENT TYPE, not a list of known paths — that is what keeps this
    // correct as files are added, the same reasoning the /og/ branch uses.
    expect(decide('/robots.txt', 'text/plain; charset=utf-8')).toBe(false)
    expect(decide('/sitemap.xml', 'application/xml')).toBe(false)
    expect(decide('/og-default.jpg', 'image/jpeg')).toBe(false)
    expect(decide('/env/studio-soft.hdr', null)).toBe(false)
  })

  it('applies to GET and HEAD, and ignores POST and OPTIONS', () => {
    expect(decide('/a/b/c', HTML, 'HEAD')).toBe(true)
    expect(decide('/a/b/c', HTML, 'POST')).toBe(false)
    expect(decide('/a/b/c', HTML, 'OPTIONS')).toBe(false)
  })

  it('agrees with the app about what a product page is — negative control', () => {
    // If these two ever disagree, the Worker 404s a URL the app renders happily, or
    // waves through one the app calls unavailable. Both are worse than the bug this
    // fixes, so the shared parser is the single definition and this pins it.
    for (const path of ['/rxps/wine', '/rxps', '/RXPS/WINE']) {
      expect(parseViewerPath(path), `${path} must parse`).not.toBeNull()
      expect(decide(path), `${path} must not 404`).toBe(false)
    }
    for (const path of ['/a/b/c', '/rxps/!!!']) {
      expect(parseViewerPath(path), `${path} must not parse`).toBeNull()
      expect(decide(path), `${path} must 404`).toBe(true)
    }
  })
})

describe('a single segment carrying a dot is a missing FILE, not a product', () => {
  /**
   * ⚠️ THE DOCBLOCK ON `shouldReturnNotFound` NAMED `/manifest.webmanifest` AS ONE
   * OF THE THREE CASES THE FIX EXISTS FOR, AND IT WAS NEVER ONE OF THEM. Measured
   * live 2026-09-05, months after that shipped:
   *
   *     GET /manifest.webmanifest -> 200 text/html
   *     GET /favicon.ico          -> 200 text/html
   *
   * `normalizeSlug('manifest.webmanifest')` yields `manifest-webmanifest`, a valid
   * slug, so `parseViewerPath` accepted it and `routeParsed` short-circuited the
   * whole guard. A comment asserting behaviour the code did not have.
   */
  for (const pathname of [
    '/manifest.webmanifest',
    '/favicon.ico',
    '/sw.js',
    '/apple-touch-icon.png',
  ]) {
    it(`404s ${pathname}`, () => {
      expect(
        shouldReturnNotFound({
          pathname,
          method: 'GET',
          // TRUE on purpose — this is the exact state that defeated the old guard.
          routeParsed: true,
          contentType: 'text/html; charset=utf-8',
        }),
      ).toBe(true)
    })
  }

  // The website hands /products/<product>[/<colour>] (2026-09-28) and
  // /ru/products/<product>[/<colour>] (2026-11-16) to this Worker, so a missing file
  // under either folder is two or three segments, not one.
  for (const pathname of [
    '/products/manifest.webmanifest',
    '/products/favicon.ico',
    '/ru/products/manifest.webmanifest',
    '/ru/products/favicon.ico',
  ]) {
    it(`404s ${pathname} under the website's garment folder`, () => {
      expect(
        shouldReturnNotFound({
          pathname,
          method: 'GET',
          routeParsed: true,
          contentType: 'text/html; charset=utf-8',
        }),
      ).toBe(true)
    })
  }

  it('does NOT 404 a real product page, which has no dot (negative control)', () => {
    for (const pathname of [
      '/rxps/wine',
      '/rxps',
      '/r-milo-pro/bottle-green',
      '/products/rxps/wine',
      '/products/rxps',
      '/ru/products/rxps/wine',
      '/ru/products/rxps',
    ]) {
      expect(
        shouldReturnNotFound({
          pathname,
          method: 'GET',
          routeParsed: true,
          contentType: 'text/html; charset=utf-8',
        }),
        `${pathname} is a live garment URL and must never 404`,
      ).toBe(false)
    }
  })

  it('leaves a real FILE alone — a served asset is not a missing page', () => {
    // robots.txt and sitemap.xml both contain a dot and both exist. They are
    // excluded by CONTENT TYPE, not by path, which is what keeps this correct as
    // files are added — so the dot rule must not overtake that.
    expect(
      shouldReturnNotFound({
        pathname: '/robots.txt',
        method: 'GET',
        routeParsed: true,
        contentType: 'text/plain; charset=utf-8',
      }),
    ).toBe(false)
    expect(
      shouldReturnNotFound({
        pathname: '/sitemap.xml',
        method: 'GET',
        routeParsed: true,
        contentType: 'application/xml',
      }),
    ).toBe(false)
  })

  it('404s missing files on HEAD, while still refusing to 404 the site root, POST, or OPTIONS', () => {
    expect(
      shouldReturnNotFound({
        pathname: '/',
        method: 'GET',
        routeParsed: false,
        contentType: 'text/html',
      }),
    ).toBe(false)
    expect(
      shouldReturnNotFound({
        pathname: '/favicon.ico',
        method: 'HEAD',
        routeParsed: true,
        contentType: 'text/html',
      }),
    ).toBe(true)
    expect(
      shouldReturnNotFound({
        pathname: '/favicon.ico',
        method: 'POST',
        routeParsed: true,
        contentType: 'text/html',
      }),
    ).toBe(false)
    expect(
      shouldReturnNotFound({
        pathname: '/favicon.ico',
        method: 'OPTIONS',
        routeParsed: true,
        contentType: 'text/html',
      }),
    ).toBe(false)
  })
})

describe('isWellKnownPath', () => {
  it('recognises the reserved prefix', () => {
    expect(isWellKnownPath('/.well-known/ai-catalog.json')).toBe(true)
    expect(isWellKnownPath('/.well-known/security.txt')).toBe(true)
    expect(isWellKnownPath('/.well-known')).toBe(true)
    expect(isWellKnownPath('/.well-known/')).toBe(true)
    // A three-segment well-known path is still under the prefix, even though
    // `parseViewerPath` would already reject it on segment count alone.
    expect(isWellKnownPath('/.well-known/nested/thing.json')).toBe(true)
  })

  it('leaves an ordinary route alone — negative control', () => {
    expect(isWellKnownPath('/rxps/wine')).toBe(false)
    expect(isWellKnownPath('/rxps')).toBe(false)
    expect(isWellKnownPath('/')).toBe(false)
    // A dot elsewhere in the path is not the reserved prefix.
    expect(isWellKnownPath('/manifest.webmanifest')).toBe(false)
  })
})

describe('/.well-known/ is never a product page — 2026-09-24', () => {
  /**
   * ⚠️ MEASURED LIVE 2026-09-24: `GET /.well-known/ai-catalog.json` answered
   * 200 with the SPA shell. `normalizeSlug('.well-known')` and
   * `normalizeSlug('ai-catalog.json')` both strip their dot and come out as
   * ordinary-looking slugs (`well-known` / `ai-catalog-json`), so
   * `parseViewerPath` accepted the pair as a two-segment product route and
   * `routeParsed` was TRUE — the same failure shape as the `/manifest.webmanifest`
   * case above, just one directory up. Lighthouse 13.5.0's
   * `agentic-browsing/ard-schema` audit fetches exactly this path and fails
   * whenever it gets a 200.
   */
  it('404s regardless of what the shared parser makes of the path', () => {
    // TRUE on purpose — this is the exact state that let the bug through: the
    // dot-stripping in `normalizeSlug` makes `.well-known/...` look parseable.
    expect(
      shouldReturnNotFound({
        pathname: '/.well-known/ai-catalog.json',
        method: 'GET',
        routeParsed: true,
        contentType: 'text/html; charset=utf-8',
      }),
      '/.well-known/ai-catalog.json must 404 even though parseViewerPath accepts it',
    ).toBe(true)
    // The parser agrees it is unparseable in this case too — either way, 404.
    expect(
      shouldReturnNotFound({
        pathname: '/.well-known/other.json',
        method: 'GET',
        routeParsed: parseViewerPath('/.well-known/other.json') !== null,
        contentType: 'text/html; charset=utf-8',
      }),
    ).toBe(true)
  })

  it('agrees with parseViewerPath about the shape of the actual defect', () => {
    // Pin the root cause: the shared parser really does accept this path as a
    // route today. If this ever starts returning null, `isWellKnownPath` is
    // still correct but the docblock's reasoning above is stale.
    expect(parseViewerPath('/.well-known/ai-catalog.json')).toEqual({
      productSlug: 'well-known',
      colourSlug: 'ai-catalog-json',
    })
  })

  it('does not touch a real product route that happens to contain a dot-free segment', () => {
    expect(decide('/rxps/wine')).toBe(false)
    expect(decide('/r-milo-pro/bottle-green')).toBe(false)
  })
})

/*
 * 2026-09-30 (owner: yes, for search robots only). Measured live that day as Googlebot:
 * `/products/nope/nope` answered 200 with the generic shell and no `noindex` in the HTML
 * it was handed, a soft 404. The robot-only path ALREADY asks the CMS about the garment to
 * build its preview, so for a robot the answer costs nothing extra. A person's request
 * still never waits on the CMS and still gets the branded page; the limit documented on
 * `shouldReturnNotFound` is unchanged for them.
 */
describe('isMissingGarment', () => {
  it('is true only when the CMS itself said the garment does not exist', () => {
    expect(isMissingGarment(404)).toBe(true)
  })

  it('is false for an outage, so a slow CMS can never tell Google a live garment is gone', () => {
    for (const status of [500, 502, 503, 504, 429, 403, 408]) {
      expect(isMissingGarment(status), `status ${status}`).toBe(false)
    }
    expect(isMissingGarment(null), 'a timeout or a thrown fetch has no status').toBe(false)
  })

  it('is false for a success', () => {
    expect(isMissingGarment(200)).toBe(false)
  })
})

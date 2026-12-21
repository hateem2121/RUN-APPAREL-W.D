import { withPayload } from '@payloadcms/next/withPayload'
import { TRACKER_CSP } from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import {
  effectiveHeader,
  PUBLIC_FEED_SOURCES,
  PUBLIC_PAGE_CSP,
  PUBLIC_PAGE_SOURCES,
  PUBLIC_VIEWER_VARY,
  withPublicViewerVary,
} from '../publicViewerHeaders.mjs'

/**
 * L1, second attempt. THIS TEST EXISTS BECAUSE THE FIRST ONE COULD NOT FAIL.
 *
 * `publicViewer.test.ts` asserts that the handler's returned `Response` carries
 * `Vary: Origin, …`. It does, it always did, and it passed on every run — while
 * production served `vary: Sec-CH-Prefers-Color-Scheme` with no `Origin` for the
 * entire time L1 was believed fixed. The assertion was true one layer above where
 * the behaviour is decided.
 *
 * So this test never inspects a header we set. It asks the question a client asks:
 * given every rule Next will apply, in order, WHICH ONE WINS. And it runs the real
 * `withPayload`, so the day Payload changes its own header rule, this fails here
 * rather than in production.
 *
 * Do not replace this with a string match on next.config.mjs. The bug was never a
 * missing string — it was a losing position in an array.
 */

const VIEWER_PATH = '/api/public/viewer/rxps/wine'

/**
 * Resolve a config's header rules, refusing to guess if `headers()` is missing.
 * A silent `?? []` here would turn "Payload stopped emitting header rules" into an
 * empty array and a passing negative control, which is the failure mode this whole
 * file exists to avoid.
 */
const rulesOf = async (config: { headers?: () => unknown }) => {
  const headers = config.headers
  if (typeof headers !== 'function') {
    throw new Error('config has no headers() — withPayload changed shape')
  }
  return await headers()
}

/** Stands in for the app's own SECURITY_HEADERS rule, which Payload wraps. */
const appConfig = () => ({
  headers: async () => [
    { source: '/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }] },
  ],
})

describe('public viewer Vary header', () => {
  it('NEGATIVE CONTROL: without the wrapper, Payload overrides Vary and Origin is lost', async () => {
    // This is the shipped-and-inert state, reproduced. If this assertion ever
    // starts failing, Payload stopped appending its blanket rule and the wrapper
    // below may no longer be needed — check before deleting anything.
    const rules = await rulesOf(withPayload(appConfig()))

    expect(effectiveHeader(rules, VIEWER_PATH, 'Vary')).toBe('Sec-CH-Prefers-Color-Scheme')
    expect(effectiveHeader(rules, VIEWER_PATH, 'Vary')).not.toContain('Origin')
  })

  it('sends Origin on the public viewer API, because the rule is appended last', async () => {
    const rules = await rulesOf(withPublicViewerVary(withPayload(appConfig())))

    expect(effectiveHeader(rules, VIEWER_PATH, 'Vary')).toBe(PUBLIC_VIEWER_VARY)
    expect(effectiveHeader(rules, VIEWER_PATH, 'Vary')).toContain('Origin')
  })

  it('still varies on the colour-scheme hint, which the override would otherwise drop', async () => {
    // The rule replaces Payload's on this path rather than merging with it, so
    // omitting this token here would silently narrow the header.
    const rules = await rulesOf(withPublicViewerVary(withPayload(appConfig())))

    expect(effectiveHeader(rules, VIEWER_PATH, 'Vary')).toContain('Sec-CH-Prefers-Color-Scheme')
  })

  it("leaves /admin on Payload's own Vary, so theme detection is untouched", async () => {
    // Payload uses Sec-CH-Prefers-Color-Scheme to pick the admin theme. Widening
    // Vary across every path would change caching for the whole admin for a
    // reason that only applies to one public endpoint.
    const rules = await rulesOf(withPublicViewerVary(withPayload(appConfig())))

    expect(effectiveHeader(rules, '/admin', 'Vary')).toBe('Sec-CH-Prefers-Color-Scheme')
  })

  it('does not disturb the security headers the app already sets', async () => {
    const rules = await rulesOf(withPublicViewerVary(withPayload(appConfig())))

    expect(effectiveHeader(rules, VIEWER_PATH, 'X-Content-Type-Options')).toBe('nosniff')
  })
})

/*
 * The hidden second fetch (2026-09-29). Payload's blanket rule sends
 * `Critical-CH: Sec-CH-Prefers-Color-Scheme` on every path, for the admin's theme. On a FIRST
 * visit Chrome has not sent that hint, so it throws the page away and fetches it again:
 * Lighthouse (mobile) showed the live /products as a 307 to itself costing 0.7–3.0 s before
 * the first byte. The public pages never read the hint — their theme is CSS — so they send an
 * empty Critical-CH (nothing is critical, nothing to retry for), while the admin keeps Payload's.
 */
describe('public pages: no Critical-CH retry', () => {
  it("NEGATIVE CONTROL: without the wrapper, every public page inherits Payload's Critical-CH", async () => {
    const rules = await rulesOf(withPayload(appConfig()))
    for (const page of PUBLIC_PAGE_SOURCES) {
      expect(effectiveHeader(rules, page, 'Critical-CH'), page).toBe('Sec-CH-Prefers-Color-Scheme')
    }
  })

  it('every public page sends an empty Critical-CH, because its rule is appended last', async () => {
    const rules = await rulesOf(withPublicViewerVary(withPayload(appConfig())))
    for (const page of PUBLIC_PAGE_SOURCES) {
      expect(effectiveHeader(rules, page, 'Critical-CH'), page).toBe('')
    }
  })

  it("leaves /admin on Payload's own Critical-CH, so its theme detection is untouched", async () => {
    const rules = await rulesOf(withPublicViewerVary(withPayload(appConfig())))
    expect(effectiveHeader(rules, '/admin', 'Critical-CH')).toBe('Sec-CH-Prefers-Color-Scheme')
    expect(effectiveHeader(rules, '/admin/collections/products', 'Critical-CH')).toBe(
      'Sec-CH-Prefers-Color-Scheme',
    )
  })
})

describe('public feeds: cross-origin CORP and no Critical-CH', () => {
  it('sets empty Critical-CH and cross-origin CORP on /llms-full.txt, /ru/llms.txt, and /journal/rss.xml', async () => {
    const rules = await rulesOf(withPublicViewerVary(withPayload(appConfig())))
    expect(PUBLIC_FEED_SOURCES).toEqual(['/llms-full.txt', '/ru/llms.txt', '/journal/rss.xml'])
    for (const feed of PUBLIC_FEED_SOURCES) {
      expect(effectiveHeader(rules, feed, 'Critical-CH'), feed).toBe('')
      expect(effectiveHeader(rules, feed, 'Cross-Origin-Resource-Policy'), feed).toBe(
        'cross-origin',
      )
      expect(effectiveHeader(rules, feed, 'Content-Security-Policy'), feed).toBe(PUBLIC_PAGE_CSP)
    }
  })

  it('keeps same-origin CORP on /journal/<slug> HTML posts', async () => {
    const rules = await rulesOf(withPublicViewerVary(withPayload(appConfig())))
    expect(
      effectiveHeader(rules, '/journal/sialkot-production', 'Cross-Origin-Resource-Policy'),
    ).toBe('same-origin')
  })
})

describe('scoped Link headers: HTML pages only, never feeds/robots/sitemap/md twins', () => {
  it('emits locale-appropriate llms.txt and .md twin links on HTML pages', async () => {
    const rules = await rulesOf(withPublicViewerVary(withPayload(appConfig())))
    expect(effectiveHeader(rules, '/about', 'Link')).toBe(
      '</about.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="alternate"; type="text/markdown"',
    )
    expect(effectiveHeader(rules, '/custom-teamwear-manufacturer', 'Link')).toBe(
      '</custom-teamwear-manufacturer.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="alternate"; type="text/markdown"',
    )
    expect(effectiveHeader(rules, '/guides/aql-inspection', 'Link')).toBe(
      '</guides/aql-inspection.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="alternate"; type="text/markdown"',
    )
    expect(effectiveHeader(rules, '/ru/about', 'Link')).toBe(
      '</ru/about.md>; rel="alternate"; type="text/markdown", </ru/llms.txt>; rel="alternate"; type="text/markdown"',
    )
    expect(effectiveHeader(rules, '/ru/guides/aql-inspection', 'Link')).toBe(
      '</ru/guides/aql-inspection.md>; rel="alternate"; type="text/markdown", </ru/llms.txt>; rel="alternate"; type="text/markdown"',
    )
    expect(effectiveHeader(rules, '/', 'Link')).toBe(
      '</llms.txt>; rel="alternate"; type="text/markdown"',
    )
    expect(effectiveHeader(rules, '/ru', 'Link')).toBe(
      '</ru/llms.txt>; rel="alternate"; type="text/markdown"',
    )
    expect(effectiveHeader(rules, '/contact', 'Link')).toBe(
      '</llms.txt>; rel="alternate"; type="text/markdown"',
    )
    expect(effectiveHeader(rules, '/ru/contact', 'Link')).toBe(
      '</ru/llms.txt>; rel="alternate"; type="text/markdown"',
    )
  })

  it('never emits Link headers on robots.txt, sitemap.xml, llms files, RSS, or .md twins', async () => {
    const rules = await rulesOf(withPublicViewerVary(withPayload(appConfig())))
    for (const nonHtml of [
      '/robots.txt',
      '/sitemap.xml',
      '/llms.txt',
      '/llms-full.txt',
      '/ru/llms.txt',
      '/about.md',
      '/ru/about.md',
      '/guides/aql-inspection.md',
    ]) {
      expect(effectiveHeader(rules, nonHtml, 'Link'), nonHtml).toBeUndefined()
    }
    expect(effectiveHeader(rules, '/journal/rss.xml', 'Link')).toBe('')
  })
})

/**
 * The cookie choice's two trackers (2026-09-30). `publicViewerHeaders.mjs` is loaded by
 * next.config.mjs under plain Node and cannot import the shared TypeScript, so its policy
 * carries a pinned copy of the tracker hosts. These keep the copy honest.
 */
describe('public pages: the tracker hosts', () => {
  const directive = (name: string) =>
    PUBLIC_PAGE_CSP.split('; ').find((entry) => entry.startsWith(`${name} `)) ?? ''

  it('carries every host the shared list names, each in its own directive', () => {
    for (const host of TRACKER_CSP.script) expect(directive('script-src')).toContain(host)
    for (const host of TRACKER_CSP.connect) expect(directive('connect-src')).toContain(host)
    for (const host of TRACKER_CSP.img) expect(directive('img-src')).toContain(host)
  })

  /*
   * ⚠️ LIVEINTENT STAYS OUT. Apollo's script tries to load `d-code.liadm.com` to identify a
   * visitor as a person; the owner chose company-level tracking only, and the missing host
   * is what makes the browser enforce that.
   */
  it('never admits LiveIntent', () => {
    expect(PUBLIC_PAGE_CSP).not.toMatch(/liadm/)
  })

  // Trackers load only scripts and report home: no frames, no forms, no plugins.
  it('opens nothing but script, connect and image sources to them', () => {
    for (const name of ['frame-ancestors', 'form-action', 'object-src', 'base-uri', 'worker-src']) {
      expect(directive(name)).not.toMatch(/google|apollo|aplo/)
    }
  })
})

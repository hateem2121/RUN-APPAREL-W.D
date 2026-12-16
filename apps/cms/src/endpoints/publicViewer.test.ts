import { DEFAULT_SITE_SETTINGS, EMPTY_FOOTER } from '@run-apparel/shared'
import type { PayloadRequest } from 'payload'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { keptRenders } from '../../pageCache.mjs'
import { COPY_KEY_HEADER } from '../../pageCopy.mjs'
import * as reportCaughtModule from '../lib/reportCaught'
import {
  __clearSiteSettingsCache,
  publicViewerDefaultColourEndpoint,
  publicViewerEndpoint,
  VIEWER_PRODUCT_SELECT,
} from './publicViewer'
import { __clearRelatedCache } from './relatedGarments'
import { __clearViewerCache } from './viewerCache'
import { __clearViewerSiteSettingsCache } from './viewerSiteSettings'

/**
 * The HANDLER half of the only public door in this system.
 *
 * WHY THIS IS A SEPARATE FILE FROM projectViewer.test.ts. That file tests the
 * projection — which fields cross the boundary — and it is thorough. It cannot test
 * any of what is here, because none of it is in the projection: the two route
 * registrations, the slug normalisation, the 404 body/status/headers, the cache
 * lifetime, and the `expectColour` distinction. All of that lives in the handler,
 * and the handler was at 0% coverage. "The projection is tested" reads as "the
 * endpoint is tested" and is not the same claim.
 *
 * THE ONE THAT WOULD ACTUALLY BITE. `expectColour` separates "the visitor named a
 * colour and it was mangled" (a broken QR → 404) from "the visitor named no colour"
 * (→ the default). Collapsing the two — the obvious "simplification", since both
 * end up checking an empty string — makes a mistyped colourway slug silently serve
 * the default garment as though nothing were wrong. A buyer scanning a tag for Wine
 * would be shown Navy and told nothing. There is no error, no log, and no automated
 * signal anywhere else in the repo that would notice; the colourway-slug contract is
 * printed on physical tags, so this is unrecoverable after the fact.
 *
 * `X-Robots-Tag: noindex` on the 404 is likewise asserted rather than assumed: these
 * URLs are printed on garment tags and get scraped, and an indexed "not available"
 * page for a real product code is a lasting embarrassment rather than a bug.
 */

const media = (url: string) => ({
  url,
  alt: 'a',
  width: 1200,
  height: 1500,
  mimeType: 'image/webp',
})

const PRODUCT = {
  productCode: 'N001',
  slug: 'n001',
  productName: 'Velocity Tee',
  category: 'Sportswear',
  variantMode: 'single-glb-variants',
  glbAsset: media('/media/n001.glb'),
  posterFallback: media('/media/fallback.webp'),
  status: 'published',
  colourways: [
    {
      variantId: 'N001-NAVY',
      displayName: 'Navy',
      slug: 'navy',
      sequence: 1,
      posterPreview: media('/media/navy.webp'),
      altText: 'navy',
      active: true,
    },
    {
      variantId: 'N001-WINE',
      displayName: 'Wine',
      slug: 'wine',
      sequence: 2,
      posterPreview: media('/media/wine.webp'),
      altText: 'wine',
      active: true,
    },
  ],
}

interface ReqOptions {
  product?: Record<string, unknown> | null
  settings?: Record<string, unknown>
  url?: string
}

const makeReq = (
  routeParams: Record<string, string>,
  { product = PRODUCT, settings = {}, url = 'https://cms.example/api/x' }: ReqOptions = {},
): { req: PayloadRequest; find: ReturnType<typeof vi.fn> } => {
  const find = vi.fn().mockResolvedValue({ docs: product ? [product] : [] })
  const req = {
    routeParams,
    url,
    payload: {
      find,
      findGlobal: vi.fn().mockResolvedValue(settings),
    },
  } as unknown as PayloadRequest
  return { req, find }
}

/**
 * The garment's own reads: the ones asking for ONE slug. Since polish S6 an answer also reads
 * the published list for "More from <category>" (kept a minute, relatedGarments.ts), which
 * these counts are not about.
 */
const productQueries = (find: ReturnType<typeof vi.fn>): unknown[] =>
  find.mock.calls.filter(([args]) => Array.isArray(args?.where?.and))

const withColour = publicViewerEndpoint.handler as (req: PayloadRequest) => Promise<Response>
const defaultColour = publicViewerDefaultColourEndpoint.handler as (
  req: PayloadRequest,
) => Promise<Response>

/**
 * ⚠️ THE CACHE IS PROCESS-WIDE, SO IT SURVIVES BETWEEN TESTS UNLESS IT IS CLEARED.
 *
 * This is not tidiness. Without it, the first test to request a product seeds an entry
 * and every later test asking for the same slug is answered from it — so a case that
 * REMOVES a product's colourways and expects a 404 gets the earlier payload instead, and
 * fails. Exactly that happened when the cache was added, which is a fair description of
 * the production behaviour too: for up to the 60s TTL, an isolate keeps serving the last
 * good projection. That is the trade the owner accepted for the public pages on
 * 2026-09-05 and it is documented in viewerCache.ts — but a test must not depend on it.
 */
afterEach(() => {
  __clearViewerCache()
  __clearRelatedCache()
  __clearViewerSiteSettingsCache()
  vi.restoreAllMocks()
  delete process.env.CMS_PUBLIC_URL
})

describe('public viewer endpoint registration', () => {
  it('registers both routes, and the colourless one is a distinct path', () => {
    expect(publicViewerEndpoint.path).toBe('/public/viewer/:productSlug/:colourSlug')
    expect(publicViewerDefaultColourEndpoint.path).toBe('/public/viewer/:productSlug')
    expect(publicViewerEndpoint.method).toBe('get')
    expect(publicViewerDefaultColourEndpoint.method).toBe('get')
  })
})

describe('GET /api/public/viewer/:productSlug/:colourSlug', () => {
  it('serves the requested colourway with a cacheable response', async () => {
    const { req } = makeReq({ productSlug: 'n001', colourSlug: 'wine' })
    const res = await withColour(req)

    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      colourways: { slug: string }[]
      selectedColourway: { slug: string }
    }
    expect(body.colourways.map((c) => c.slug)).toEqual(['navy', 'wine'])
    expect(body.selectedColourway.slug).toBe('wine')
    // L1 + L2, 2026-08-18. These two used to prove a CONFIGURABLE value reached
    // the header. The value is now a constant, because all three configuration
    // layers controlled something with no observable effect — perfProbe.test.ts
    // records that a Worker's own response never reaches the edge cache. The
    // directives themselves are unchanged on purpose: the finding was the inert
    // knob, not the header.
    expect(res.headers.get('Cache-Control')).toBe('public, s-maxage=60, stale-while-revalidate=300')
    // ACAO on this response varies by request Origin (Payload's cors allowlist,
    // verified live against a hostile origin). Without Origin in Vary a shared
    // cache can serve the no-ACAO variant to the viewer's cross-origin fetch and
    // the browser blocks it — "REFERENCE UNAVAILABLE", intermittently.
    expect(res.headers.get('Vary')).toContain('Origin')
    expect(res.headers.get('Vary')).toContain('Sec-CH-Prefers-Color-Scheme')
  })

  /*
   * robots.txt lets crawlers fetch this path since 2026-09-30, because a garment page
   * cannot be rendered without it (lib/robotsTxt.ts has the account). That makes the raw
   * JSON a candidate for a search result, so the 200 says `noindex` as the 404 always did.
   * Asked twice on purpose: the second answer comes from the in-process cache, which builds
   * its own Response and once carried a different header set from the first.
   */
  it('marks the 200 noindex, from the database and from the cache', async () => {
    const first = await withColour(makeReq({ productSlug: 'n001', colourSlug: 'wine' }).req)
    const second = await withColour(makeReq({ productSlug: 'n001', colourSlug: 'wine' }).req)

    for (const res of [first, second]) {
      expect(res.status).toBe(200)
      expect(res.headers.get('X-Robots-Tag')).toBe('noindex')
    }
  })

  it('only ever queries for PUBLISHED products', async () => {
    // The single most important line in the handler: drop the status clause and every
    // draft garment — including ones with placeholder pricing or half-finished
    // artwork — becomes reachable by anyone who guesses the slug.
    const { req, find } = makeReq({ productSlug: 'n001', colourSlug: 'navy' })
    await withColour(req)

    const where = find.mock.calls[0]?.[0]?.where as { and?: Record<string, unknown>[] }
    expect(JSON.stringify(where.and)).toContain('"status":{"equals":"published"}')
  })

  it.each([
    ['an empty product slug', { productSlug: '', colourSlug: 'navy' }],
    ['a missing product slug', { colourSlug: 'navy' }],
    ['an empty colour slug', { productSlug: 'n001', colourSlug: '' }],
    ['a colour slug that normalises to nothing', { productSlug: 'n001', colourSlug: '///' }],
  ])('404s on %s without touching the database', async (_label, params) => {
    const { req, find } = makeReq(params as Record<string, string>)
    const res = await withColour(req)

    expect(res.status).toBe(404)
    await expect(res.json()).resolves.toEqual({
      error: 'not_found',
      message: 'This reference link is not valid.',
    })
    expect(find, 'a malformed link must not cost a D1 query').not.toHaveBeenCalled()
  })

  /**
   * HOSTILE LINKS REACH THE DATABASE ONLY AS A PLAIN SLUG. This is the one public door that
   * turns URL text into a query, and the 2026-09-26 audit could only spot-check it. The
   * query is parameterised by Payload's adapter anyway; this pins the layer in front of
   * it, so a later "just pass the param through" cannot quietly widen what reaches D1.
   */
  const SAFE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
  const slugsQueried = (find: ReturnType<typeof vi.fn>): unknown[] => {
    const where = find.mock.calls[0]?.[0]?.where as { and: Record<string, { equals: unknown }>[] }
    return where.and.flatMap((clause) => ('slug' in clause ? [clause.slug?.equals] : []))
  }

  it.each([
    "rxps' OR '1'='1",
    'rxps"; DROP TABLE products;--',
    'rxps/../../users',
    'rxps%27%20OR%201=1',
    '<script>alert(1)</script>',
  ])('passes %j to the database only as a plain slug, still published-only', async (hostile) => {
    // Negative control first: the raw input really is unsafe, so the assertion below is
    // measuring the handler's cleaning and not a harmless string.
    expect(SAFE_SLUG.test(hostile)).toBe(false)

    const { req, find } = makeReq({ productSlug: hostile, colourSlug: 'navy' }, { product: null })
    const res = await withColour(req)

    expect(res.status).toBe(404)
    const queried = slugsQueried(find)
    expect(queried).toHaveLength(1)
    expect(String(queried[0])).toMatch(SAFE_SLUG)
    expect(String(queried[0])).not.toBe(hostile)
    const where = find.mock.calls[0]?.[0]?.where as { and?: Record<string, unknown>[] }
    expect(JSON.stringify(where.and)).toContain('"status":{"equals":"published"}')
  })

  it('404s when the product is not published or does not exist', async () => {
    const { req } = makeReq({ productSlug: 'nope', colourSlug: 'navy' }, { product: null })
    const res = await withColour(req)

    expect(res.status).toBe(404)
    await expect(res.json()).resolves.toMatchObject({ error: 'not_found' })
  })

  it('404s when the product has no active colourway left', async () => {
    const retired = {
      ...PRODUCT,
      colourways: PRODUCT.colourways.map((c) => ({ ...c, active: false })),
    }
    const { req } = makeReq({ productSlug: 'n001', colourSlug: 'navy' }, { product: retired })
    const res = await withColour(req)

    expect(res.status).toBe(404)
  })

  it('marks every 404 noindex and gives it a short shared cache life', async () => {
    const { req } = makeReq({ productSlug: 'gone', colourSlug: 'navy' }, { product: null })
    const res = await withColour(req)

    expect(res.headers.get('X-Robots-Tag')).toBe('noindex')
    expect(res.headers.get('Cache-Control')).toBe('public, s-maxage=30')
    // A 404 is the cheapest thing a shared cache would keep, and its ACAO varies
    // by Origin exactly as the 200's does.
    expect(res.headers.get('Vary')).toContain('Origin')
  })

  it('IGNORES a cache lifetime left in site settings — the knob is gone', async () => {
    // L2, 2026-08-18. This test used to assert the opposite: that a settings value
    // reached the header. It is INVERTED rather than deleted, because the removal
    // is the behaviour worth pinning. A stale `cacheSeconds` may still sit in the
    // D1 row — the column was deliberately left in place rather than rebuilding
    // the table — and it must not come back to life.
    const { req } = makeReq(
      { productSlug: 'n001', colourSlug: 'navy' },
      { settings: { viewerApi: { cacheSeconds: 120 } } },
    )
    const res = await withColour(req)

    expect(res.headers.get('Cache-Control')).toBe('public, s-maxage=60, stale-while-revalidate=300')
    expect(res.headers.get('Cache-Control')).not.toContain('120')
  })
})

describe('GET /api/public/viewer/:productSlug (colourless form)', () => {
  /**
   * This route exists because a tag printed with only the product code, or a buyer
   * trimming the URL back, produced the "reference unavailable" page for a product
   * that was published and working.
   */
  it('resolves to the default colour with no colour slug supplied', async () => {
    const { req } = makeReq({ productSlug: 'n001' })
    const res = await defaultColour(req)

    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      selectedColourway: { slug: string }
      requestedColourwayUnavailable: boolean
      fallbackMessage: string | null
    }
    expect(body.selectedColourway.slug).toBe('navy')

    // The handler's own comment says this route "deliberately does NOT set
    // requestedColourwayUnavailable", and that is a visitor-facing difference rather
    // than an implementation detail: setting it would show someone who simply trimmed
    // the URL the notice "the colourway linked by this QR is no longer active",
    // implying their tag is dead when nothing is wrong with it.
    expect(body.requestedColourwayUnavailable).toBe(false)
    expect(body.fallbackMessage).toBeNull()
  })

  it('still 404s on a product slug that normalises to nothing', async () => {
    const { req, find } = makeReq({ productSlug: '  ' })
    const res = await defaultColour(req)

    expect(res.status).toBe(404)
    expect(find).not.toHaveBeenCalled()
  })

  /**
   * THE ASYMMETRY THAT MUST NOT BE "SIMPLIFIED" AWAY. Same empty colour slug, two
   * different correct answers, decided only by which route was matched. If these two
   * assertions ever agree, a mangled colourway on a printed QR tag has started
   * silently serving the default garment.
   */
  it('distinguishes "named no colour" from "named a colour that was mangled"', async () => {
    const trimmed = makeReq({ productSlug: 'n001' })
    const mangled = makeReq({ productSlug: 'n001', colourSlug: '' })

    expect(await defaultColour(trimmed.req).then((r) => r.status)).toBe(200)
    expect(await withColour(mangled.req).then((r) => r.status)).toBe(404)
  })
})

describe('asset origin resolution', () => {
  it('uses CMS_PUBLIC_URL when set, so media URLs are absolute for crawlers', async () => {
    process.env.CMS_PUBLIC_URL = 'https://cms.wear-run.help/'
    const { req } = makeReq({ productSlug: 'n001', colourSlug: 'navy' })
    const body = (await withColour(req).then((r) => r.json())) as {
      product: { posterFallback: { url: string } }
    }

    // Note the trailing slash on the env var: it must be stripped, or every asset URL
    // arrives with a double slash and the link-preview card silently loses its image.
    expect(body.product.posterFallback.url).toBe('https://cms.wear-run.help/media/fallback.webp')
  })

  it('falls back to the request origin when CMS_PUBLIC_URL is unset', async () => {
    const { req } = makeReq(
      { productSlug: 'n001', colourSlug: 'navy' },
      { url: 'https://fallback.example/api/public/viewer/n001/navy' },
    )
    const body = (await withColour(req).then((r) => r.json())) as {
      product: { posterFallback: { url: string } }
    }

    expect(body.product.posterFallback.url).toBe('https://fallback.example/media/fallback.webp')
  })
})

/**
 * The cache, asserted as the thing it exists for: NOT reaching the database.
 *
 * Measured 2026-09-06, five samples per URL: this endpoint answered in 1,178–1,291 ms
 * against 41–49 ms for the viewer's own HTML on the same page, and `/api/health` on the
 * same host answered in 265–338 ms — so ~900 ms of it is the two D1 reads and the
 * projection. Asserting a duration here would be a flaky way of saying the same thing;
 * asserting that `payload.find` is not called again says it exactly.
 *
 * ⚠️ EACH CASE CLEARS THE CACHE FIRST. Without that these pass for the wrong reason —
 * whichever ran first would seed the entry the others then read. The `afterEach` above
 * covers the rest of the file; these clear at the start because they care about the very
 * first request.
 */
describe('the in-process payload cache', () => {
  it('answers a repeat request without touching the database', async () => {
    __clearViewerCache()
    const first = makeReq({ productSlug: 'n001', colourSlug: 'wine' })
    const a = await withColour(first.req)
    expect(productQueries(first.find)).toHaveLength(1)

    const second = makeReq({ productSlug: 'n001', colourSlug: 'wine' })
    const b = await withColour(second.req)
    expect(second.find, 'the second request must not query D1').not.toHaveBeenCalled()
    expect(await b.json()).toEqual(await a.json())
    expect(b.headers.get('Vary'), 'a cached answer keeps the same headers').toBe(
      'Origin, Sec-CH-Prefers-Color-Scheme',
    )
  })

  it('the negative control: a different colourway is a different entry', async () => {
    __clearViewerCache()
    await withColour(makeReq({ productSlug: 'n001', colourSlug: 'wine' }).req)
    const other = makeReq({ productSlug: 'n001', colourSlug: 'navy' })
    await withColour(other.req)
    expect(
      productQueries(other.find),
      'a different colour must not be served from wine’s entry',
    ).toHaveLength(1)
  })

  /**
   * ⚠️ THE ORIGIN IS PART OF THE KEY BECAUSE IT IS PART OF THE BODY — every poster and
   * model URL is resolved against it. Serving one origin's payload to another looks like a
   * broken image, not like a caching mistake.
   */
  it('does not serve one origin’s payload to another', async () => {
    __clearViewerCache()
    process.env.CMS_PUBLIC_URL = 'https://cms.wear-run.help'
    await withColour(makeReq({ productSlug: 'n001', colourSlug: 'wine' }).req)
    process.env.CMS_PUBLIC_URL = 'http://localhost:3100'
    const local = makeReq({ productSlug: 'n001', colourSlug: 'wine' })
    const res = await withColour(local.req)
    expect(productQueries(local.find), 'a different origin must re-query').toHaveLength(1)
    const body = (await res.json()) as { product: { posterFallback: { url: string } } }
    expect(body.product.posterFallback.url).toContain('localhost:3100')
  })

  it('caches verified 404s for 30s per content version without re-querying D1, and never caches 500s', async () => {
    __clearViewerCache()
    __clearRelatedCache()
    __clearSiteSettingsCache()

    // 5 repeated unknown-slug requests with the same content version:
    // 3 D1 queries on first miss (products, site-settings, related), 0 on the next 4 hits.
    const v42Key =
      'pages/cms.wear-run.help/shape-abc/42/api/public/viewer/previous-colour-of-velocity-performance-jersey/wine'
    const calls = []
    for (let i = 0; i < 5; i += 1) {
      const reqObj = makeReq(
        { productSlug: 'previous-colour-of-velocity-performance-jersey', colourSlug: 'wine' },
        { product: null },
      )
      ;(reqObj.req as unknown as { headers: Headers }).headers = new Headers({
        [COPY_KEY_HEADER]: v42Key,
      })
      const res = await keptRenders().run({ spoiled: false }, () => withColour(reqObj.req))
      expect(res.status).toBe(404)
      expect(res.headers.get('X-Robots-Tag')).toBe('noindex')
      expect(res.headers.get('Cache-Control')).toBe('public, s-maxage=30')
      calls.push(
        reqObj.find.mock.calls.length +
          (reqObj.req.payload.findGlobal as ReturnType<typeof vi.fn>).mock.calls.length,
      )
    }
    expect(calls, 'first miss runs 3 D1 queries; 4 cached hits run 0').toEqual([3, 0, 0, 0, 0])

    // Content version bump (e.g. admin publishes the slug) misses the negative cache and queries D1.
    const published = makeReq({
      productSlug: 'previous-colour-of-velocity-performance-jersey',
      colourSlug: 'wine',
    })
    ;(published.req as unknown as { headers: Headers }).headers = new Headers({
      [COPY_KEY_HEADER]:
        'pages/cms.wear-run.help/shape-abc/43/api/public/viewer/previous-colour-of-velocity-performance-jersey/wine',
    })
    const afterPublish = await keptRenders().run({ spoiled: false }, () =>
      withColour(published.req),
    )
    expect(afterPublish.status).toBe(200)
    expect(productQueries(published.find)).toHaveLength(1)

    // A D1 error (500) is never cached: the next request must query D1 again.
    const failing = makeReq({ productSlug: 'd1-blip', colourSlug: 'wine' })
    failing.find.mockRejectedValue(new Error('D1_ERROR: export in progress'))
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const errRes = await withColour(failing.req)
    quiet.mockRestore()
    expect(errRes.status).toBe(500)

    const retry = makeReq({ productSlug: 'd1-blip', colourSlug: 'wine' })
    const okRes = await withColour(retry.req)
    expect(okRes.status).toBe(200)
    expect(productQueries(retry.find)).toHaveLength(1)
  })
})

/**
 * POLISH S6 — "More from <category>" rides on the garment's own answer (relatedGarments.ts).
 */
describe('the other garments of its category (polish S6)', () => {
  // Absolute media addresses: a card refuses a Payload-relative one, which is a 403 on a public
  // page (projectPublic.ts, FA-O-10).
  const garment = (slug: string, category: string) => ({
    ...PRODUCT,
    slug,
    productName: `Garment ${slug}`,
    productCode: slug.toUpperCase(),
    category,
    colourways: PRODUCT.colourways.map((colour) => ({
      ...colour,
      posterPreview: media(`https://media.wear-run.com/${slug}-${colour.slug}.webp`),
    })),
  })
  /** The published list in the website's order; n001 (PRODUCT) is Sportswear, second. */
  const LIST = [
    garment('a', 'Sportswear'),
    PRODUCT,
    garment('b', 'Sportswear'),
    garment('c', 'Outerwear'),
    garment('d', 'Sportswear'),
    garment('e', 'Sportswear'),
    garment('f', 'Sportswear'),
  ]

  const reqWithList = (colourSlug: string, list: unknown[] | Error) => {
    const find = vi.fn(async (args: { where?: { and?: unknown } }) => {
      if (Array.isArray(args?.where?.and)) return { docs: [PRODUCT] }
      if (list instanceof Error) throw list
      return { docs: list }
    })
    const req = {
      routeParams: { productSlug: 'n001', colourSlug },
      url: 'https://cms.example/api/x',
      payload: { find, findGlobal: vi.fn().mockResolvedValue({}) },
    } as unknown as PayloadRequest
    return { req, find }
  }
  type Related = { slug: string; colourSlug: string; imageUrl: string | null }
  const relatedOf = async (req: PayloadRequest) =>
    ((await (await withColour(req)).json()) as { related?: Related[] }).related

  it('sends the four that follow this garment in its category, none from another', async () => {
    const related = await relatedOf(reqWithList('wine', LIST).req)
    expect(related?.map((entry) => entry.slug)).toEqual(['b', 'd', 'e', 'f'])
  })

  it('opens each at its default colour, with the website card’s picture', async () => {
    const [first] = (await relatedOf(reqWithList('wine', LIST).req)) ?? []
    expect(first).toMatchObject({
      slug: 'b',
      colourSlug: 'navy',
      imageUrl: 'https://media.wear-run.com/b-navy.webp',
    })
  })

  it('reads the published list once a minute, not on every answer', async () => {
    const wine = reqWithList('wine', LIST)
    await withColour(wine.req)
    const navy = reqWithList('navy', LIST)
    await withColour(navy.req)
    const listReads = (find: ReturnType<typeof vi.fn>) =>
      find.mock.calls.length - productQueries(find).length
    expect(listReads(wine.find)).toBe(1)
    expect(listReads(navy.find), 'the second answer reads it from memory').toBe(0)
  })

  it('asks for the list while the settings are still on their way, never after', async () => {
    // The answer is the slowest thing on a garment page; a read after the settings would add
    // its whole time to every first scan of an isolate.
    const events: string[] = []
    const { req, find } = reqWithList('wine', LIST)
    const list = find.getMockImplementation()
    if (!list) throw new Error('reqWithList gives `find` an implementation')
    find.mockImplementation(async (args: { where?: { and?: unknown } }) => {
      if (!Array.isArray(args?.where?.and)) events.push('list asked')
      return list(args)
    })
    ;(req.payload as unknown as { findGlobal: unknown }).findGlobal = vi.fn(async () => {
      events.push('settings asked')
      await new Promise((resolve) => setTimeout(resolve, 5))
      events.push('settings answered')
      return {}
    })
    await withColour(req)
    expect(events).toEqual(['settings asked', 'list asked', 'settings answered'])
  })

  it('a failed list sends the garment without the section, never a failure', async () => {
    const { req } = reqWithList('wine', new Error('D1 is having a bad minute'))
    const res = await withColour(req)
    expect(res.status).toBe(200)
    expect(((await res.json()) as { related?: Related[] }).related).toEqual([])
  })
})

/*
 * ⚠️ THE ROUND TRIPS (2026-10-07). An uncached answer took 4.0–4.5 s from Pakistan: the CMS
 * Worker runs beside the visitor (`cf-placement: local-ISB`), the database is in ENAM about
 * 0.4 s away, and the answer made about ten trips there one after another. Each `find` with
 * Payload's default pagination runs a COUNT before the read (drizzle `findMany`), and each
 * with joins on runs the `rawUploads` subquery and then fetches those uploads. These tests
 * fail if either comes back, or if the three reads stop starting together, and prove the
 * answer did not change by a byte for it.
 */
describe('the database round trips behind one answer (2026-10-07)', () => {
  type FindArgs = {
    where?: { and?: unknown }
    pagination?: boolean
    joins?: unknown
    select?: Record<string, unknown>
  }
  /** Database trips a `find` costs before its pictures: the read, a COUNT, the join. */
  const tripsFor = (args: FindArgs): number =>
    1 + (args.pagination === false ? 0 : 1) + (args.joins === false ? 0 : 1)

  const LIST = [PRODUCT, { ...PRODUCT, slug: 'n002', productCode: 'N002' }]
  const reqCounting = () => {
    const find = vi.fn(async (args: FindArgs) =>
      Array.isArray(args?.where?.and) ? { docs: [PRODUCT] } : { docs: LIST },
    )
    const findGlobal = vi.fn().mockResolvedValue({})
    const req = {
      routeParams: { productSlug: 'n001', colourSlug: 'wine' },
      url: 'https://cms.example/api/x',
      payload: { find, findGlobal },
    } as unknown as PayloadRequest
    return { req, find, findGlobal }
  }

  it('the trip counter counts a COUNT and a join (control: it can see the old cost)', () => {
    expect(tripsFor({}), 'Payload’s defaults: count + read + join').toBe(3)
    expect(tripsFor({ pagination: false, joins: false })).toBe(1)
  })

  it('asks for no COUNT and no CLO-file join, on the garment or on the list', async () => {
    const { req, find, findGlobal } = reqCounting()
    expect((await withColour(req)).status).toBe(200)
    expect(find).toHaveBeenCalledTimes(2)
    for (const [args] of find.mock.calls) {
      expect(args, 'a COUNT or a join came back').toMatchObject({ pagination: false, joins: false })
    }
    const trips =
      find.mock.calls.reduce((sum, [args]) => sum + tripsFor(args), 0) +
      findGlobal.mock.calls.length
    expect(trips, 'one trip each for the garment, the list and the settings').toBe(3)
  })

  it('starts the settings and the list before the garment has answered', async () => {
    const events: string[] = []
    const { req, find, findGlobal } = reqCounting()
    find.mockImplementation(async (args: FindArgs) => {
      if (Array.isArray(args?.where?.and)) {
        events.push('garment asked')
        await new Promise((resolve) => setTimeout(resolve, 5))
        events.push('garment answered')
        return { docs: [PRODUCT] }
      }
      events.push('list asked')
      return { docs: LIST }
    })
    findGlobal.mockImplementation(async () => {
      events.push('settings asked')
      return {}
    })
    await withColour(req)
    expect(events.indexOf('settings asked')).toBeGreaterThan(-1)
    expect(events.indexOf('settings asked')).toBeLessThan(events.indexOf('garment answered'))
    expect(events.indexOf('list asked')).toBeGreaterThan(-1)
    expect(events.indexOf('list asked')).toBeLessThan(events.indexOf('garment answered'))
  })

  it('answers byte for byte as it did with the COUNT, the join and unprojected list docs', async () => {
    // What Payload returned BEFORE: pagination fields on the result, the populated `rawUploads`
    // join, and unprojected columns/child tables/uploads on every garment in the related list.
    const withExtraFields = (product: Record<string, unknown>) => ({
      ...product,
      shortDescription: 'Unselected description',
      fileColours: ['Navy', 'Wine'],
      fileColourDetails: [{ name: 'Navy', hex: '#112233' }],
      performanceFeatures: [{ feature: 'Moisture wicking' }],
      customisationIntro: { root: { children: [] } },
      customisationSteps: [{ title: 'Step 1', body: 'Print' }],
      colourways: (product.colourways as Record<string, unknown>[]).map((colour) => ({
        ...colour,
        glbAsset: media('/media/colourway.glb'),
        renderScreen: media('/media/render-screen.webp'),
      })),
    })
    const withJoin = (product: Record<string, unknown>) => ({
      ...withExtraFields(product),
      rawUploads: {
        docs: [
          {
            id: 7,
            filename: 'N001-export.glb',
            status: 'ready',
            resultGlb: media('/media/n001-result.glb'),
          },
        ],
        hasNextPage: false,
      },
    })
    const applySelect = (
      doc: Record<string, unknown>,
      select?: Record<string, unknown>,
    ): Record<string, unknown> => {
      if (!select) return doc
      const out: Record<string, unknown> = {}
      for (const [key, spec] of Object.entries(select)) {
        if (spec === true) {
          out[key] = doc[key]
        } else if (spec && typeof spec === 'object' && Array.isArray(doc[key])) {
          out[key] = (doc[key] as Record<string, unknown>[]).map((row) =>
            applySelect(row, spec as Record<string, unknown>),
          )
        }
      }
      return out
    }
    const paged = (docs: unknown[]) => ({
      docs,
      totalDocs: docs.length,
      limit: 10,
      totalPages: 1,
      page: 1,
      pagingCounter: 1,
      hasPrevPage: false,
      hasNextPage: false,
      prevPage: null,
      nextPage: null,
    })
    let projectedProductDoc: Record<string, unknown> | null = null
    let projectedListDocs: Record<string, unknown>[] = []
    const answer = async (before: boolean) => {
      __clearViewerCache()
      __clearRelatedCache()
      __clearViewerSiteSettingsCache()
      const list = LIST.map((doc) => (before ? withJoin(doc) : withExtraFields(doc)))
      const find = vi.fn(async (args: FindArgs) => {
        if (Array.isArray(args?.where?.and)) {
          const first = list[0]!
          const doc = before ? first : applySelect(withJoin(first), args.select)
          if (!before) projectedProductDoc = doc
          return before ? paged([doc]) : { docs: [doc] }
        }
        const docs = before ? list : list.map((doc) => applySelect(withJoin(doc), args.select))
        if (!before) projectedListDocs = docs
        return before ? paged(docs) : { docs }
      })
      const req = {
        routeParams: { productSlug: 'n001', colourSlug: 'wine' },
        url: 'https://cms.example/api/x',
        payload: { find, findGlobal: vi.fn().mockResolvedValue({}) },
      } as unknown as PayloadRequest
      const res = await withColour(req)
      expect(res.status).toBe(200)
      return res.text()
    }
    const before = await answer(true)
    const after = await answer(false)
    expect(after).toBe(before)
    // Control: the fixture really did carry the join, extra columns and a second garment for the
    // list, and the projected docs really had those unused fields stripped out.
    expect(JSON.stringify(withJoin(PRODUCT))).toContain('N001-export.glb')
    expect(JSON.stringify(projectedProductDoc)).not.toContain('N001-export.glb')
    expect(JSON.stringify(projectedProductDoc)).not.toContain('fileColours')
    expect(JSON.stringify(projectedProductDoc)).not.toContain('fileColourDetails')
    expect(JSON.stringify(projectedListDocs)).not.toContain('N001-export.glb')
    expect(JSON.stringify(projectedListDocs)).not.toContain('render-screen.webp')
    expect(JSON.stringify(projectedListDocs)).not.toContain('Moisture wicking')
    expect(before).not.toContain('N001-export.glb')
    expect(before).toContain('"n002"')
  })

  it('projects product and related-card fields in D1 and omits shared mutable req from concurrent calls', async () => {
    const { req, find, findGlobal } = reqCounting()
    const res = await withColour(req)
    expect(res.status).toBe(200)
    const productCall = find.mock.calls.find(([args]) => Array.isArray(args?.where?.and))?.[0] as
      | {
          select?: Record<string, unknown>
          pagination?: boolean
          joins?: boolean
          depth?: number
          req?: unknown
        }
      | undefined
    expect(productCall).toBeDefined()
    expect(productCall?.pagination).toBe(false)
    expect(productCall?.joins).toBe(false)
    expect(productCall?.depth).toBe(1)
    expect(productCall?.req).toBeUndefined()
    expect(productCall?.select).toEqual(VIEWER_PRODUCT_SELECT)
    expect(productCall?.select).not.toHaveProperty('fileColours')
    expect(productCall?.select).not.toHaveProperty('fileColourDetails')
    expect(productCall?.select).not.toHaveProperty('rawUploads')
    expect(productCall?.select?.colourways).not.toHaveProperty('note')

    const settingsCall = findGlobal.mock.calls[0]?.[0] as
      | { slug?: string; depth?: number; req?: unknown }
      | undefined
    expect(settingsCall).toEqual({ slug: 'site-settings', depth: 0 })
    expect(settingsCall?.req).toBeUndefined()

    const relatedCall = find.mock.calls.find(([args]) => !Array.isArray(args?.where?.and))?.[0] as
      | {
          select?: Record<string, unknown>
          pagination?: boolean
          joins?: boolean
          depth?: number
          req?: unknown
        }
      | undefined
    expect(relatedCall).toBeDefined()
    expect(relatedCall?.pagination).toBe(false)
    expect(relatedCall?.joins).toBe(false)
    expect(relatedCall?.depth).toBe(1)
    expect(relatedCall?.req).toBeUndefined()
    expect(relatedCall?.select).toEqual({
      slug: true,
      productName: true,
      productCode: true,
      category: true,
      status: true,
      sortOrder: true,
      posterFallback: true,
      colourways: {
        slug: true,
        active: true,
        renderImage: true,
        posterPreview: true,
      },
    })
    expect(relatedCall?.select).not.toHaveProperty('glbAsset')
    expect(relatedCall?.select?.colourways).not.toHaveProperty('glbAsset')
  })

  it('reads site-settings once across a 5-garment warmup for the same content version, refreshes on version change, and bypasses when unversioned', async () => {
    const findGlobal = vi.fn().mockResolvedValue({ companyName: 'RUN APPAREL' })
    const makeWarmReq = (productSlug: string, copyKey?: string) => {
      const product = { ...PRODUCT, slug: productSlug, productCode: productSlug.toUpperCase() }
      const find = vi.fn(async (args: FindArgs) =>
        Array.isArray(args?.where?.and) ? { docs: [product] } : { docs: LIST },
      )
      const req = {
        routeParams: { productSlug, colourSlug: 'wine' },
        url: `https://cms.example/api/public/viewer/${productSlug}/wine`,
        ...(copyKey ? { headers: new Headers({ [COPY_KEY_HEADER]: copyKey }) } : {}),
        payload: { find, findGlobal },
      } as unknown as PayloadRequest
      return req
    }

    // 5 distinct garments under content version 42: 1 site-settings read instead of 5.
    for (const slug of ['g1', 'g2', 'g3', 'g4', 'g5']) {
      const res = await keptRenders().run({ spoiled: false }, () =>
        withColour(
          makeWarmReq(slug, `pages/cms.wear-run.help/shape-abc/42/api/public/viewer/${slug}/wine`),
        ),
      )
      expect(res.status).toBe(200)
    }
    expect(
      findGlobal,
      '5-garment warmup reads site-settings once per version',
    ).toHaveBeenCalledTimes(1)

    // New content version triggers a fresh site-settings read.
    await keptRenders().run({ spoiled: false }, () =>
      withColour(
        makeWarmReq('g1', 'pages/cms.wear-run.help/shape-abc/43/api/public/viewer/g1/wine'),
      ),
    )
    expect(findGlobal, 'version change refreshes site-settings').toHaveBeenCalledTimes(2)

    // Unversioned kept render bypasses the cache.
    await keptRenders().run({ spoiled: false }, () => withColour(makeWarmReq('g2')))
    expect(findGlobal, 'unversioned kept render reads site-settings fresh').toHaveBeenCalledTimes(3)
  })

  it('coalesces concurrent in-flight site-settings reads and never caches a failed read', async () => {
    let resolveSettings: (value: Record<string, unknown>) => void = () => {}
    const findGlobal = vi.fn(
      () =>
        new Promise<Record<string, unknown>>((resolve) => {
          resolveSettings = resolve
        }),
    )
    const makeReqFor = (slug: string) => {
      const product = { ...PRODUCT, slug, productCode: slug.toUpperCase() }
      return {
        routeParams: { productSlug: slug, colourSlug: 'wine' },
        url: `https://cms.example/api/public/viewer/${slug}/wine`,
        headers: new Headers({
          [COPY_KEY_HEADER]: `pages/cms.wear-run.help/shape-abc/99/api/public/viewer/${slug}/wine`,
        }),
        payload: {
          find: vi.fn(async (args: FindArgs) =>
            Array.isArray(args?.where?.and) ? { docs: [product] } : { docs: LIST },
          ),
          findGlobal,
        },
      } as unknown as PayloadRequest
    }

    const p1 = keptRenders().run({ spoiled: false }, () => withColour(makeReqFor('c1')))
    const p2 = keptRenders().run({ spoiled: false }, () => withColour(makeReqFor('c2')))
    expect(findGlobal, 'concurrent misses share one in-flight settings read').toHaveBeenCalledTimes(
      1,
    )
    resolveSettings({ companyName: 'RUN APPAREL' })
    const [r1, r2] = await Promise.all([p1, p2])
    expect(r1.status).toBe(200)
    expect(r2.status).toBe(200)

    // Failed site-settings read degrades to defaults, is never cached, and recovers on retry.
    __clearSiteSettingsCache()
    const reportSpy = vi.spyOn(reportCaughtModule, 'reportCaught').mockResolvedValue(undefined)
    const failingGlobal = vi.fn().mockRejectedValueOnce(new Error('D1_ERROR: site_settings stall'))
    const failReq = {
      routeParams: { productSlug: 'n001', colourSlug: 'wine' },
      url: 'https://cms.example/api/public/viewer/n001/wine',
      payload: {
        find: vi.fn(async () => ({ docs: [PRODUCT] })),
        findGlobal: failingGlobal,
      },
    } as unknown as PayloadRequest
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const errRes = await withColour(failReq)
    quiet.mockRestore()
    expect(errRes.status).toBe(200)
    expect(reportSpy).toHaveBeenCalledTimes(1)

    failingGlobal.mockResolvedValueOnce({ companyName: 'RUN APPAREL' })
    const retryRes = await withColour(failReq)
    expect(retryRes.status).toBe(200)
    expect(failingGlobal, 'failed read left cache empty so retry hit D1').toHaveBeenCalledTimes(2)
    const retryBody = (await retryRes.json()) as { siteSettings: { companyName: string } }
    expect(retryBody.siteSettings.companyName).toBe('RUN APPAREL')
  })

  it('reuses the 60s related-garment cache across kept draws for the same content version, and refreshes when the version changes', async () => {
    const listReads = (find: ReturnType<typeof vi.fn>) =>
      find.mock.calls.filter(([args]) => !Array.isArray(args?.where?.and)).length

    const makeKeptReq = (colourSlug: string, copyKey?: string) => {
      const { req, find } = reqCounting()
      req.routeParams = { productSlug: 'n001', colourSlug }
      if (copyKey) {
        ;(req as unknown as { headers: Headers }).headers = new Headers({
          [COPY_KEY_HEADER]: copyKey,
        })
      }
      return { req, find }
    }

    const v42a = makeKeptReq(
      'wine',
      'pages/cms.wear-run.help/shape-abc/42/api/public/viewer/n001/wine',
    )
    const v42b = makeKeptReq(
      'navy',
      'pages/cms.wear-run.help/shape-abc/42/api/public/viewer/n001/navy',
    )
    const v43 = makeKeptReq(
      'wine',
      'pages/cms.wear-run.help/shape-abc/43/api/public/viewer/n001/wine',
    )
    const unversioned = makeKeptReq('navy')

    await keptRenders().run({ spoiled: false }, () => withColour(v42a.req))
    expect(listReads(v42a.find)).toBe(1)

    await keptRenders().run({ spoiled: false }, () => withColour(v42b.req))
    expect(listReads(v42b.find), 'same content version reuses the 60s cache').toBe(0)

    await keptRenders().run({ spoiled: false }, () => withColour(v43.req))
    expect(listReads(v43.find), 'new content version refreshes from D1').toBe(1)

    await keptRenders().run({ spoiled: false }, () => withColour(unversioned.req))
    expect(listReads(unversioned.find), 'missing version header falls back to fresh D1 read').toBe(
      1,
    )
  })
})

describe('site-settings cache and D1 fallback (Sentry CMS-A / CMS-E)', () => {
  const makeSettingsReq = (
    routeParams: Record<string, string>,
    {
      product = PRODUCT,
      findGlobal = vi.fn().mockResolvedValue({ companyName: 'RUN Apparel Live' }),
      copyKey,
    }: {
      product?: Record<string, unknown> | null
      findGlobal?: ReturnType<typeof vi.fn>
      copyKey?: string
    } = {},
  ) => {
    const find = vi.fn(async (args: { where?: { and?: unknown } }) =>
      Array.isArray(args?.where?.and) ? { docs: product ? [product] : [] } : { docs: [PRODUCT] },
    )
    const req = {
      routeParams,
      url: 'https://cms.example/api/x',
      ...(copyKey ? { headers: new Headers({ [COPY_KEY_HEADER]: copyKey }) } : {}),
      payload: { find, findGlobal },
    } as unknown as PayloadRequest
    return { req, find, findGlobal }
  }

  it('returns 200 with DEFAULT_SITE_SETTINGS and EMPTY_FOOTER on findGlobal rejection, reports to Sentry, spoils kept renders, and skips caching', async () => {
    const reportSpy = vi.spyOn(reportCaughtModule, 'reportCaught').mockResolvedValue(undefined)
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const d1Error = new Error('D1_ERROR', {
      cause: new Error('Currently processing a long-running export'),
    })
    const failing = makeSettingsReq(
      { productSlug: 'n001', colourSlug: 'wine' },
      { findGlobal: vi.fn().mockRejectedValue(d1Error) },
    )

    const render = { spoiled: false }
    const res = await keptRenders().run(render, () => withColour(failing.req))

    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      siteSettings: Record<string, unknown>
    }
    expect(body.siteSettings).toEqual({
      ...DEFAULT_SITE_SETTINGS,
      footer: EMPTY_FOOTER,
    })
    expect(reportSpy).toHaveBeenCalledTimes(1)
    expect(reportSpy).toHaveBeenCalledWith('viewer.site-settings', d1Error)
    expect(render.spoiled, 'a degraded answer must never be kept in edge cache or R2').toBe(true)
    expect(errorSpy).toHaveBeenCalledWith(
      '[public viewer] site-settings unavailable, using defaults:',
      d1Error,
      d1Error.cause,
    )

    // Neither the in-process viewer cache nor the isolate settings cache may hold the failure.
    const healthy = makeSettingsReq(
      { productSlug: 'n001', colourSlug: 'wine' },
      { findGlobal: vi.fn().mockResolvedValue({ companyName: 'Recovered Co' }) },
    )
    const nextRes = await withColour(healthy.req)
    expect(nextRes.status).toBe(200)
    expect(
      productQueries(healthy.find),
      'degraded response must skip writeViewerCache',
    ).toHaveLength(1)
    expect(healthy.findGlobal, 'failed settings read must not be cached').toHaveBeenCalledTimes(1)
    const nextBody = (await nextRes.json()) as { siteSettings: { companyName: string } }
    expect(nextBody.siteSettings.companyName).toBe('Recovered Co')
  })

  it('calls findGlobal once across viewer cache misses and 404s on a warm isolate', async () => {
    const first = makeSettingsReq(
      { productSlug: 'n001', colourSlug: 'wine' },
      { findGlobal: vi.fn().mockResolvedValue({ companyName: 'Warm Isolate Co' }) },
    )
    const second = makeSettingsReq(
      { productSlug: 'n001', colourSlug: 'navy' },
      { findGlobal: vi.fn().mockResolvedValue({ companyName: 'Should Not Be Read' }) },
    )
    const missing = makeSettingsReq(
      { productSlug: 'unknown-slug', colourSlug: 'navy' },
      {
        product: null,
        findGlobal: vi.fn().mockResolvedValue({ companyName: 'Should Not Be Read' }),
      },
    )

    const r1 = await withColour(first.req)
    const r2 = await withColour(second.req)
    const r3 = await withColour(missing.req)

    expect(r1.status).toBe(200)
    expect(r2.status).toBe(200)
    expect(r3.status).toBe(404)
    expect(r3.headers.get('X-Robots-Tag')).toBe('noindex')

    expect(first.findGlobal).toHaveBeenCalledTimes(1)
    expect(
      second.findGlobal,
      'warm isolate serves site-settings from memory on a viewer cache miss',
    ).not.toHaveBeenCalled()
    expect(
      missing.findGlobal,
      'warm isolate makes zero site-settings D1 queries on a 404',
    ).not.toHaveBeenCalled()

    const b2 = (await r2.json()) as { siteSettings: { companyName: string } }
    expect(b2.siteSettings.companyName).toBe('Warm Isolate Co')
  })

  it('reuses cached site-settings across kept draws for the same content version and refreshes on a new or missing version', async () => {
    const v42a = makeSettingsReq(
      { productSlug: 'n001', colourSlug: 'wine' },
      {
        copyKey: 'pages/cms.wear-run.help/shape-abc/42/api/public/viewer/n001/wine',
        findGlobal: vi.fn().mockResolvedValue({ companyName: 'Version 42 Co' }),
      },
    )
    const v42b = makeSettingsReq(
      { productSlug: 'n001', colourSlug: 'navy' },
      {
        copyKey: 'pages/cms.wear-run.help/shape-abc/42/api/public/viewer/n001/navy',
        findGlobal: vi.fn().mockResolvedValue({ companyName: 'Should Not Be Read' }),
      },
    )
    const v43 = makeSettingsReq(
      { productSlug: 'n001', colourSlug: 'wine' },
      {
        copyKey: 'pages/cms.wear-run.help/shape-abc/43/api/public/viewer/n001/wine',
        findGlobal: vi.fn().mockResolvedValue({ companyName: 'Version 43 Co' }),
      },
    )
    const unversioned = makeSettingsReq(
      { productSlug: 'n001', colourSlug: 'navy' },
      { findGlobal: vi.fn().mockResolvedValue({ companyName: 'Fresh Unversioned Co' }) },
    )

    await keptRenders().run({ spoiled: false }, () => withColour(v42a.req))
    expect(v42a.findGlobal).toHaveBeenCalledTimes(1)

    const r42b = await keptRenders().run({ spoiled: false }, () => withColour(v42b.req))
    expect(v42b.findGlobal, 'same content version reuses the 60s cache').not.toHaveBeenCalled()
    expect(
      ((await r42b.json()) as { siteSettings: { companyName: string } }).siteSettings.companyName,
    ).toBe('Version 42 Co')

    const r43 = await keptRenders().run({ spoiled: false }, () => withColour(v43.req))
    expect(v43.findGlobal, 'new content version refreshes from D1').toHaveBeenCalledTimes(1)
    expect(
      ((await r43.json()) as { siteSettings: { companyName: string } }).siteSettings.companyName,
    ).toBe('Version 43 Co')

    const rUnversioned = await keptRenders().run({ spoiled: false }, () =>
      withColour(unversioned.req),
    )
    expect(
      unversioned.findGlobal,
      'missing version header falls back to fresh D1 read',
    ).toHaveBeenCalledTimes(1)
    expect(
      ((await rUnversioned.json()) as { siteSettings: { companyName: string } }).siteSettings
        .companyName,
    ).toBe('Fresh Unversioned Co')
  })
})

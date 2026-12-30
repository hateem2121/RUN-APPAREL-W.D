import type { ViewerApiError, ViewerApiSuccess } from '@run-apparel/shared'
import { normalizeSlug } from '@run-apparel/shared'
import { convertLexicalToHTML } from '@payloadcms/richtext-lexical/html'
import type { Endpoint, Payload, PayloadRequest } from 'payload'
import { drawingToKeep, garmentTag } from '../../pageCache.mjs'
import { COPY_KEY_HEADER } from '../../pageCopy.mjs'
import { withViewerCors } from '../../publicCors.mjs'
import { patientReader } from '../lib/askAgain'
import { errorStatus, reportServerErrors } from '../lib/reportServerError'
import { buildViewerResponse, UnreadMediaError } from './projectViewer'
import { contentVersionFromCopyKey, pickRelated, publishedCards } from './relatedGarments'
import {
  readViewerCache,
  readViewerNotFoundCache,
  viewerCacheKey,
  viewerNotFoundCacheKey,
  writeViewerCache,
  writeViewerNotFoundCache,
} from './viewerCache'

/**
 * Explicit D1 column projection for `/api/public/viewer/*` covering only the fields read by
 * `buildViewerResponse` in `projectViewer.ts` and `isAddressableColourway` in `colourwayAccess.ts`.
 * Excludes internal/unused fields (`fileColours`, `fileColourDetails`, `variantsVerified`,
 * `catalogueUrl`, `rawUploads`, `colourways.note`) while keeping 200 JSON output byte-for-byte
 * identical.
 */
export const VIEWER_PRODUCT_SELECT = {
  productCode: true,
  slug: true,
  productName: true,
  category: true,
  variantMode: true,
  glbAsset: true,
  modelComingSoon: true,
  posterFallback: true,
  fabricComposition: true,
  gsm: true,
  performanceFeatures: {
    feature: true,
  },
  garmentFit: true,
  shortDescription: true,
  garmentType: true,
  customisationIntro: true,
  customisationSteps: {
    number: true,
    title: true,
    body: true,
  },
  frontCameraOrbit: true,
  backCameraOrbit: true,
  sideCameraOrbit: true,
  cameraTarget: true,
  defaultFieldOfView: true,
  retiredMessage: true,
  colourways: {
    variantId: true,
    displayName: true,
    slug: true,
    posterPreview: true,
    renderImage: true,
    renderScreen: true,
    glbAsset: true,
    altText: true,
    hexSwatch: true,
    active: true,
  },
} as const

const SETTINGS_TTL_MS = 60_000
let cachedSettings: {
  value: Record<string, unknown>
  expires: number
  version: string | null
} | null = null
const inFlightSettings = new Map<string, Promise<Record<string, unknown>>>()

/**
 * 60-second `contentVersion`-keyed isolate cache for `site-settings`, mirroring `publishedCards`
 * in `relatedGarments.ts`. Coalesces concurrent in-flight reads per isolate, bypasses the cache
 * when `fresh` (`keeping`) is true without a content version, and never caches failed D1 reads
 * (Sentry CMS-A: `site_settings` failures during D1 stalls must propagate as 500s).
 */
async function readSiteSettings(
  payload: Pick<Payload, 'findGlobal'>,
  {
    fresh = false,
    contentVersion = null,
  }: { fresh?: boolean; contentVersion?: string | null } = {},
): Promise<Record<string, unknown>> {
  const now = Date.now()
  if (cachedSettings && cachedSettings.expires > now) {
    if (!fresh || (contentVersion !== null && cachedSettings.version === contentVersion)) {
      return cachedSettings.value
    }
  }

  // Unversioned kept renders bypass both the isolate cache and in-flight coalescing so they
  // always read fresh from D1.
  if (fresh && contentVersion === null) {
    const value = (await payload.findGlobal({
      slug: 'site-settings',
      depth: 0,
    })) as unknown as Record<string, unknown>
    cachedSettings = { value, expires: Date.now() + SETTINGS_TTL_MS, version: null }
    return value
  }

  const flightKey = contentVersion ?? ''
  const existing = inFlightSettings.get(flightKey)
  if (existing) return existing

  const read = (async (): Promise<Record<string, unknown>> => {
    const value = (await payload.findGlobal({
      slug: 'site-settings',
      depth: 0,
    })) as unknown as Record<string, unknown>
    cachedSettings = { value, expires: Date.now() + SETTINGS_TTL_MS, version: contentVersion }
    return value
  })()

  inFlightSettings.set(flightKey, read)
  try {
    return await read
  } finally {
    if (inFlightSettings.get(flightKey) === read) {
      inFlightSettings.delete(flightKey)
    }
  }
}

/** Tests only: forget the kept site-settings entry and any in-flight reads. */
export function __clearSiteSettingsCache(): void {
  cachedSettings = null
  inFlightSettings.clear()
}

/**
 * GET /api/public/viewer/:productSlug/:colourSlug
 * GET /api/public/viewer/:productSlug            → the default colour
 *
 * The single read-only door between the private CMS and the public viewer.
 * Returns published data only, projected to the shared ViewerApiSuccess
 * shape — never drafts, users, internal notes or source-file references. The
 * projection itself lives in ./projectViewer (pure + unit-tested).
 *
 * The colourless form exists because a tag printed with only the product code,
 * or a buyer trimming the URL, produced the "reference unavailable" page for a
 * product that was published and working. It resolves to the default colour and
 * deliberately does NOT set `requestedColourwayUnavailable` — see projectViewer.
 */

/**
 * L2, 2026-08-18. This value used to be built from a three-layer cascade — a
 * `viewerApi.cacheSeconds` field in the CMS, then `VIEWER_API_CACHE_SECONDS`, then
 * a default of 60 — and four tests pinned it.
 *
 * All three layers controlled something with no observable effect here.
 * `perfProbe.test.ts` already recorded the measurement: "a Worker's own response
 * does not pass through the edge cache, so s-maxage buys nothing", and live probes
 * on 2026-08-17 found NO `cf-cache-status` header on these responses at all. A
 * settings field the owner can edit, expecting a performance change and getting
 * none, is worse than no field.
 *
 * ⚠️ THE VALUE IS DELIBERATELY UNCHANGED. The finding is that the knob was inert,
 * not that the directives were wrong — they are correct for the day a shared cache
 * sits in front of this, and changing them here would be an unrequested behaviour
 * change to every repeat view. Hardcoding removes the misleading control, nothing
 * else.
 */
const PUBLIC_CACHE_CONTROL = 'public, s-maxage=60, stale-while-revalidate=300'

/**
 * L1, 2026-08-18. `Vary` named only `Sec-CH-Prefers-Color-Scheme`, and this
 * response's `access-control-allow-origin` VARIES by request Origin — the allowlist
 * (`withPublicCors` below since CMS-02, Payload's `cors` before) grants viewer.wear-run.help
 * an ACAO header and a hostile origin none, verified live.
 *
 * A shared cache keyed without Origin can therefore store the no-ACAO variant and
 * serve it to the viewer's cross-origin fetch, which the browser blocks — the page
 * renders "REFERENCE UNAVAILABLE" intermittently, inside the 60s/300s window.
 *
 * Since 2026-10-07 something does: worker.mjs keeps these answers in Cloudflare's cache
 * (viewerApiCache.mjs). That cache ignores `Vary`, so it keeps them WITHOUT the CORS
 * headers and works those out again for each request; this header alone would not have
 * been enough.
 *
 * ⚠️ THIS HEADER IS NOT WHAT SHIPS, AND SETTING IT HERE WAS NOT ENOUGH. `withPayload`
 * appends a blanket `/:path*` rule carrying `Vary: Sec-CH-Prefers-Color-Scheme`
 * AFTER the app's own `headers()`, and Next lets the last matching rule win — so
 * from the merge of L1 until 2026-08-18 production answered without `Origin` while
 * this constant, and the test asserting it, were both green. What actually puts
 * `Origin` on the wire is the rule appended in `apps/cms/publicViewerHeaders.mjs`,
 * which is pinned by `src/publicViewerHeaders.test.ts` with a negative control.
 * Keep this value in step with `PUBLIC_VIEWER_VARY` there.
 */
const ORIGIN_VARY = 'Origin, Sec-CH-Prefers-Color-Scheme'

const notFound = (message: string): Response => {
  const body: ViewerApiError = { error: 'not_found', message }
  return Response.json(body, {
    status: 404,
    headers: {
      'Cache-Control': 'public, s-maxage=30',
      'X-Robots-Tag': 'noindex',
      // Same reasoning as ORIGIN_VARY below — this response's ACAO varies by
      // request Origin too, and a 404 is exactly the kind of cheap response a
      // shared cache would be most willing to keep.
      Vary: ORIGIN_VARY,
    },
  })
}

const richTextToHtml = (value: unknown): string => {
  if (!value || typeof value !== 'object') return ''
  try {
    return convertLexicalToHTML({
      data: value as Parameters<typeof convertLexicalToHTML>[0]['data'],
    })
  } catch {
    return ''
  }
}

/**
 * Headers for every 200, from the database or from the in-process cache. One function so
 * the two answers cannot drift apart.
 *
 * ⚠️ `noindex` SINCE 2026-09-30, WHEN robots.txt BEGAN LETTING CRAWLERS FETCH THIS PATH.
 * It had to: a garment page cannot be rendered without this answer, and with the fetch
 * refused Google drew all 205 pages in their did-not-load state (`lib/robotsTxt.ts`,
 * `RENDER_ALLOW`). A crawlable URL is a candidate for a search result, and raw JSON is not
 * a page. The header governs indexing THIS address only; a renderer still uses the body.
 *
 * `Cache-Tag` names the garment on every copy kept of this answer, so a save can delete them
 * (worker.mjs forgetGarments); a visitor never sees it (pageCache.mjs servedHeaders).
 */
const successHeaders = (slug: string): Record<string, string> => ({
  'Cache-Control': PUBLIC_CACHE_CONTROL,
  'X-Robots-Tag': 'noindex',
  Vary: ORIGIN_VARY,
  'Cache-Tag': garmentTag(slug),
})

/**
 * One handler, two routes. `expectColour` is what separates "the visitor named a
 * colour and it was mangled" (a broken link → 404) from "the visitor named no
 * colour at all" (→ the default). Deriving that from `params.colourSlug` being
 * empty would collapse the two, and a mangled colour would silently serve the
 * default as though nothing were wrong.
 */
const buildHandler =
  (expectColour: boolean) =>
  async (req: PayloadRequest): Promise<Response> => {
    const params = (req.routeParams ?? {}) as { productSlug?: string; colourSlug?: string }
    const productSlug = normalizeSlug(String(params.productSlug ?? ''))
    if (!productSlug) {
      return notFound('This reference link is not valid.')
    }
    let colourSlug: string | null = null
    if (expectColour) {
      colourSlug = normalizeSlug(String(params.colourSlug ?? ''))
      if (!colourSlug) {
        return notFound('This reference link is not valid.')
      }
    }

    const origin =
      process.env.CMS_PUBLIC_URL && process.env.CMS_PUBLIC_URL.length > 0
        ? process.env.CMS_PUBLIC_URL.replace(/\/$/, '')
        : new URL(req.url ?? 'http://localhost').origin

    /*
     * ⚠️ BEFORE THE DATABASE, WHICH IS THE ENTIRE POINT. Measured 2026-09-06, five samples
     * per URL: this endpoint answers in 1,178–1,291 ms against 41–49 ms for the viewer's
     * own HTML and 37–42 ms for the model — 25× slower than anything else on the page, and
     * not a cold start. Isolated against `/api/health` on the same host (265–338 ms),
     * ~900 ms of it is the two D1 reads below plus the projection.
     *
     * The poster's address only arrives in this answer, so nothing on the page can paint
     * until it does. See viewerCache.ts for why the BODY is cached and the Response is
     * not, and for the honest limit: a first scan of a cold isolate is unaffected.
     */
    const cacheKey = viewerCacheKey(origin, productSlug, colourSlug)
    /*
     * ⚠️ NOT WHILE worker.mjs DRAWS A COPY TO KEEP (viewerApiCache.mjs, 2026-10-07). That copy is
     * filed under the content version read just before, for up to a day; a body from this
     * memory could predate the save that version names, and would then outlive it everywhere.
     */
    const keeping = drawingToKeep()
    const contentVersion = contentVersionFromCopyKey(req.headers?.get?.(COPY_KEY_HEADER))
    const cached = keeping ? null : readViewerCache<ViewerApiSuccess>(cacheKey)
    if (cached) {
      return Response.json(cached, { headers: successHeaders(cached.product.slug) })
    }

    const notFoundKey = viewerNotFoundCacheKey(origin, productSlug, colourSlug, contentVersion)
    const canUseNotFoundCache = !keeping || contentVersion !== null
    const cachedNotFound = canUseNotFoundCache ? readViewerNotFoundCache(notFoundKey) : null
    if (cachedNotFound !== null) {
      return notFound(cachedNotFound)
    }

    /*
     * ⚠️ THREE READS AT ONCE, AND EACH AS FEW ROUND TRIPS AS IT CAN BE (2026-10-07). Measured
     * that day from Pakistan: an uncached answer took 4.0–4.5 s, because the CMS Worker runs
     * beside the visitor (`cf-placement: local-ISB`) and the database is in ENAM, ~0.4 s away,
     * and an answer made about ten trips there ONE AFTER ANOTHER: the garment's count, the
     * garment, its pictures, its CLO files, then the settings beside the list's count, the
     * list, its pictures and its CLO files. Four changes, none of which alters a byte of the
     * answer (publicViewer.test.ts proves that and counts the trips):
     * - `pagination: false`: Payload otherwise runs a COUNT before the read (drizzle
     *   `findMany`), and nothing here reads totalDocs or a page number;
     * - `joins: false`: the `rawUploads` join (the 3D file tab's "Your CLO files") is a
     *   subquery plus a fetch of those uploads, and neither projectViewer.ts nor
     *   projectPublic.ts reads it;
     * - `select: VIEWER_PRODUCT_SELECT`: projects only the columns read by projectViewer.ts;
     * - the settings and the list start WITH the garment instead of after it, both kept for
     *   60 s per isolate keyed by contentVersion, and omitting the shared mutable `req`
     *   (same concurrency pattern as endpoints/events.ts).
     */
    const database = patientReader(req.payload)
    const readProduct = async () => {
      const { docs } = await database.find({
        collection: 'products',
        where: {
          and: [{ slug: { equals: productSlug } }, { status: { equals: 'published' } }],
        },
        limit: 1,
        depth: 1,
        pagination: false,
        joins: false,
        select: VIEWER_PRODUCT_SELECT,
      })
      return docs[0] as unknown as Record<string, unknown> | undefined
    }
    const [product, settings, cards] = await Promise.all([
      readProduct(),
      // ⚠️ ONE global now, not two. `build-process` was read here on every public
      // request until 2026-09-05 and is retired — see the docblock on
      // buildViewerResponse for why a shared copy that silently overrode eleven
      // garments' bespoke text had to go.
      readSiteSettings(database, { fresh: keeping, contentVersion }),
      // The other garments for "More from <category>" (polish S6): relatedGarments.ts says
      // why they travel in this answer, and keeps them a minute per isolate.
      publishedCards(database, { fresh: keeping, contentVersion }),
    ])

    // Colours arrive with the product (inline array, populated at depth 1), so
    // the second query this endpoint used to run — a `where` against the old
    // top-level `colourways` collection — is gone. Ordering, the active filter and
    // the default colour are all derived from the array itself inside buildViewerResponse.
    //
    // The public projection (only whitelisted fields cross this boundary) lives
    // in a pure, unit-tested function. Null → no garment, or no usable colourway → 404.
    const project = (doc: Record<string, unknown> | undefined) =>
      doc
        ? buildViewerResponse(
            doc,
            (Array.isArray(doc.colourways) ? doc.colourways : []) as Record<string, unknown>[],
            settings,
            origin,
            colourSlug,
            { richTextToHtml },
          )
        : null
    let body: ReturnType<typeof project>
    try {
      body = project(product)
    } catch (error) {
      if (!(error instanceof UnreadMediaError)) throw error
      // A file the garment has was not read. Ask once more; a second failure is thrown, so it goes
      // out as an error nothing keeps, never as a garment without its 3D (projectViewer.ts).
      console.warn('[public viewer] reading the garment once more:', productSlug, error.message)
      body = project(await readProduct())
    }
    if (!body) {
      const message = 'This product reference is not currently available.'
      if (canUseNotFoundCache) writeViewerNotFoundCache(notFoundKey, message)
      return notFound(message)
    }
    body.related = pickRelated(cards, body.product.slug, body.product.category)

    // Only a successful projection enters the 60s positive cache; verified 404s above use
    // the separate bounded 30s negative tier, and thrown D1 errors are never cached.
    writeViewerCache(cacheKey, body)

    return Response.json(body, { headers: successHeaders(body.product.slug) })
  }

/**
 * THIS ROUTE GRANTS ITS OWN CORS, WITHOUT CREDENTIALS (audit CMS-02, 30 Nov 2026). Payload's global
 * `cors` list is empty (payload.config.ts says why), so the garment data, the one thing another
 * origin reads, names its readers here: the origins in `config.custom.viewerOrigins`
 * (VIEWER_ALLOWED_ORIGINS), by the rule in `publicCors.mjs`, which the edge's kept copies use too.
 * Payload then adds no origin of its own: `headersWithCors` skips a response that already has one,
 * and with an empty list it grants nothing anyway.
 *
 * ⚠️ AN ERROR ANSWER CARRIES THE GRANT TOO. A thrown error used to reach Payload's `routeError`,
 * whose answer took its CORS from the global list; with that list empty the browser would block
 * the 500 and the viewer would report "network" instead of "server" (`apps/viewer/src/lib/api.ts`).
 * So the error is answered here, in Payload's own shape and status (`routeError`: the message
 * hidden as "Something went wrong."), and still reported to Sentry by the same hook.
 */
function withPublicCors(handler: (req: PayloadRequest) => Promise<Response>) {
  return async (req: PayloadRequest): Promise<Response> => {
    let response: Response
    try {
      response = await handler(req)
    } catch (error) {
      console.error('[public viewer] answering an error', error)
      await reportServerErrors({ error, req } as Parameters<typeof reportServerErrors>[0])
      response = Response.json(
        { errors: [{ message: 'Something went wrong.' }] },
        { status: errorStatus(error), headers: { 'Cache-Control': 'no-store', Vary: ORIGIN_VARY } },
      )
    }
    const custom = req.payload?.config?.custom as { viewerOrigins?: string[] } | undefined
    const headers = withViewerCors(
      response.headers,
      req.headers?.get('origin') ?? null,
      custom?.viewerOrigins ?? [],
    )
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    })
  }
}

export const publicViewerEndpoint: Endpoint = {
  path: '/public/viewer/:productSlug/:colourSlug',
  method: 'get',
  handler: withPublicCors(buildHandler(true)),
}

/** GET /api/public/viewer/:productSlug — resolves to the product's default colour. */
export const publicViewerDefaultColourEndpoint: Endpoint = {
  path: '/public/viewer/:productSlug',
  method: 'get',
  handler: withPublicCors(buildHandler(false)),
}

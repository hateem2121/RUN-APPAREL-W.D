import {
  canonicalViewerPath,
  garmentPathPrefix,
  parseViewerPath,
  viewerApiPath,
} from '@run-apparel/shared'
import { CMS_API_ORIGIN, withApiPreload } from './apiPreload'
import {
  applyPageLanguage,
  applyRussianShellBody,
  OG_LOCALE,
  pageLanguage,
  russianAssetPreloads,
  withPageLanguage,
} from './pageLanguage'
import { withCompression } from './compression'
import { CRAWLER } from './crawlerAgents'
import { applyCrawlerCacheHeaders } from './crawlerCacheHeaders'
import { withDocumentIsolation } from './documentHeaders'
import { embeddedPayloadScript } from './embeddedPayload'
import { firstScreenMarkup } from './firstScreen'
import {
  PERSON_PAYLOAD_BUDGET_MS,
  personHeadMarkup,
  personPageHeaders,
  withinBudget,
  withoutValidators,
} from './personPayload'
import { withNoTransform } from './noTransform'
import type { Locale, ViewerApiSuccess } from '@run-apparel/shared'
import { OG_CARDS } from './og-cards'
import { oldViewerHostRedirect } from './oldViewerHost'
import {
  isMissingFileSegment,
  isMissingGarment,
  isWellKnownPath,
  shouldReturnNotFound,
} from './notFound'
import { buildPreview, type Preview } from './preview'
import { workerResponseHeaders } from './securityHeaders'
import { securityTxtResponse } from './securityTxt'
import { workerVersionResponse } from './workerVersion'

/**
 * The viewer's Worker. Its job is to give a shared link a preview card that
 * names the actual garment and colourway — a plain SPA fallback cannot change
 * per request, and per-request is exactly what a per-garment OG tag needs to be.
 *
 * ⚠️ IT ALSO GUARDED `/render` UNTIL 2026-08-17, refusing a `model=` host that
 * was not our own. That route and its guard went with the automatic poster
 * capture they served (owner decision — see apps/shrink/src/index.ts). Removing
 * a route removes its attack surface, but note what it also removed: the only
 * response this Worker built itself AT THE TIME (it builds a few again since: the
 * `/og/` 404, the old-host redirect and security.txt). `securityHeaders.ts` serves
 * them — read its header before adding the next `new Response`, because `_headers`
 * does NOT reach one.
 *
 * Until 2026-08-08 this project was static-assets-only. index.html carries one
 * set of Open Graph tags, and the SPA fallback serves that one document for every
 * route — so /n001/wine and /n001/lime unfurled identically, with the same
 * picture and the same sentence. A crawler does not run JavaScript, so App.tsx's
 * document.title never reaches it. Fixing that needs the response rewritten per
 * request, which needs a Worker.
 *
 * WHAT WAS CHECKED BEFORE ADDING ONE. `dist/_headers` — the CSP, HSTS and
 * Permissions-Policy — is applied by the asset router, and Cloudflare documents
 * only that it is "supported natively", never what happens to a response a Worker
 * pulled through the ASSETS binding. If it were applied before the binding,
 * adding this file would silently strip the CSP from every page and no test here
 * would notice. Measured on wrangler 4.114.0 on 2026-08-08: assets-only,
 * `env.ASSETS.fetch(request)` and `new Response(body, response)` all returned
 * identical CSP, HSTS and a deliberately non-default probe header, with an
 * X-Worker-Ran control proving the Worker was really in the path. See CLAUDE.md.
 *
 * ⚠️ ASSET REQUESTS NEVER REACH THIS FILE — measured, not read off the docs.
 * With `run_worker_first` unset, Workers Static Assets serves anything matching a
 * file in dist/ directly. Verified on wrangler 4.114.0 by logging every entry to
 * this handler: `/assets/index-*.js`, `/og/n001/wine.jpg` and `/` produced NO log
 * line at all, and `/n001/lime` produced one. So /assets/* keeps the
 * zero-overhead path it had before this file existed, and only SPA-fallback
 * routes cost anything.
 */

interface Env {
  ASSETS: Fetcher
  /**
   * The garment data, over a service binding: same account, no public hop. Since 22 Nov 2026 it
   * names the front door (run-apparel-site-door), which answers a kept copy without the CMS
   * Worker starting and hands everything else on to it (wrangler.jsonc has the measurements).
   */
  CMS: Fetcher
  /** Which version answered (wrangler.jsonc `version_metadata`; workerVersion.ts says why). */
  CF_VERSION_METADATA?: { id?: string }
}

/**
 * ONLY CRAWLERS GET THE REWRITE, AND THIS IS THE LOAD-BEARING DECISION IN THIS
 * FILE.
 *
 * Measured 2026-08-08, five requests each from a warm connection:
 *
 *   viewer.wear-run.help/n001/wine     (static HTML)   0.106 - 0.155 s
 *   cms /api/health                                    0.428 - 0.657 s
 *   cms /api/public/viewer/n001/wine                   1.77  - 2.27  s
 *
 * The payload endpoint costs about 1.9 s of server time — Payload plus a D1 query
 * plus the lexical→HTML conversion — and it is NOT edge-cached on either host
 * (cf-cache-status came back empty on cms.wear-run.help and on the workers.dev
 * URL alike; a Worker's own response does not pass through the edge cache, so its
 * `s-maxage=60` buys nothing). Putting that in front of the HTML would take a QR
 * scan from ~0.11 s to ~2 s to first byte — a 20x regression for every visitor,
 * to fix something no visitor can see.
 *
 * A crawler, by contrast, is fetching precisely because it wants the head, and
 * allows far longer (Facebook and WhatsApp both allow ~10 s). So it waits and the
 * visitor does not.
 *
 * The list can afford to be conservative: a crawler that is NOT matched falls
 * through to index.html's generic card, which is exactly what every link showed
 * before this file existed. The failure mode of a miss is "no worse than
 * yesterday", never a broken page.
 *
 * ⚠️ SINCE 2026-11-15 A PERSON'S GARMENT PAGE CARRIES ITS DATA TOO, BOUNDED (`personPayload.ts`).
 * The numbers above predate the CMS keeping these answers at the edge (2026-10-07): measured that
 * day a robot's page, which waits for the data, came back as fast as a person's. A person still
 * gets no rewritten head, and waits at most `PERSON_PAYLOAD_BUDGET_MS` before the page goes out
 * as it always did.
 *
 * ⚠️ EXCEPT FOR AN AI AGENT. A link unfurler that misses still shows a card; an AI agent that
 * misses gets the 16-word "Loading" shell and has nothing to quote (2026-10-08). The list
 * lives in `crawlerAgents.ts` so it can be tested.
 */

/** Cache lifetime for a crawled payload, in seconds. Matches the CMS's own s-maxage. */
const PREVIEW_CACHE_SECONDS = 60

/** Beyond this the crawler has almost certainly given up; serve the generic card. */
const CMS_TIMEOUT_MS = 8000

/**
 * Fetch the public viewer payload over the service binding.
 *
 * Returns null on any failure that is NOT an answer — timeout, 5xx, malformed JSON,
 * missing binding. The caller then returns the asset response untouched, so a CMS outage
 * degrades a link preview to the generic one and NEVER to a broken page. That is the
 * whole error strategy and it is deliberately blunt: this feature is cosmetic, and
 * nothing about it is worth failing a page load over.
 *
 * Returns `MISSING` for the one failure that IS an answer: the CMS said 404, there is no
 * such garment (2026-09-30; `isMissingGarment` has the reasoning). A cache hit is always a
 * real payload, because only a success is ever stored.
 */
async function loadPayload(
  env: Env,
  route: { productSlug: string; colourSlug: string | null },
  origin: string,
  ctx: ExecutionContext,
): Promise<ViewerApiSuccess | typeof MISSING | null> {
  // The colour segment is dropped rather than sent empty — `/n001/` and
  // `/n001/null` are both read by the API as a mangled colour and 404. The shared
  // `viewerApiPath` carries that rule for the app, this and the preload alike.
  const path = viewerApiPath(route.productSlug, route.colourSlug)

  // Keyed on the viewer's OWN origin so the entry is unambiguously in this zone.
  // It cannot leak: every request to this host reaches the Worker before the
  // cache is consulted, and a visitor asking for this path gets three path
  // segments, which parseViewerPath rejects. The body is the public API's
  // response in any case.
  const cacheKey = `${origin}/__og${path}`
  const cache = caches.default

  try {
    const hit = await cache.match(cacheKey)
    if (hit) return (await hit.json()) as ViewerApiSuccess
  } catch {
    // Cache unavailable (it is a no-op in some local runtimes) — just fetch.
  }

  try {
    const res = await env.CMS.fetch(`${CMS_API_ORIGIN}${path}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(CMS_TIMEOUT_MS),
    })
    // ⚠️ EVERY ONE OF THESE RETURNED null SILENTLY UNTIL 2026-08-30. The caller
    // then serves the generic card, which is the correct DEGRADATION — but it is
    // indistinguishable from "this crawler was never matched", so link previews
    // could stop working for every garment and nothing anywhere would say so.
    // One line each, naming the path and the reason: enough to tell a CMS outage
    // from a renamed slug from a malformed payload, without logging the payload.
    if (!res.ok) {
      console.warn('og-payload-failed', { path, reason: 'cms-status', status: res.status })
      // The one failure that is an ANSWER: the CMS says there is no such garment.
      return isMissingGarment(res.status) ? MISSING : null
    }
    const body = await res.text()
    const payload = JSON.parse(body) as ViewerApiSuccess | { error: string }
    if ('error' in payload) {
      console.warn('og-payload-failed', { path, reason: 'cms-error' })
      return null
    }
    if (!payload.product?.slug || !payload.selectedColourway?.slug) {
      console.warn('og-payload-failed', { path, reason: 'incomplete-payload' })
      return null
    }

    ctx.waitUntil(
      cache
        .put(
          cacheKey,
          new Response(body, {
            headers: {
              'content-type': 'application/json',
              'cache-control': `public, max-age=${PREVIEW_CACHE_SECONDS}`,
            },
          }),
        )
        // Deliberately silent: a failed cache WRITE costs one extra CMS fetch on
        // the next crawler and nothing else. It is not a fault worth a log line,
        // and this runs in waitUntil where nobody reads the outcome anyway.
        .catch(() => {}),
    )
    return payload
  } catch (error) {
    // A timeout (CMS_TIMEOUT_MS) or a JSON parse failure. Named separately from the
    // branches above because the remedy differs: this one usually means the CMS is
    // slow or down, not that the garment is wrong.
    console.warn('og-payload-failed', {
      path,
      reason: 'fetch-threw',
      message: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/** `loadPayload`'s word for "the CMS answered, and the garment does not exist". */
const MISSING = 'missing' as const

/** Escape a value for interpolation into an attribute in appended markup. */
function attr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Overwrite the head with this garment's own preview.
 *
 * og:url and <link rel="canonical"> are APPENDED rather than overwritten because
 * index.html deliberately carries neither — a static value for either would tell
 * crawlers that /n001/wine is the homepage and invite them to collapse every
 * colourway into one page. Per-request is the only form in which they are
 * correct, and this is the first time there has been a per-request anything.
 * scripts/og.test.ts asserts they stay absent from the static file.
 */
function applyPreview(response: Response, preview: Preview, payloadScript: string): Response {
  const rewriter = new HTMLRewriter()
    .on('title', {
      element(el) {
        el.setInnerContent(preview.pageTitle)
      },
    })
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute('content', preview.description)
      },
    })
    .on('meta[property="og:title"], meta[name="twitter:title"]', {
      element(el) {
        el.setAttribute('content', preview.title)
      },
    })
    .on('meta[property="og:description"], meta[name="twitter:description"]', {
      element(el) {
        el.setAttribute('content', preview.description)
      },
    })
    // The garment's own words, for a robot that runs no JavaScript (preview.ts →
    // buildCrawlerBody). Inside #root, so the app replaces it when it starts.
    .on('div#root', {
      element(el) {
        el.append(preview.bodyHtml, { html: true })
      },
    })
    // The page's language (pageLanguage.ts): a Russian copy says so to every robot.
    .on('html', {
      element(el) {
        el.setAttribute('lang', preview.lang)
      },
    })
    .on('meta[property="og:locale"]', {
      element(el) {
        el.setAttribute('content', OG_LOCALE[preview.lang])
      },
    })
    .on('head', {
      element(el) {
        el.append(
          `<meta property="og:url" content="${attr(preview.url)}" />` +
            `<link rel="canonical" href="${attr(preview.canonicalUrl)}" />` +
            // Default colourway only: the same garment in the other language, both ways,
            // English the default, as every English/Russian pair on the website declares itself
            // (2026-11-16). Non-default colourways omit hreflang so no non-canonical URL enters
            // the hreflang graph.
            (preview.alternates
              ? `<meta property="og:locale:alternate" content="${preview.lang === 'ru' ? OG_LOCALE.en : OG_LOCALE.ru}" />` +
                `<link rel="alternate" hreflang="en" href="${attr(preview.alternates.en)}" />` +
                `<link rel="alternate" hreflang="ru" href="${attr(preview.alternates.ru)}" />` +
                `<link rel="alternate" hreflang="x-default" href="${attr(preview.alternates.en)}" />`
              : '') +
            // No schema.org Product block since D38 (2026-10-11): without a price it could earn
            // no rich result and drew Search Console errors on every garment (preview.ts says
            // more). Home › Products › category › garment, on the website only (preview.ts).
            // APPENDED, never overwriting a tag in index.html: there is no ld+json block there to
            // match, and an HTMLRewriter selector that matches nothing is a silent no-op.
            (preview.breadcrumbJsonLd
              ? `<script type="application/ld+json">${preview.breadcrumbJsonLd}</script>`
              : '') +
            (preview.webPageJsonLd
              ? `<script type="application/ld+json">${preview.webPageJsonLd}</script>`
              : '') +
            // The payload itself, so Google's renderer draws the garment without a second
            // request that its fetcher sometimes drops (embeddedPayload.ts, 2026-10-21).
            payloadScript +
            (preview.lang === 'ru' ? russianAssetPreloads() : ''),
          { html: true },
        )
      },
    })

  if (preview.lang === 'ru') {
    applyRussianShellBody(rewriter)
  }

  const image = preview.image
  if (image) {
    rewriter
      .on('meta[property="og:image"], meta[name="twitter:image"]', {
        element(el) {
          el.setAttribute('content', image.url)
        },
      })
      .on('meta[property="og:image:type"]', {
        element(el) {
          el.setAttribute('content', image.type)
        },
      })
      .on('meta[property="og:image:alt"]', {
        element(el) {
          el.setAttribute('content', image.alt)
        },
      })
      .on('meta[property="og:image:width"]', {
        element(el) {
          if (image.width) el.setAttribute('content', String(image.width))
          else el.remove()
        },
      })
      .on('meta[property="og:image:height"]', {
        element(el) {
          if (image.height) el.setAttribute('content', String(image.height))
          else el.remove()
        },
      })
  } else {
    // No card and no poster. Removing the tags leaves a card with no picture;
    // LEAVING them would show N001 in wine for whatever garment this is. A
    // missing image is a worse-looking link. The wrong garment is a false one,
    // and this feature exists to put links in front of leads.
    rewriter.on('meta[property^="og:image"], meta[name="twitter:image"]', {
      element(el) {
        el.remove()
      },
    })
  }

  return rewriter.transform(response)
}

/**
 * A person's page with its data and the poster's preload in the head (`personHeadMarkup`), and
 * no validator (`personPageHeaders`). No API preload: the app reads the data from the page, and a
 * preload it never uses would be a second download.
 *
 * Runs the Russian shell rewrite, Russian asset preloads, and `personHeadMarkup` in ONE
 * `HTMLRewriter` pass (`applyPageLanguage`) rather than chaining two streaming rewriters, and
 * draws the garment's first screen in place of the opening screen (`firstScreen.ts`).
 */
function withPersonPayload(
  asset: Response,
  payload: ViewerApiSuccess,
  route: { productSlug: string; colourSlug: string | null },
  lang: Locale,
): Response {
  const rewriter = applyPageLanguage(new HTMLRewriter(), lang, personHeadMarkup(payload, route))
  // The garment's name, picture and buttons in place of the opening screen (firstScreen.ts).
  const firstScreen = firstScreenMarkup(payload, lang)
  if (firstScreen) {
    rewriter.on('div#root', {
      element(el) {
        el.setInnerContent(firstScreen, { html: true })
      },
    })
  } else {
    // Garments without a 3D model or poster keep the opening screen, so emit a single visually
    // hidden <h1> inside #root (replaced when React mounts) to preserve one-H1 document semantics.
    const productName = payload.product.productName.trim()
    if (productName) {
      rewriter.on('div#root', {
        element(el) {
          el.append(`<h1 class="visually-hidden" translate="no">${attr(productName)}</h1>`, {
            html: true,
          })
        },
      })
    }
  }
  const transformed = rewriter.transform(asset)
  return new Response(transformed.body, {
    status: transformed.status,
    statusText: transformed.statusText,
    headers: personPageHeaders(new Headers(transformed.headers)),
  })
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)

    // The deploy's proof of which version answered (workerVersion.ts, 2026-11-07).
    const version = workerVersionResponse(url.pathname, env.CF_VERSION_METADATA)
    if (version) return version

    // RFC 9116's fixed address (2026-09-18). First, because `/.well-known/security.txt` has
    // two segments and would otherwise be read as a product/colour pair below.
    const securityTxt = securityTxtResponse(request)
    if (securityTxt) return securityTxt

    // The old viewer host forwards everything to wear-run.com/products/… (domain move,
    // 2026-09-28). After security.txt, so that host still answers its own RFC 9116 file.
    const moved = oldViewerHostRedirect(request)
    if (moved) return moved

    // `/.well-known/` (RFC 8615) is reserved for site metadata and can never be a
    // product page — but `normalizeSlug` strips the dot out of `.well-known` and
    // whatever follows it, so the shared parser reads it as an ordinary two-segment
    // route (measured 2026-09-24, see `isWellKnownPath`). Forcing `route` to null
    // here, rather than only in `shouldReturnNotFound`, matters for a crawler UA
    // too: a truthy `route` sends a matched crawler down the preview branch below,
    // which never calls that guard and would answer 200 with the SPA shell.
    const route = isWellKnownPath(url.pathname) ? null : parseViewerPath(url.pathname)

    /**
     * A MISSING PREVIEW IMAGE MUST BE A 404, NOT A PAGE.
     *
     * `not_found_handling: single-page-application` is what makes every garment deep
     * link work, and it is right for HTML routes. For `/og/*` it is actively wrong:
     * measured 2026-08-31, `GET /og/zzz-nope/zzz-nope.jpg` returned **200 with
     * `content-type: text/html`** and 8,017 bytes of SPA shell, byte-identical to a
     * bogus page URL. A social platform asked for an image and was handed a document
     * with a success code, so it has nothing to fall back to and no reason to retry.
     *
     * The check is on the RESPONSE rather than a list of known files: Static Assets
     * answers a real card with `image/jpeg`, and the SPA fallback with `text/html`.
     * Anything under `/og/` that comes back as HTML did not exist. That keeps this
     * correct as garments are added, which a hardcoded list would not.
     *
     * Deliberately BEFORE the crawler branch below, because a crawler is exactly who
     * asks for these. Audit 2026-08-30 PM, finding L5-05.
     */
    if (url.pathname.startsWith('/og/')) {
      const asset = await env.ASSETS.fetch(request)
      if ((asset.headers.get('content-type') ?? '').includes('text/html')) {
        // ⚠️ `workerResponseHeaders()`, NOT a hand-written content-type. `dist/_headers`
        // is applied by Cloudflare's STATIC ASSET handler: a response from
        // `env.ASSETS.fetch()` carries it, and a `new Response(...)` never enters that
        // path and carries NOTHING. Measured on the live edge 2026-08-12 — the old
        // `/render` refusal shipped with all five security headers ABSENT while the
        // 200 beside it had them all. This is the first Worker-built response since
        // that route was removed, which is exactly what securityHeaders.ts was kept
        // for; the file's own header says so.
        return new Response('Not found', { status: 404, headers: workerResponseHeaders() })
      }
      return asset
    }

    // Canonicalize trailing-slash and mixed-case garment URLs on GET/HEAD while preserving
    // colourless QR tag routes (`/products/<slug>`, `/ru/products/<slug>`) and letting missing
    // dot-files (`/manifest.webmanifest`, `/products/favicon.ico`) reach `shouldReturnNotFound`.
    if (
      route &&
      (request.method === 'GET' || request.method === 'HEAD') &&
      !isMissingFileSegment(url.pathname)
    ) {
      const canonicalPath = canonicalViewerPath(url.pathname)
      if (canonicalPath && url.pathname !== canonicalPath) {
        return new Response(null, {
          status: 308,
          headers: {
            ...workerResponseHeaders(),
            Location: `${url.origin}${canonicalPath}${url.search}`,
            'Cache-Control': 'public, max-age=86400',
          },
        })
      }
    }

    // Not a garment link, not a GET/HEAD, or not a crawler → what this project served before the
    // Worker existed, plus, on a person's garment page, its data when the edge has it in time.
    if (
      !route ||
      (request.method !== 'GET' && request.method !== 'HEAD') ||
      !CRAWLER.test(request.headers.get('user-agent') ?? '')
    ) {
      // A person's garment page: its data from the edge, if it comes within the budget, starting
      // with the page itself (personPayload.ts has the measurements, owner 2026-11-15). The fetch
      // runs on past the budget so its answer is kept for the next visitor. Kept GET-only so
      // browser HEAD requests never trigger CMS fetches.
      const person = route && request.method === 'GET' ? route : null
      const pending = person ? loadPayload(env, person, url.origin, ctx) : null
      if (pending) ctx.waitUntil(pending.catch(() => null))
      const lang = pageLanguage(url.pathname)
      const [shell, payload] = await Promise.all([
        env.ASSETS.fetch(person ? withoutValidators(request) : request),
        pending ? withinBudget(pending, PERSON_PAYLOAD_BUDGET_MS) : Promise.resolve(null),
      ])

      /**
       * A path that cannot be a product page answers 404 — with the SAME body.
       *
       * See `shouldReturnNotFound` for the full reasoning. The short version: every
       * unknown URL here answered "200 OK" until 2026-09-04, which is a soft 404 to
       * a crawler, and the body must stay the branded page so a human who scanned a
       * worn tag still gets Email and WhatsApp rather than a browser error.
       *
       * ⚠️ THE HEADERS ARE COPIED EXPLICITLY, and that is not incidental. `_headers`
       * is applied by Cloudflare's STATIC ASSET handler: a response FROM
       * `env.ASSETS.fetch()` carries CSP, HSTS, permissions-policy, referrer-policy
       * and nosniff, and a `new Response(...)` carries NONE of them — measured on
       * the live edge 2026-08-12, all five present on the 200 and all five absent on
       * a Worker-built 400. Passing `asset.headers` through is what keeps this a
       * status change rather than a silent security-header regression.
       */
      if (
        shouldReturnNotFound({
          pathname: url.pathname,
          method: request.method,
          routeParsed: route !== null,
          contentType: shell.headers.get('content-type'),
        })
      ) {
        const asset = request.method === 'HEAD' ? shell : withPageLanguage(shell, lang)
        return withCompression(
          request,
          withDocumentIsolation(
            withNoTransform(
              new Response(request.method === 'HEAD' ? null : asset.body, {
                status: 404,
                statusText: 'Not Found',
                headers: asset.headers,
              }),
            ),
          ),
        )
      }

      if (
        person &&
        payload &&
        payload !== MISSING &&
        shell.status === 200 &&
        (shell.headers.get('content-type') ?? '').includes('text/html')
      ) {
        return withCompression(
          request,
          withDocumentIsolation(withPersonPayload(shell, payload, person, lang)),
        )
      }
      // Too late, or no data: rewrite a Russian shell (and its preloads) in one pass and tell the
      // browser to start the API request now (`apiPreload.ts`), exactly as before 2026-11-15.
      const asset = request.method === 'HEAD' ? shell : withPageLanguage(shell, lang)
      const page = person ? withApiPreload(asset, person) : asset
      return withCompression(request, withDocumentIsolation(withNoTransform(page)))
    }

    const [response, payload] = await Promise.all([
      env.ASSETS.fetch(withoutValidators(request)),
      loadPayload(env, route, url.origin, ctx),
    ])

    /*
     * No such garment, said the CMS, to a search robot: answer 404 with the SAME branded
     * page, exactly as the unparseable-path branch above does and for the same reasons
     * (the headers ride along on `response.headers`; a person never reaches this line).
     *
     * ⚠️ `Vary: User-Agent`, as on the rewritten copy below. The STATUS of this address now
     * depends on who asks (404 to a robot, 200 to a person), so any cache in front must
     * keep the two apart, or a person could be handed a robot's "not found".
     */
    if (payload === MISSING) {
      if (
        response.status !== 200 ||
        !(response.headers.get('content-type') ?? '').includes('text/html')
      ) {
        return response
      }
      const shell =
        request.method === 'HEAD'
          ? response
          : withPageLanguage(response, pageLanguage(url.pathname))
      return withCompression(
        request,
        withDocumentIsolation(
          new Response(request.method === 'HEAD' ? null : shell.body, {
            status: 404,
            statusText: 'Not Found',
            headers: applyCrawlerCacheHeaders(new Headers(shell.headers)),
          }),
        ),
      )
    }
    if (!payload) {
      // No data in time: the shell still says which language it is in (pageLanguage.ts).
      const shell =
        request.method === 'HEAD'
          ? response
          : withPageLanguage(response, pageLanguage(url.pathname))
      return withCompression(request, withDocumentIsolation(withNoTransform(shell)))
    }
    if (
      response.status !== 200 ||
      !(response.headers.get('content-type') ?? '').includes('text/html')
    ) {
      return response
    }

    // HEAD carries no body, so skip HTMLRewriter while keeping crawler cache, isolation, and
    // compression headers consistent with GET (2026-12-12).
    if (request.method === 'HEAD') {
      const headers = applyCrawlerCacheHeaders(new Headers(response.headers))
      return withCompression(
        request,
        withDocumentIsolation(
          new Response(null, {
            status: response.status,
            statusText: response.statusText,
            headers,
          }),
        ),
      )
    }

    const transformed = applyPreview(
      response,
      buildPreview(payload, {
        origin: url.origin,
        cards: OG_CARDS,
        // The website hands its /products/<product>/<colour> pages to this Worker
        // unchanged (apps/cms/viewerForward.mjs), so the path says which shape loaded.
        // `/ru/products/…` since 2026-11-16: the Russian copy, its own words and its own language.
        prefix: garmentPathPrefix(url.pathname),
      }),
      embeddedPayloadScript(payload, viewerApiPath(route.productSlug, route.colourSlug)),
    )
    // The response body now depends on the User-Agent, and this copy must never be
    // injected into (a crawler executes no JavaScript, so Cloudflare's bootstrap is
    // pure weight here). See crawlerCacheHeaders.ts for both reasons in full.
    const headers = applyCrawlerCacheHeaders(new Headers(transformed.headers))
    return withCompression(
      request,
      withDocumentIsolation(
        new Response(transformed.body, {
          status: transformed.status,
          statusText: transformed.statusText,
          headers,
        }),
      ),
    )
  },
} satisfies ExportedHandler<Env>

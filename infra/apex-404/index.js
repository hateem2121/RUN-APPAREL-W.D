/**
 * Private document links: catalogue./profile.wear-run.com/<code> (on wear-run.com since
 * 2026-09-17; the first pair, catalogue./profile.wear-run.help, was retired 2026-12-01;
 * documents.js explains which hosts and why).
 *
 * WHAT THIS WORKER IS FOR (2026-09-11). It used to serve two PDFs at guessable apex
 * paths — `wear-run.help/catalogue` and `/profile` — which anyone could type. Each
 * document now has its own hostname and opens only with words the owner chose, held as a
 * Worker secret: a page of pictures with a Download PDF button. The apex paths answer 410.
 *
 * ⚠️ HISTORY THAT STILL APPLIES. This Worker was hand-edited in the Cloudflare dashboard
 * on 2026-08-28 and drifted from the repository for two days; CI deploys it now, FIRST
 * (ci.yml). It answered Range requests with its own 206 until 2026-08-30, which made
 * every response uncacheable, because Cloudflare does not store a 206 from a Worker. It
 * returns a whole 200 and Workers Caching slices ranges at the edge.
 *
 * ⚠️ A CACHE HIT NEVER RUNS THIS CODE. Workers Caching keys on the path and the Worker
 * version, NOT the host (developers.cloudflare.com/workers/cache/cache-keys/, 2026-07-06).
 * That is safe only because every cacheable response lives under `/<code>/…`. Every miss —
 * a wrong code, `/`, the retired paths — is `no-store`, so it is always answered here and
 * never shared between the two hostnames. The page, a reading marker and the download stop
 * are `no-store` too (owner decision D32, 2026-09-15), so every open, page read and press
 * of Download reaches this code and can be counted. A picture or the PDF served from the
 * cache never is.
 *
 * ⚠️ THE R2 KEYS ARE SPELLED EXACTLY AS THE OBJECTS ARE NAMED, TYPO INCLUDED
 * (documents.js).
 */

import { SECURITY_TXT } from '../../packages/shared/src/securityTxt.ts'
import { codesMatch, normaliseCode } from './codes.js'
import { createManifestLoader, wordRuleProblem } from './checks.js'
import { DOCUMENTS, RETIRED_HOSTS, RETIRED_PATH_NAMES, documentForHost } from './documents.js'
import { HEALTH_PATH, healthProblems } from './health.js'
import { pictureKey } from './manifest.js'
import { contentSecurityPolicy, renderDocumentPage, renderMessagePage } from './page.js'
import { createVisitRecorder } from './visits.js'
// The Durable Object class must be exported from the Worker's main module (wrangler.jsonc).
export { GuessCounter } from './guessCounter.js'
import { runScheduled } from './weekly.js'

/**
 * The two PDF objects and their download names.
 *
 * EXPORTED for `scripts/backup-r2.mjs`, which derives the keys it backs up from here
 * instead of keeping a second copy (L17-14, 2026-08-31). Only `.key` is read; the
 * path-shaped property names are that script's historical shape.
 */
export const FILES = {
  '/catalogue': { key: DOCUMENTS.catalogue.pdfKey, name: DOCUMENTS.catalogue.downloadName },
  '/profile': { key: DOCUMENTS.profile.pdfKey, name: DOCUMENTS.profile.downloadName },
}

/**
 * Asserted as whole strings in apps/cms/src/apexWorker.test.ts.
 *
 * ⚠️ THE PAGE IS `no-store` ON PURPOSE (owner decision D32, 2026-09-15). It was
 * `public, max-age=300`, and a cache HIT never runs this code, so an open served from that
 * copy could not be counted. The page is HTML built from the manifest on each request; the
 * pictures and the PDF, which are the weight, keep their long cache.
 */
export const CACHE_CONTROL = Object.freeze({
  page: 'no-store',
  picture: 'public, max-age=31536000, immutable',
  download: 'public, max-age=3600',
  none: 'no-store',
  securityTxt: 'public, max-age=3600',
  robotsTxt: 'public, max-age=3600',
})

/**
 * RFC 9116's fixed address. Answered on every document host (decided 2026-09-18, live from
 * the merge that deploys it) BEFORE the word check — a `.well-known` segment is never a code.
 *
 * ⚠️ CACHEABLE ON PURPOSE, although the file header says a host-agnostic path must be
 * `no-store`. That rule exists because Workers Caching keys on the path and NOT the host, so
 * a response that DIFFERS between the two documents' hosts could be handed to the wrong one.
 * This text is byte-identical on both document hosts (packages/shared/src/securityTxt.ts), so a
 * shared cache entry is exactly right.
 */
const SECURITY_TXT_PATH = '/.well-known/security.txt'

/**
 * robots.txt on both document hosts: it keeps Cloudflare's "Share site and page insights" away
 * from the link codes (10 Dec 2026, owner: sharing stays ON for wear-run.com so AI services find
 * the website, and the private links are shielded).
 *
 * WHY. The setting is one per domain and covers every hostname in it, these two included. From
 * 15 Jan 2027 Cloudflare passes page addresses it samples from real requests to search and AI
 * services, and here the address IS the key: `/<code>`. Cloudflare's page "Share site and page
 * insights" (its Agent Readiness documentation, read 9 Dec 2026): sharing "will exclude
 * sites or pages where the verifier is blocked by a WAF rule or robots.txt rules explicitly
 * targeting its user agent", and the verifier "will ignore wildcard disallows", so the group must
 * name `Cloudflare-Verifier` itself; `User-agent: *` alone would not count.
 *
 * Nothing else is disallowed: link previews of a shared document fetch the page, and the page's
 * own `noindex, nofollow` already keeps it out of search. `scripts/zone-settings-probe.mjs` reads
 * this file live every Monday and fails while wear-run.com shares without it (`verifierBlocked`).
 *
 * Answered like security.txt: before the word check (never a code), no R2 read, no visit, no log
 * line; byte-identical on both hosts, so cacheable despite Workers Caching keying on the path.
 */
const ROBOTS_TXT_PATH = '/robots.txt'
export const ROBOTS_TXT = 'User-agent: Cloudflare-Verifier\nDisallow: /\n'

/**
 * `VISITS` is optional on purpose. Without it nothing is recorded, and every response is
 * exactly what it was before visits: a test, a local run, or a rollback to a version with no
 * binding. The two email settings belong to the Monday summary email; a missing one never
 * stops a deploy.
 *
 * @typedef {{
 *   ASSETS: R2Bucket,
 *   CATALOGUE_CODE?: string,
 *   PROFILE_CODE?: string,
 *   VISITS?: D1Database,
 *   GUESS_LIMIT?: RateLimit,
 *   GUESS_COUNTER?: DurableObjectNamespace,
 *   RESEND_API_KEY?: string,
 *   VISITS_EMAIL_TO?: string,
 * }} ApexEnv
 */

/**
 * The site's Permissions-Policy, byte for byte (apps/cms/next.config.mjs). Added here
 * 2026-09-18 with X-Frame-Options: securityheaders.com graded these hosts A for lacking the
 * first, and internet.nl lists the second separately from CSP frame-ancestors.
 */
const PERMISSIONS_POLICY =
  'accelerometer=(), camera=(), geolocation=(), gyroscope=(), microphone=(), payment=(), usb=()'

/** @param {string} cacheControl */
function baseHeaders(cacheControl) {
  return new Headers({
    'cache-control': cacheControl,
    'x-robots-tag': 'noindex, nofollow',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'permissions-policy': PERMISSIONS_POLICY,
  })
}

/** @param {404 | 410 | 429} status */
async function messagePage(status) {
  const headers = baseHeaders(CACHE_CONTROL.none)
  if (status === 429) headers.set('retry-after', String(GUESS_WINDOW_SECONDS))
  headers.set('content-type', 'text/html; charset=utf-8')
  headers.set('content-security-policy', await contentSecurityPolicy())
  return new Response(renderMessagePage(), { status, headers })
}

/** A broken upload or a missing object: distinct from a refusal, and never cached. */
function unavailable() {
  const headers = baseHeaders(CACHE_CONTROL.none)
  headers.set('content-type', 'text/plain; charset=utf-8')
  return new Response('This document is temporarily unavailable.', { status: 503, headers })
}

/**
 * The answer to every reading marker (page.js): a 1×1 transparent GIF, 42 bytes. Decoded
 * once per isolate. The Fetch standard copies the bytes a Response is given, so this one
 * array serves every marker.
 */
const MARKER_GIF = Uint8Array.from(
  atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'),
  (character) => character.charCodeAt(0),
)

/**
 * This zone sends Speed Brain speculation rules. A speculative prefetch of the download
 * would pull 54 MB nobody asked for, so it is refused; the real click still works.
 *
 * @param {Request} request
 */
function isPrefetch(request) {
  const purpose = `${request.headers.get('sec-purpose') ?? ''} ${request.headers.get('purpose') ?? ''}`
  return /\bprefetch\b/i.test(purpose)
}

/**
 * HEAD gets the same status and headers with no body. Any opened body stream is
 * cancelled before being discarded so an isolate never holds an unconsumed R2 stream.
 *
 * @param {string} method
 * @param {Response} response
 */
export function finish(method, response) {
  if (method !== 'HEAD') return response
  response.body?.cancel()?.catch(() => {})
  return new Response(null, { status: response.status, headers: response.headers })
}

/**
 * THE GUESS LIMIT (audit INF-12, owner's choice 30 Nov 2026). Nothing limited how fast
 * someone could try codes: every wrong one cost a single constant-time comparison.
 *
 * WHY A WORKERS BINDING, NOT A ZONE RULE. Both zones are on the Free plan, which allows ONE
 * rate-limiting rule per zone, and each already uses it (contact/careers posts on wear-run.com,
 * admin logins on wear-run.help; read live 30 Nov 2026). A Free zone rule also counts every
 * request, cached pictures included, at a 10-second period — a buyer scrolling the catalogue
 * would be blocked. The binding is asked only here, with a weight
 * (developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/, read 30 Nov 2026).
 *
 * THE NUMBERS. GUESS_LIMIT in wrangler.jsonc allows 300 units per 60 s per visitor address.
 * A miss weighs 20, so about 15 wrong tries a minute; a match weighs 1 HERE, so a reader has room
 * for a page, every marker and every uncached picture. Counts are per Cloudflare location and
 * approximate (same page): a brake, not a wall. MEASURED live 30 Nov 2026: ~80 wrong codes got
 * through before it engaged, then about 1 in 3. So since that day the link paths ask a strict count
 * instead (guessCounter.js, the GUESS_COUNTER Durable Object), and a right code only LOOKS at it
 * (weight 0), so reading spends nothing. The binding stays as the fallback and the health limit.
 */
export const GUESS_WINDOW_SECONDS = 60
export const GUESS_MISS_WEIGHT = 20

/**
 * FAILS OPEN on purpose: with no binding (a test, a local run, a rollback) or a binding that
 * throws, nothing is limited and a buyer's link still opens. ci.yml deploys from
 * wrangler.jsonc, and apps/cms/src/workerConfigs.test.ts fails if the binding leaves it.
 * Never logs: this request's URL may hold a code (health.js).
 *
 * @param {ApexEnv} env
 * @param {Request} request
 * @param {number} weight
 */
async function overGuessLimit(env, request, weight, { strict = true } = {}) {
  const visitor = visitorKey(request.headers.get('cf-connecting-ip') ?? 'unknown')
  if (strict && env.GUESS_COUNTER) {
    // THE STRICT COUNT DECIDES ALONE (spec review, 30 Nov 2026). A miss is charged its weight; a
    // match only LOOKS (weight 0), so reading never spends the allowance: a 68-page catalogue
    // with cold pictures is ~206 requests per scroll, and two readers on one office address
    // would otherwise be refused. The binding is not asked here: its uneven refusals would let a
    // refused wrong code read differently from an allowed right one, which is a clue.
    try {
      const counter = env.GUESS_COUNTER.getByName(await visitorName(env, visitor))
      const charge = weight === 1 ? 0 : weight
      const answer = await counter.fetch(`https://guess-counter/charge?w=${charge}`, {
        method: 'POST',
      })
      return answer.status === 429
    } catch {
      return false
    }
  }
  // The fallback without a counter (a rollback, a local run), and the health address.
  if (!env.GUESS_LIMIT) return false
  try {
    const { success } = await env.GUESS_LIMIT.limit({ key: `visitor:${visitor}`, delta: weight })
    return !success
  } catch {
    return false
  }
}

/**
 * The address the guess limit counts by. IPv4 as it is; IPv6 by its /64 network, because one home
 * or phone line is usually handed a whole /64, so counting each IPv6 address apart would let a
 * guesser rotate through millions of them for a fresh allowance each time (commit security review,
 * 30 Nov 2026). Anything unparseable is counted as itself.
 *
 * @param {string} address the `cf-connecting-ip` header
 * @returns {string}
 */
export function visitorKey(address) {
  if (!address.includes(':')) return address
  const [head = '', tail] = address.toLowerCase().split('::')
  const left = head === '' ? [] : head.split(':')
  const right = tail === undefined || tail === '' ? [] : tail.split(':')
  if (right.some((part) => part.includes('.')) || left.some((part) => part.includes('.'))) {
    return address // an IPv4-mapped form: rare enough to count as itself
  }
  const missing = 8 - left.length - right.length
  if (tail === undefined ? left.length !== 8 : missing < 1) return address
  const groups = [...left, ...Array(missing).fill('0'), ...right]
  if (!groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return address
  return `${groups
    .slice(0, 4)
    .map((g) => g.padStart(4, '0'))
    .join(':')}::/64`
}

/**
 * The strict counter's name for a visitor: an HMAC-SHA-256 of the visitor key, keyed with the two
 * link secrets and today's UTC date. A plain hash of an IPv4 address can be reversed in minutes by
 * hashing them all (spec review, 30 Nov 2026), so the key holds what no outsider has, and the name
 * changes every day, like the visit records' daily salt (visits.js). At midnight UTC a visitor's
 * count starts again, which costs at most one extra minute's allowance.
 *
 * @param {ApexEnv} env
 * @param {string} visitor output of visitorKey
 * @param {Date} [now]
 */
export async function visitorName(env, visitor, now = new Date()) {
  const day = now.toISOString().slice(0, 10)
  const material = `apex-guess|${env.CATALOGUE_CODE ?? ''}|${env.PROFILE_CODE ?? ''}|${day}`
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(material),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(visitor))
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * `recordVisit` and `loadManifest` can be replaced, so a test can fix the clock, salt or cache.
 *
 * A visit is offered to it only for a GET, and only once the response is built. The
 * recorder hands its write to `ctx.waitUntil`, and does nothing at all without both
 * `env.VISITS` and `ctx` (visits.js). So a visitor never waits for the database, and a
 * failed write cannot change a response.
 *
 * @param {{
 *   timingSafeEqual?: import('./codes.js').TimingSafeEqual,
 *   recordVisit?: (
 *     env: ApexEnv,
 *     ctx: import('./visits.js').WaitUntil | undefined,
 *     visit: import('./visits.js').Visit,
 *   ) => void,
 *   loadManifest?: typeof import('./checks.js').loadManifest,
 * }} [options]
 * @returns {(
 *   request: Request,
 *   env: ApexEnv,
 *   ctx?: import('./visits.js').WaitUntil,
 * ) => Promise<Response>}
 */
export function createHandler({
  timingSafeEqual,
  recordVisit = createVisitRecorder(),
  loadManifest = createManifestLoader(),
} = {}) {
  return async function handle(request, env, ctx) {
    const url = new URL(request.url)
    const method = request.method
    const host = url.hostname.toLowerCase()

    // The retired addresses reach this Worker only through their /catalogue* and
    // /profile* routes (wrangler.jsonc), and all of it is gone: no R2 read, any path.
    // Someone still following an old link is worth knowing about, so a GET is offered to
    // the recorder as that document's old-link try; visits.js keeps it only for a person.
    if (RETIRED_HOSTS.includes(host)) {
      const response = finish(method, await messagePage(410))
      const path = url.pathname.toLowerCase()
      const retired = RETIRED_PATH_NAMES.find((name) => path.startsWith(`/${name}`))
      if (method === 'GET' && retired) {
        recordVisit(env, ctx, { event: 'old-link', document: retired, request })
      }
      return response
    }

    const doc = documentForHost(host)
    if (!doc) {
      const headers = baseHeaders(CACHE_CONTROL.none)
      headers.set('content-type', 'text/plain; charset=utf-8')
      return finish(method, new Response('Not found.', { status: 404, headers }))
    }

    // security.txt, before the word rule and the word check: it has nothing to do with
    // either document, so a misconfigured secret must not take it down. No R2, no visit.
    if (url.pathname === SECURITY_TXT_PATH) {
      if (method !== 'GET' && method !== 'HEAD') {
        const headers = baseHeaders(CACHE_CONTROL.none)
        headers.set('allow', 'GET, HEAD')
        return new Response(null, { status: 405, headers })
      }
      const headers = baseHeaders(CACHE_CONTROL.securityTxt)
      headers.set('content-type', 'text/plain; charset=utf-8')
      return finish(method, new Response(SECURITY_TXT, { status: 200, headers }))
    }

    // robots.txt, for the same reasons and in the same way (ROBOTS_TXT above says why it exists).
    if (url.pathname === ROBOTS_TXT_PATH) {
      if (method !== 'GET' && method !== 'HEAD') {
        const headers = baseHeaders(CACHE_CONTROL.none)
        headers.set('allow', 'GET, HEAD')
        return new Response(null, { status: 405, headers })
      }
      const headers = baseHeaders(CACHE_CONTROL.robotsTxt)
      headers.set('content-type', 'text/plain; charset=utf-8')
      return finish(method, new Response(ROBOTS_TXT, { status: 200, headers }))
    }

    // THE HEALTH ADDRESS (health.js): no code, so an outside monitor can watch it and its
    // log lines hold no code. It names every problem in the log, here and only here.
    // EXACTLY `/_health`, no query: this is the one path that logs, and Workers Logs keeps the
    // whole URL, so `/_health?<anything>` falls through to a silent 404 (spec review, 30 Nov).
    if (url.pathname === HEALTH_PATH && url.search === '') {
      if (method !== 'GET' && method !== 'HEAD') {
        const headers = baseHeaders(CACHE_CONTROL.none)
        headers.set('allow', 'GET, HEAD')
        return new Response(null, { status: 405, headers })
      }
      // The binding only: a monitor every five minutes never needs the strict count.
      if (await overGuessLimit(env, request, 1, { strict: false })) {
        return finish(method, await messagePage(429))
      }
      const problems = await healthProblems(env, doc)
      for (const problem of problems) console.error(`[apex] ${doc.id} health: ${problem}`)
      const headers = baseHeaders(CACHE_CONTROL.none)
      headers.set('content-type', 'text/plain; charset=utf-8')
      const healthy = problems.length === 0
      return finish(
        method,
        new Response(healthy ? 'ok\n' : 'not ok\n', { status: healthy ? 200 : 503, headers }),
      )
    }

    // ⚠️ THE WORD RULE (checks.js explains it). A misconfigured SECRET refuses even a
    // correctly-typed code, at no R2 read. ⚠️ SILENT ON PURPOSE since 30 Nov 2026: this
    // request's URL may hold a code, and Workers Logs attaches the URL to every line logged
    // (health.js). The health address reports the same reason instead.
    if (wordRuleProblem(env, doc) !== null) return finish(method, await messagePage(404))

    // Decided before anything touches R2. A wrong, missing or malformed code — or the
    // other document's — costs one constant-time comparison and nothing else.
    const [first = '', ...rest] = url.pathname.slice(1).split('/')
    const code = normaliseCode(first)
    // NOT CODE-SHAPED: never a guess, so never charged. A browser asks for `/favicon.ico` and
    // Safari for `/apple-touch-icon*.png` on its own; charging those as wrong guesses would
    // spend a reader's allowance (spec review, 30 Nov 2026). Answered before the limit.
    if (code === null) return finish(method, await messagePage(404))
    const matched = codesMatch(code, env[doc.secret], timingSafeEqual)

    // THE GUESS LIMIT (audit INF-12, owner's choice 30 Nov 2026). Asked for a match AND a
    // miss, so an address over the limit learns nothing from a right guess either. A miss is
    // charged GUESS_MISS_WEIGHT; a match only looks (the strict count, guessCounter.js), so a
    // reader's pictures and page markers spend nothing.
    if (await overGuessLimit(env, request, matched ? 1 : GUESS_MISS_WEIGHT)) {
      return finish(method, await messagePage(429))
    }
    if (!matched) return finish(method, await messagePage(404))

    const isPage = rest.length === 0 || (rest.length === 1 && rest[0] === '')
    const isDownload = rest.length === 1 && rest[0] === 'download'
    const isPicture = rest.length === 3 && rest[0] === 'p'
    // Page numbers 1 to 999, the manifest's own limit (manifest.js, MAX_PAGES). Any other
    // `seen/…` shape is the not-active page, like every unknown path.
    const isMarker = rest.length === 2 && rest[0] === 'seen' && /^[1-9][0-9]{0,2}$/.test(rest[1])
    const isStop = rest.length === 1 && rest[0] === 'get'
    if (!isPage && !isDownload && !isPicture && !isMarker && !isStop) {
      return finish(method, await messagePage(404))
    }

    if (method !== 'GET' && method !== 'HEAD') {
      const headers = baseHeaders(CACHE_CONTROL.none)
      headers.set('allow', 'GET, HEAD')
      return new Response(null, { status: 405, headers })
    }

    // A READING MARKER (page.js). Answered without reading R2, and never cached, so every
    // reader's lazy load reaches this code. `same-origin`, like the pictures.
    if (isMarker) {
      const headers = baseHeaders(CACHE_CONTROL.none)
      headers.set('content-type', 'image/gif')
      headers.set('cross-origin-resource-policy', 'same-origin')
      const response = finish(method, new Response(MARKER_GIF, { status: 200, headers }))
      if (method === 'GET') {
        const page = Number(rest[1])
        recordVisit(env, ctx, { event: 'marker', document: doc.id, request, page })
      }
      return response
    }

    // THE DOWNLOAD STOP. The Download button points here, not at /download: the PDF is cached
    // for an hour, and a HIT never runs this code, so the press is counted here and the
    // browser is sent on. The location is RELATIVE (a browser resolves `download` against
    // /<code>/get), so no response header ever carries the code. A prefetch is refused
    // exactly as the download refuses one, and is not a press.
    if (isStop) {
      if (isPrefetch(request)) {
        return new Response(null, { status: 503, headers: baseHeaders(CACHE_CONTROL.none) })
      }
      const headers = baseHeaders(CACHE_CONTROL.none)
      headers.set('location', 'download')
      const response = finish(method, new Response(null, { status: 302, headers }))
      if (method === 'GET') {
        recordVisit(env, ctx, { event: 'download', document: doc.id, request })
      }
      return response
    }

    if (isDownload) {
      if (isPrefetch(request)) {
        return new Response(null, { status: 503, headers: baseHeaders(CACHE_CONTROL.none) })
      }
      // A whole 200, never this Worker's own partial response, and never the request's
      // Range passed to R2: Workers Caching stores the whole body and slices at the edge.
      // HEAD only needs object.httpEtag, so use a metadata-only head() read instead of
      // opening the 54 MB PDF body stream.
      const object =
        method === 'HEAD' ? await env.ASSETS.head(doc.pdfKey) : await env.ASSETS.get(doc.pdfKey)
      if (!object) return finish(method, unavailable())
      const headers = baseHeaders(CACHE_CONTROL.download)
      headers.set('content-type', 'application/pdf')
      headers.set('content-disposition', `attachment; filename="${doc.downloadName}"`)
      headers.set('etag', object.httpEtag)
      headers.set('accept-ranges', 'bytes')
      const body = method === 'HEAD' || !('body' in object) ? null : object.body
      return finish(method, new Response(body, { status: 200, headers }))
    }

    // No log line here: the health address says why (health.js).
    const { manifest } = await loadManifest(env, doc)
    if (!manifest) return finish(method, unavailable())

    if (isPage) {
      const headers = baseHeaders(CACHE_CONTROL.page)
      headers.set('content-type', 'text/html; charset=utf-8')
      headers.set('content-security-policy', await contentSecurityPolicy())
      const html = renderDocumentPage({ doc, manifest, code })
      const response = finish(method, new Response(html, { status: 200, headers }))
      if (method === 'GET') {
        const pagesTotal = manifest.pages.length
        recordVisit(env, ctx, { event: 'open', document: doc.id, request, pagesTotal })
      }
      return response
    }

    const key = pictureKey(manifest, rest[1], rest[2])
    if (key === null) return finish(method, await messagePage(404))
    const object = method === 'HEAD' ? await env.ASSETS.head(key) : await env.ASSETS.get(key)
    if (!object) return finish(method, unavailable())
    const headers = baseHeaders(CACHE_CONTROL.picture)
    headers.set('content-type', 'image/webp')
    headers.set('etag', object.httpEtag)
    headers.set('cross-origin-resource-policy', 'same-origin')
    const body = method === 'HEAD' || !('body' in object) ? null : object.body
    return finish(method, new Response(body, { status: 200, headers }))
  }
}

const handle = createHandler()

export default {
  /**
   * @param {Request} request
   * @param {ApexEnv} env
   * @param {ExecutionContext} ctx
   */
  fetch: async (request, env, ctx) => {
    // ⚠️ AN UNCAUGHT ERROR IS ANSWERED, NOT THROWN (30 Nov 2026). A thrown error is logged
    // with this request's URL, which may hold a code (health.js). A failure a buyer can hit
    // here — R2 or the database unreachable — is one the health address reports.
    try {
      return await handle(request, env, ctx)
    } catch {
      return unavailable()
    }
  },
  /**
   * The two cron triggers in wrangler.jsonc. runScheduled never throws, so a failed job is a
   * `failed` week in the database or one log line naming the error, never an exception.
   *
   * @param {ScheduledController} controller
   * @param {ApexEnv} env
   * @param {ExecutionContext} ctx
   */
  scheduled: (controller, env, ctx) => ctx.waitUntil(runScheduled(controller.cron, env)),
}

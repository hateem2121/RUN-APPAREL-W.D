/**
 * A short in-process cache for the public viewer payload — the hottest endpoint in the
 * product, and by a long way the slowest thing on a QR scan.
 *
 * MEASURED 2026-09-06, five consecutive samples per URL with `curl -w` so connection setup
 * is separated from server time:
 *
 *   viewer HTML     viewer.wear-run.help    41–49 ms      cf-cache-status HIT
 *   model (1 KB)    media.wear-run.help     37–42 ms      HIT, age 209,704 s
 *   THIS ENDPOINT   cms.wear-run.help    1,178–1,291 ms   no cf-cache-status at all
 *
 * The API is 25× slower than everything else on the page, and it is not a cold start —
 * five samples land inside a 113 ms band. Isolated against `/api/health` on the same host
 * (265–338 ms), **~900 ms of it is the database read and the projection**, and it is the
 * same for two unrelated products, so it is per-request work rather than one slow row.
 *
 * What a visitor experiences: the page HTML arrives in 45 ms, and then nothing happens for
 * 1.2 s while the page asks which model to load. The poster's address only arrives in this
 * answer, so nothing can paint before it.
 *
 * ⚠️ THE `Cache-Control` ON THAT RESPONSE DOES NOTHING, AND THIS IS NOT A SECOND ATTEMPT AT
 * IT. `public, s-maxage=60` is correct for the day a shared cache sits in front of this,
 * and there is no such cache: a Worker's own response does not pass through Cloudflare's
 * edge, which is why the live headers carry no `cf-cache-status` of any kind. The fix has
 * to be inside the Worker.
 *
 * ⚠️ THIS CACHES THE PROJECTED BODY, NOT THE `Response`, AND THAT CHOICE IS THE WHOLE
 * SAFETY ARGUMENT. This response's `Access-Control-Allow-Origin` VARIES by request Origin
 * — an allowlist (`withPublicCors` in `publicViewer.ts` since CMS-02), verified live. `publicViewer.ts`
 * states the consequence in advance: a cache keyed without Origin can store the no-ACAO
 * variant and serve it to the viewer's cross-origin fetch, which the browser blocks, and
 * the page renders "REFERENCE UNAVAILABLE" intermittently. Cloudflare's Cache API IGNORES
 * `Vary`, so the existing `Vary: Origin` would not have saved a `caches.default`
 * implementation.
 *
 * The body contains no ACAO and no per-visitor anything — it is the same published,
 * whitelisted projection for everyone. The headers are rebuilt per request by the handler
 * and CORS is applied per request by Payload, so the varying part never enters the cache.
 * That removes the hazard rather than managing it.
 *
 * ⚠️ WHAT THIS IS NOT. Not shared between Workers isolates, and not cleared when the CMS is
 * saved — so an edit can take up to TTL_MS to reach the viewer. That is the same trade the
 * owner accepted on 2026-09-05 for the public pages (`src/lib/content.ts`), for the same
 * reason: the alternative needs a new R2 bucket for Next's incremental cache plus a tag
 * table in the production database. Nothing here blocks that upgrade.
 *
 * ⚠️ AND IT DOES NOT HELP THE FIRST SCAN OF A COLD ISOLATE, which is worth saying plainly
 * rather than letting a benchmark imply otherwise. A QR tag is by definition a first visit
 * to one of ~335 product/colour URLs. What it does fix is every request after that one in
 * the same isolate: a colourway switch, a second person at the same table, a buyer coming
 * back, a crawler walking the catalogue.
 *
 * ⚠️ FAILURES ARE NEVER CACHED. A 404 or a D1 wobble stays a bad request rather than
 * becoming a bad minute. Only a successful projection is stored — same rule as content.ts.
 */

const TTL_MS = 60_000
const NOT_FOUND_TTL_MS = 30_000

/**
 * 67 products x 5 colourways is 335 real keys, so this ceiling is not reachable by ordinary
 * traffic. It exists because the key contains the origin, and an unbounded map in a
 * long-lived isolate is a slow leak rather than an error.
 */
const MAX_ENTRIES = 400

/**
 * Separate bounded tier for verified 404 responses (30s TTL). Kept apart from the 200 store
 * so a flood of unknown or hostile slugs cannot evict live garment entries or exhaust memory.
 */
const MAX_NOT_FOUND_ENTRIES = 200

type Entry<T = unknown> = { value: T; expires: number }

const store = new Map<string, Entry>()
const notFoundStore = new Map<string, Entry<string>>()

/**
 * ⚠️ THE ORIGIN IS PART OF THE KEY BECAUSE IT IS PART OF THE BODY. `buildViewerResponse`
 * resolves every poster and model URL against the request origin, so the same product
 * genuinely has different payloads on `cms.wear-run.help` and on localhost. Keying without
 * it would serve a preview's URLs to production, or the reverse, and both would look like
 * a broken asset rather than a caching mistake.
 */
export function viewerCacheKey(
  origin: string,
  productSlug: string,
  colourSlug: string | null,
): string {
  return `${origin} ${productSlug} ${colourSlug ?? ''}`
}

/**
 * Key for verified 404 responses: includes contentVersion so publishing a previously missing
 * garment immediately misses the negative cache once the version bumps.
 */
export function viewerNotFoundCacheKey(
  origin: string,
  productSlug: string,
  colourSlug: string | null,
  contentVersion: string | null = null,
): string {
  return `${origin} ${productSlug} ${colourSlug ?? ''} ${encodeURIComponent(contentVersion ?? '')}`
}

export function readViewerCache<T>(key: string, now: number = Date.now()): T | null {
  const hit = store.get(key)
  if (!hit) return null
  if (hit.expires <= now) {
    store.delete(key)
    return null
  }
  return hit.value as T
}

export function writeViewerCache(key: string, value: unknown, now: number = Date.now()): void {
  if (store.size >= MAX_ENTRIES && !store.has(key)) evictFrom(store, MAX_ENTRIES, now)
  store.set(key, { value, expires: now + TTL_MS })
}

export function readViewerNotFoundCache(key: string, now: number = Date.now()): string | null {
  const hit = notFoundStore.get(key)
  if (!hit) return null
  if (hit.expires <= now) {
    notFoundStore.delete(key)
    return null
  }
  return hit.value
}

export function writeViewerNotFoundCache(
  key: string,
  message: string,
  now: number = Date.now(),
): void {
  if (notFoundStore.size >= MAX_NOT_FOUND_ENTRIES && !notFoundStore.has(key)) {
    evictFrom(notFoundStore, MAX_NOT_FOUND_ENTRIES, now)
  }
  notFoundStore.set(key, { value: message, expires: now + NOT_FOUND_TTL_MS })
}

/**
 * Expired entries first — they are free to lose. Only if that frees nothing does this drop
 * the oldest live entry, which `Map` gives in insertion order.
 */
function evictFrom<T>(target: Map<string, Entry<T>>, maxEntries: number, now: number): void {
  for (const [key, entry] of target) {
    if (entry.expires <= now) target.delete(key)
  }
  if (target.size < maxEntries) return
  const oldest = target.keys().next()
  if (!oldest.done) target.delete(oldest.value)
}

/** Exported for the tests, which must not depend on wall-clock timing to prove a miss. */
export function __clearViewerCache(): void {
  store.clear()
  notFoundStore.clear()
}

/** Exported for the tests only. */
export function __viewerCacheSize(): number {
  return store.size
}

/** Exported for the tests only. */
export function __viewerNotFoundCacheSize(): number {
  return notFoundStore.size
}

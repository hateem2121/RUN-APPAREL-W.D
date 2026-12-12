/**
 * The two headers that mark a per-garment rewrite as user-agent-dependent, and stop
 * Cloudflare injecting into it (SO-02, SO-03).
 *
 * Split out of `index.ts`'s `fetch()` handler, the same reason `withNoTransform` in
 * `noTransform.ts` was: HTMLRewriter and the fetch handler are not testable under
 * vitest, but a pure `Headers -> Headers` step is.
 *
 * ⚠️ `Vary: User-Agent` MUST APPEAR ON BOTH SIDES — since 2026-12-12 `withNoTransform()` in
 * `noTransform.ts` also appends `Vary: User-Agent` to public browser HTML so shared caches
 * never serve a visitor's shell to a crawler (or vice versa). This function is called on the
 * rewritten, crawler-shaped response (including crawler 404s) and always ensures both headers
 * are present.
 *
 * `no-transform` on this path is appended EXPLICITLY here rather than reusing
 * `withNoTransform()`, because that helper's first line refuses anything that already
 * carries the directive — safe for a response coming straight from Static Assets, wrong
 * here where the directive may or may not already be present on the object this hand-built
 * `Response` was copied from. `carriesNoTransform` below is exported for its tests and is
 * mirrored in `scripts/smoke-viewer-preview.mjs`, which checks the deployed response;
 * `noTransform.ts` keeps its own check.
 */

/** True once `cacheControl` already carries the `no-transform` directive, in any position. */
export function carriesNoTransform(cacheControl: string | null): boolean {
  return (cacheControl ?? '').includes('no-transform')
}

/** True once `vary` already names `User-Agent`, case-sensitively as this file writes it. */
export function variesOnUserAgent(vary: string | null): boolean {
  return (vary ?? '')
    .split(',')
    .map((part) => part.trim())
    .includes('User-Agent')
}

/**
 * Mutates and returns the same `Headers` instance (matching the call site in `index.ts`,
 * which builds a fresh `Headers` from the rewritten response before calling this).
 */
export function applyCrawlerCacheHeaders(headers: Headers): Headers {
  // Drop the static shell's validators: a crawler copy carries live CMS garment data (or a
  // garment-specific 404), so reusing dist/index.html's ETag or Last-Modified lets conditional
  // recrawls answer 304 with stale metadata and prevents withCompression from weakening it.
  headers.delete('etag')
  headers.delete('last-modified')
  // Google documents Vary as the correct signal for user-agent-dependent serving, and it
  // stops any cache in front of this handing a crawler's copy to a visitor.
  headers.append('Vary', 'User-Agent')
  const cacheControl = headers.get('cache-control')
  if (!carriesNoTransform(cacheControl)) {
    headers.set('cache-control', cacheControl ? `${cacheControl}, no-transform` : 'no-transform')
  }
  return headers
}

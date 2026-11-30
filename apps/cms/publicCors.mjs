/**
 * WHO MAY READ THE CMS FROM ANOTHER ORIGIN, AND WITH WHAT (audit CMS-02, 30 Nov 2026).
 *
 * ⚠️ ONE CALLER, AND IT NEVER SENDS A COOKIE. Until this file Payload's global `cors` list
 * (payload.config.ts) answered the public site's origin with
 * `Access-Control-Allow-Origin: https://wear-run.com` AND `Access-Control-Allow-Credentials: true`
 * on EVERY route: `users/login`, `inquiries`, the whole REST API (live OPTIONS, audit evidence
 * E-014). Payload 3.94.0's `headersWithCors` grants credentials with every origin on that list;
 * it has no per-route setting. The callers, searched 30 Nov 2026:
 * - the garment page's data, `GET /api/public/viewer/:product[/:colour]` on cms.wear-run.help,
 *   fetched by the viewer from wear-run.com (`apps/viewer/src/lib/api.ts`) and preloaded by its
 *   Worker (`Link … crossorigin`, `apps/viewer/worker/apiPreload.ts`). Both use the default
 *   credentials mode, which sends no cookie across origins, and a browser reads
 *   `Allow-Credentials` only for a request that does. Its only header, `Accept`, is safelisted, so
 *   there is no preflight either. This is the ONE route that needs a CORS grant;
 * - the viewer's telemetry, `POST /api/public/events`, sent by `navigator.sendBeacon` as
 *   `text/plain` (or a keepalive fetch): a simple request whose answer is never read, so it
 *   needs no grant;
 * - the website's own forms post to wear-run.com itself, and the admin is on its own origin;
 * - the front door (`door.mjs`) and the viewer Worker's `CMS` binding call over service bindings,
 *   server to server, where CORS does not exist.
 * So Payload's own list is now empty and the garment data grants its origin here, without
 * credentials, in both places that answer it: the endpoint (`src/endpoints/publicViewer.ts`) and
 * the edge's kept copies (`viewerApiCache.mjs`, `serveViewerApi`). `publicCors.test.ts` holds both
 * to this rule.
 */

/** Payload's fallback when the variable is missing (payload.config.ts, `CMS_TRUSTED.viewer`). */
const FALLBACK_ALLOWED_ORIGIN = 'https://wear-run.com'

/** The origins the garment data is shared with: wrangler.jsonc's VIEWER_ALLOWED_ORIGINS. */
export function allowedOrigins(env) {
  return (env?.VIEWER_ALLOWED_ORIGINS ?? FALLBACK_ALLOWED_ORIGIN)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
}

/**
 * The answer's headers for THIS request: any CORS grant already on them removed, then the origin
 * granted again only if this request's Origin is on the list (exact match, as Payload's
 * `headersWithCors` matches). Never `Access-Control-Allow-Credentials`: no caller sends a cookie,
 * so granting one only widened what a page on wear-run.com could do with an admin's session.
 * `vary` names Origin, because the answer differs by it (publicViewerHeaders.mjs explains the
 * cache that once served one origin's answer to another, L1 2026-08-18).
 */
export function withViewerCors(headers, requestOrigin, allowed, vary) {
  const out = new Headers(headers)
  out.delete('access-control-allow-origin')
  out.delete('access-control-allow-credentials')
  if (requestOrigin && allowed.includes(requestOrigin)) {
    out.set('access-control-allow-origin', requestOrigin)
  }
  if (vary) out.set('vary', vary)
  return out
}

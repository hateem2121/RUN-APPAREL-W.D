/**
 * Security headers for every redirect this Worker answers.
 *
 * ⚠️ OPENNEXT SENDS A REDIRECT BARE. OpenNext returns a matched redirect before it attaches
 * the site's own headers (`routingHandler.js`, docs/CLOUDFLARE-SETUP.md), so until the
 * domain move a Transform Rule on the wear-run.help zone added these to the www. and cms.
 * redirects. The move of 2026-09-28 added redirects that rule never sees — wear-run.help
 * itself, and www.wear-run.com on a different zone — so the Worker adds them now, on both
 * domains, from code a test can read. The .help rule may stay; it sets the same values.
 *
 * A redirect has no body worth loading, so the policy is the narrowest there is. HSTS is
 * left to each zone's own setting, as it was before.
 */
export const REDIRECT_SECURITY_HEADERS = {
  'content-security-policy':
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'permissions-policy':
    'accelerometer=(), camera=(), geolocation=(), gyroscope=(), microphone=(), payment=(), usb=()',
  'x-content-type-options': 'nosniff',
}

/**
 * 24-hour cache lifetime for permanent redirects (301, 308), matching the viewer Worker's
 * trailing-slash/case canonicalization (`apps/viewer/worker/index.ts`).
 */
export const PERMANENT_REDIRECT_CACHE_CONTROL = 'public, max-age=86400'

const REDIRECTS = new Set([301, 302, 303, 307, 308])
const PERMANENT_REDIRECTS = new Set([301, 308])

/**
 * The response with the headers above when it is a redirect; the SAME object otherwise.
 * Permanent redirects (301, 308) also receive `PERMANENT_REDIRECT_CACHE_CONTROL` when
 * `Cache-Control` is absent or `no-store` (e.g. from `SitePages` `unkeptHeaders()`).
 *
 * @param {Response} response
 * @returns {Response}
 */
export function withRedirectHeaders(response) {
  if (!REDIRECTS.has(response.status)) return response
  const headers = new Headers(response.headers)
  for (const [name, value] of Object.entries(REDIRECT_SECURITY_HEADERS)) headers.set(name, value)
  if (PERMANENT_REDIRECTS.has(response.status)) {
    const cacheControl = headers.get('cache-control')?.trim().toLowerCase() ?? ''
    if (!cacheControl || cacheControl === 'no-store') {
      headers.set('cache-control', PERMANENT_REDIRECT_CACHE_CONTROL)
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

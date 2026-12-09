import { GPC_SUPPORT } from '@run-apparel/shared'

/**
 * `/.well-known/gpc.json`, the Global Privacy Control spec's optional "GPC support resource"
 * (w3c.github.io/gpc, read 2026-12-09; owner's choice that day). It says this origin knows the
 * signal and honours it; `packages/shared/src/consent.ts` (`effectiveConsent`) is how. The spec
 * asks for `application/json` holding a JSON object with `gpc` and `lastUpdate`.
 *
 * ⚠️ AT `src/app/`, OUTSIDE BOTH ROUTE GROUPS, for the reason security.txt is: `(frontend)/layout.tsx`
 * is a full HTML document, and a JSON file wrapped in `<html>` is not JSON. The front door hands it
 * on as a file (`isStaticFile` in door.mjs: it ends in `.json`).
 */
export const dynamic = 'force-static'

export function GET(): Response {
  return new Response(JSON.stringify(GPC_SUPPORT), {
    headers: {
      'content-type': 'application/json',
      'cache-control': 'public, max-age=3600',
    },
  })
}

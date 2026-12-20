import { getCaseStudies, getJournalPosts } from '../../lib/content'
import { buildLlmsTxt } from '../../lib/llmsTxt'
import { SITE_ORIGIN } from '../../lib/seo'

/**
 * `/llms.txt`.
 *
 * ⚠️ THIS SITS AT `src/app/`, OUTSIDE BOTH ROUTE GROUPS, FOR THE REASON `robots.ts` DOES.
 * `(frontend)` and `(payload)` contribute nothing to the URL, so a route inside either
 * would still answer at `/llms.txt` — but it would also inherit that group's layout, and
 * `(frontend)/layout.tsx` is a full HTML document. A text file wrapped in `<html>` is not
 * a text file.
 *
 * A route handler rather than a file in `public/`, because the content is generated from
 * the same constants the pages render (`lib/llmsTxt.ts` carries the reasoning), the
 * origins come from `lib/seo.ts` rather than being typed twice, and published case studies
 * and journal posts are queried dynamically from D1 behind Cloudflare Workers Cache
 * (`pageCache.mjs` `KEPT_FILES`).
 *
 * `getCaseStudies()` and `getJournalPosts()` never throw: on a D1 wobble they call
 * `spoilKeptRender()` so degraded output is not cached, and return empty arrays.
 */
export const dynamic = 'force-dynamic'

export async function GET(): Promise<Response> {
  const [caseStudies, posts] = await Promise.all([getCaseStudies(), getJournalPosts()])
  return new Response(buildLlmsTxt(SITE_ORIGIN, { caseStudies, posts }), {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'cache-control': 'public, max-age=3600, stale-while-revalidate=86400',
    },
  })
}

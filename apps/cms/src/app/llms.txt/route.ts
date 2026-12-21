import { getCaseStudies, getJournalPosts } from '../../lib/content'
import { type LlmsTemplate, renderLlmsFromTemplate } from '../../lib/llmsDynamic'
import { SITE_ORIGIN } from '../../lib/seo'
import { readStaticMarkdownAsset } from '../../lib/staticMarkdownAsset'

/**
 * `/llms.txt`.
 *
 * ⚠️ THIS SITS AT `src/app/`, OUTSIDE BOTH ROUTE GROUPS, FOR THE REASON `robots.ts` DOES.
 * `(frontend)` and `(payload)` contribute nothing to the URL, so a route inside either
 * would still answer at `/llms.txt` — but it would also inherit that group's layout, and
 * `(frontend)/layout.tsx` is a full HTML document. A text file wrapped in `<html>` is not
 * a text file.
 *
 * The static body is pre-rendered from `lib/llmsTxt.ts` at build time (`scripts/gen-md-twins.mjs`)
 * into `public/_md/_templates/llms.json` so this route handler stays out of Turbopack's duplicate
 * guide/copy chunks, while published case studies and journal posts are queried dynamically from
 * D1 behind Cloudflare Workers Cache (`pageCache.mjs` `KEPT_FILES`).
 *
 * `getCaseStudies()` and `getJournalPosts()` never throw: on a D1 wobble they call
 * `spoilKeptRender()` so degraded output is not cached, and return empty arrays.
 */
export const dynamic = 'force-dynamic'

export async function GET(): Promise<Response> {
  const [templateJson, caseStudies, posts] = await Promise.all([
    readStaticMarkdownAsset('_templates/llms.json'),
    getCaseStudies(),
    getJournalPosts(),
  ])
  if (!templateJson) {
    return new Response('Service Unavailable', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    })
  }
  const template = JSON.parse(templateJson) as LlmsTemplate
  return new Response(renderLlmsFromTemplate(template, SITE_ORIGIN, { caseStudies, posts }), {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'cache-control': 'public, max-age=3600, stale-while-revalidate=86400',
    },
  })
}

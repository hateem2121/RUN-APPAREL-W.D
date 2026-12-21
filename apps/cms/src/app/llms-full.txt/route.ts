import { getCaseStudies, getJournalPosts, getProductCards } from '../../lib/content'
import { type LlmsFullTemplate, renderLlmsFullFromTemplate } from '../../lib/llmsDynamic'
import { SITE_ORIGIN } from '../../lib/seo'
import { readStaticMarkdownAsset } from '../../lib/staticMarkdownAsset'

/**
 * `/llms-full.txt`.
 *
 * Sits at `src/app/`, outside both route groups, so it is served as raw Markdown without
 * inheriting the frontend layout. Reads the build-generated base template from
 * `public/_md/_templates/llms-full.json` (`scripts/gen-md-twins.mjs`) and splices live
 * products, case studies, and journal posts from D1.
 *
 * Cached for an hour at the edge and a day as stale.
 */
export const dynamic = 'force-dynamic'

export async function GET(): Promise<Response> {
  const [templateJson, products, caseStudies, posts] = await Promise.all([
    readStaticMarkdownAsset('_templates/llms-full.json'),
    getProductCards(),
    getCaseStudies(),
    getJournalPosts(),
  ])
  if (!templateJson) {
    return new Response('Service Unavailable', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    })
  }
  const template = JSON.parse(templateJson) as LlmsFullTemplate
  return new Response(
    renderLlmsFullFromTemplate(template, SITE_ORIGIN, products, { caseStudies, posts }),
    {
      headers: {
        'content-type': 'text/markdown; charset=utf-8',
        'cache-control': 'public, max-age=3600, stale-while-revalidate=86400',
      },
    },
  )
}

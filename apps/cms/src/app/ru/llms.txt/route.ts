import { getCaseStudies, getJournalPosts } from '../../../lib/content'
import { type RuLlmsTemplate, renderRuLlmsFromTemplate } from '../../../lib/llmsDynamic'
import { SITE_ORIGIN } from '../../../lib/seo'
import { readStaticMarkdownAsset } from '../../../lib/staticMarkdownAsset'

/**
 * `/ru/llms.txt` — Russian-native LLM index.
 *
 * Sits at `src/app/ru/llms.txt/`, outside `(frontend)`, `(ru)`, and `(payload)`, so it serves
 * raw Markdown without inheriting an HTML layout. Reads the build-generated base template from
 * `public/_md/_templates/ru-llms.json` (`scripts/gen-md-twins.mjs`) so Russian guide/copy data
 * is never duplicated into Turbopack's `app-route` Worker chunk.
 */
export const dynamic = 'force-dynamic'

export async function GET(): Promise<Response> {
  const [templateJson, caseStudies, posts] = await Promise.all([
    readStaticMarkdownAsset('_templates/ru-llms.json'),
    getCaseStudies(),
    getJournalPosts(),
  ])
  if (!templateJson) {
    return new Response('Service Unavailable', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    })
  }
  const template = JSON.parse(templateJson) as RuLlmsTemplate
  return new Response(renderRuLlmsFromTemplate(template, SITE_ORIGIN, { caseStudies, posts }), {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'cache-control': 'public, max-age=3600, stale-while-revalidate=86400',
    },
  })
}

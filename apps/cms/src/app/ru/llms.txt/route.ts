import { getCaseStudies, getJournalPosts } from '../../../lib/content'
import { buildRuLlmsTxt } from '../../../lib/llmsTxtRu'
import { SITE_ORIGIN } from '../../../lib/seo'

/**
 * `/ru/llms.txt` — Russian-native LLM index.
 *
 * Sits at `src/app/ru/llms.txt/`, outside `(frontend)`, `(ru)`, and `(payload)`, so it serves
 * raw Markdown without inheriting an HTML layout.
 */
export const dynamic = 'force-dynamic'

export async function GET(): Promise<Response> {
  const [caseStudies, posts] = await Promise.all([getCaseStudies(), getJournalPosts()])
  return new Response(buildRuLlmsTxt(SITE_ORIGIN, { caseStudies, posts }), {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'cache-control': 'public, max-age=3600, stale-while-revalidate=86400',
    },
  })
}

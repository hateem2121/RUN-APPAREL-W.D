import { getCaseStudies, getJournalPosts, getProductCards } from '../../lib/content'
import { buildLlmsFullTxt } from '../../lib/llmsFullTxt'
import { SITE_ORIGIN } from '../../lib/seo'

/**
 * `/llms-full.txt`.
 *
 * Sits at `src/app/`, outside both route groups, so it is served as plain text without
 * inheriting the frontend layout.
 *
 * Provides the complete technical compendium: manufacturing operations, factory walkthrough,
 * policies, buyer guides, published case studies and journal posts, the 8-step order workflow,
 * and the 3D reference garment catalog.
 *
 * Cached for an hour at the edge and a day as stale.
 */
export const dynamic = 'force-dynamic'

export async function GET(): Promise<Response> {
  const [products, caseStudies, posts] = await Promise.all([
    getProductCards(),
    getCaseStudies(),
    getJournalPosts(),
  ])
  return new Response(buildLlmsFullTxt(SITE_ORIGIN, products, { caseStudies, posts }), {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'cache-control': 'public, max-age=3600, stale-while-revalidate=86400',
    },
  })
}

import { getProductCards } from '../../../lib/content'
import type { Locale } from '../../../lib/locale'
import { resolveMarkdownTwin } from '../../../lib/markdownTwins'
import { SITE_ORIGIN } from '../../../lib/seo'

/**
 * Shared route handler for explicit `.md` twin routes (`/<slug>.md`, `/guides/<slug>.md`,
 * `/ru/<slug>.md`, `/ru/guides/<slug>.md`), reached via `afterFiles` rewrites in
 * `siteHostRules.mjs`. Keeping all `.md` twins behind one thin handler keeps the Cloudflare
 * Worker bundle well under `scripts/check-cms-worker-size.mjs`.
 */
export const dynamic = 'force-dynamic'

export async function GET(
  _request: Request,
  context: { params: Promise<{ segments: string[] }> },
): Promise<Response> {
  const { segments } = await context.params
  const [localeSegment, ...rest] = segments
  if ((localeSegment !== 'en' && localeSegment !== 'ru') || rest.length === 0) {
    return new Response('Not Found', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    })
  }
  const locale: Locale = localeSegment
  const products = rest.length === 1 && rest[0] === 'products' ? await getProductCards() : []
  const markdown = resolveMarkdownTwin(locale, rest, SITE_ORIGIN, products)
  if (markdown === null) {
    return new Response('Not Found', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    })
  }
  return new Response(markdown, {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'cache-control': 'public, max-age=3600, stale-while-revalidate=86400',
    },
  })
}

import { getProductCards } from '../../../lib/content'
import { type ProductsTwinTemplate, renderProductsTwinFromTemplate } from '../../../lib/llmsDynamic'
import type { Locale } from '../../../lib/locale'
import { SITE_ORIGIN } from '../../../lib/seo'
import { readStaticMarkdownAsset } from '../../../lib/staticMarkdownAsset'

/**
 * Shared route handler for explicit `.md` twin routes (`/<slug>.md`, `/guides/<slug>.md`,
 * `/ru/<slug>.md`, `/ru/guides/<slug>.md`), reached via `afterFiles` rewrites in
 * `siteHostRules.mjs`.
 *
 * Static twins are pre-rendered by `scripts/gen-md-twins.mjs` into `public/_md/` (served via
 * Cloudflare's `ASSETS` binding at runtime) so the 30 EN + 30 RU guides are not duplicated into
 * Turbopack's `app-route` Worker chunk, keeping `run-apparel-site-only` under its 18,000 KiB
 * budget (`scripts/check-cms-worker-size.mjs --site`).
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
  let markdown: string | null

  if (rest.length === 1 && rest[0] === 'products') {
    const [templateJson, products] = await Promise.all([
      readStaticMarkdownAsset(`_templates/products-${locale}.json`),
      getProductCards(),
    ])
    if (!templateJson) {
      return new Response('Service Unavailable', {
        status: 503,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      })
    }
    const template = JSON.parse(templateJson) as ProductsTwinTemplate
    markdown = renderProductsTwinFromTemplate(template, SITE_ORIGIN, locale, products)
  } else {
    markdown = await readStaticMarkdownAsset(`${locale}/${rest.join('/')}.md`)
  }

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

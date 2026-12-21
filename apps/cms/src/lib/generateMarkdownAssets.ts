import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { FAMILY_PAGES } from './familyPages'
import { GUIDES } from './guides'
import {
  formatLlmsCaseStudiesBlock,
  formatLlmsFullCaseStudiesBlock,
  formatLlmsFullJournalBlock,
  formatLlmsFullProductsBlock,
  formatLlmsJournalBlock,
  formatProductsTwinCatalogBody,
  type LlmsFullTemplate,
  type LlmsTemplate,
  type ProductsTwinTemplate,
  type RuLlmsTemplate,
} from './llmsDynamic'
import { buildLlmsFullTxt } from './llmsFullTxt'
import { buildLlmsTxt } from './llmsTxt'
import { buildRuLlmsTxt } from './llmsTxtRu'
import type { Locale } from './locale'
import { resolveMarkdownTwin } from './markdownTwins'
import { SITE_ORIGIN } from './seo'

function splitOnce(source: string, marker: string, label: string): [string, string] {
  const index = source.indexOf(marker)
  if (index === -1 || source.indexOf(marker, index + marker.length) !== -1) {
    throw new Error(`[gen-md-twins] expected unique marker for ${label}`)
  }
  return [source.slice(0, index), source.slice(index + marker.length)]
}

/**
 * Builds the complete map of static `.md` twins and dynamic LLM index templates from the
 * canonical TypeScript builders so Route Handlers never import the 30 EN + 30 RU guides at
 * runtime.
 */
export function buildStaticMarkdownAssets(siteOrigin: string = SITE_ORIGIN): Map<string, string> {
  const assets = new Map<string, string>()

  const staticSegmentLists: string[][] = [
    ['about'],
    ['inside-the-factory'],
    ...FAMILY_PAGES.map((page) => [page.path.slice(1)]),
    ...GUIDES.map((guide) => ['guides', guide.path.replace('/guides/', '')]),
  ]

  for (const locale of ['en', 'ru'] as const satisfies readonly Locale[]) {
    for (const segments of staticSegmentLists) {
      const markdown = resolveMarkdownTwin(locale, segments, siteOrigin, [])
      if (markdown === null) {
        throw new Error(`[gen-md-twins] missing twin for ${locale}/${segments.join('/')}`)
      }
      assets.set(`${locale}/${segments.join('/')}.md`, markdown)
    }

    const productsDoc = resolveMarkdownTwin(locale, ['products'], siteOrigin, [])
    if (productsDoc === null) {
      throw new Error(`[gen-md-twins] missing products twin for ${locale}`)
    }
    const productsMarker = formatProductsTwinCatalogBody([], siteOrigin, locale)
    const [beforeCatalog, afterCatalog] = splitOnce(
      productsDoc,
      productsMarker,
      `products-${locale}`,
    )
    const productsTemplate: ProductsTwinTemplate = { beforeCatalog, afterCatalog }
    assets.set(`_templates/products-${locale}.json`, JSON.stringify(productsTemplate))
  }

  const llmsEmpty = buildLlmsTxt(siteOrigin, {})
  const [beforeCaseStudies, afterCaseStudies] = splitOnce(
    llmsEmpty,
    formatLlmsCaseStudiesBlock([], siteOrigin),
    'llms.txt caseStudies',
  )
  const [betweenCaseStudiesAndJournal, afterJournal] = splitOnce(
    afterCaseStudies,
    formatLlmsJournalBlock([], siteOrigin),
    'llms.txt journal',
  )
  const llmsTemplate: LlmsTemplate = {
    beforeCaseStudies,
    betweenCaseStudiesAndJournal,
    afterJournal,
  }
  assets.set('_templates/llms.json', JSON.stringify(llmsTemplate))

  const ruLlmsEmpty = buildRuLlmsTxt(siteOrigin, {})
  const ruAnchor = '\n\n## Официальные профили'
  const [beforeDynamic, afterDynamicRest] = splitOnce(ruLlmsEmpty, ruAnchor, 'ru/llms.txt dynamic')
  const ruLlmsTemplate: RuLlmsTemplate = {
    beforeDynamic,
    afterDynamic: `${ruAnchor}${afterDynamicRest}`,
  }
  assets.set('_templates/ru-llms.json', JSON.stringify(ruLlmsTemplate))

  const llmsFullEmpty = buildLlmsFullTxt(siteOrigin, [], {})
  const [beforeProducts, afterProducts] = splitOnce(
    llmsFullEmpty,
    formatLlmsFullProductsBlock([], siteOrigin),
    'llms-full.txt products',
  )
  const [betweenProductsAndCaseStudies, afterFullCaseStudies] = splitOnce(
    afterProducts,
    formatLlmsFullCaseStudiesBlock([], siteOrigin),
    'llms-full.txt caseStudies',
  )
  const [betweenCaseStudiesAndJournalFull, afterFullJournal] = splitOnce(
    afterFullCaseStudies,
    formatLlmsFullJournalBlock([], siteOrigin),
    'llms-full.txt journal',
  )
  const llmsFullTemplate: LlmsFullTemplate = {
    beforeProducts,
    betweenProductsAndCaseStudies,
    betweenCaseStudiesAndJournal: betweenCaseStudiesAndJournalFull,
    afterJournal: afterFullJournal,
  }
  assets.set('_templates/llms-full.json', JSON.stringify(llmsFullTemplate))

  return assets
}

/**
 * Writes all pre-rendered static Markdown twins and LLM templates into `outDir` (typically
 * `apps/cms/public/_md`).
 */
export function writeStaticMarkdownAssets(
  outDir: string,
  siteOrigin: string = SITE_ORIGIN,
): number {
  const assets = buildStaticMarkdownAssets(siteOrigin)
  rmSync(outDir, { recursive: true, force: true })
  for (const [relativePath, content] of assets) {
    const filePath = join(outDir, relativePath)
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, content, 'utf8')
  }
  return assets.size
}

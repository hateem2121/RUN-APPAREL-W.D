import { CASE_STUDIES_HUB, CASE_STUDIES_PATH } from './caseStudies'
import type { CaseStudyView } from './caseStudyPublic'
import { FACTS, STANDARD_MINIMUM } from './companyFacts'
import { FAMILIES } from './families'
import { FAMILY_NAMES_RU } from './families.ru'
import { JOURNAL_HUB, JOURNAL_PATH } from './journal'
import type { JournalPostView } from './journalPublic'
import { type Locale, ruPath } from './locale'
import { russianDescription } from './productDescriptions.ru'
import type { ProductCard } from './projectPublic'

export type LlmsDynamicContent = {
  caseStudies?: readonly CaseStudyView[]
  posts?: readonly JournalPostView[]
}

const FIRST_ORDER_MINIMUM =
  FACTS.find((fact) => fact.label.startsWith('Minimum order'))?.value ?? ''
const SPORTS_ACCESSORIES_CATEGORY =
  FAMILIES.find((family) => family.slug === 'sports-accessories')?.name ?? ''

/**
 * Dynamic section formatters shared by the build-time Markdown generators (`llmsTxt.ts`,
 * `llmsTxtRu.ts`, `llmsFullTxt.ts`, `markdownTwins.ts`) and the thin Route Handlers.
 *
 * Kept free of guide/family-page/FAQ/glossary/policy imports so Route Handlers never duplicate
 * those large copy modules into Turbopack's `app-route` chunk graph.
 */
export function formatLlmsCaseStudiesBlock(
  caseStudies: readonly CaseStudyView[],
  siteOrigin: string,
): string {
  return caseStudies.length > 0
    ? `${[
        `- [${CASE_STUDIES_HUB.title}](${siteOrigin}${CASE_STUDIES_PATH}) — ${CASE_STUDIES_HUB.description}`,
        ...caseStudies.map(
          (study) =>
            `- [${study.title}](${siteOrigin}${study.path})${study.description ? ` — ${study.description}` : ''}`,
        ),
      ].join('\n')}\n`
    : `- [${CASE_STUDIES_HUB.title}](${siteOrigin}${CASE_STUDIES_PATH}) — written-up orders: what we made, for whom, how many and how long, added as each is published.\n`
}

export function formatLlmsJournalBlock(
  posts: readonly JournalPostView[],
  siteOrigin: string,
): string {
  const journalLines = [
    `- [${JOURNAL_HUB.title}](${siteOrigin}${JOURNAL_PATH}) — ${JOURNAL_HUB.description}`,
    ...posts.map(
      (post) =>
        `- [${post.title}](${siteOrigin}${post.path})${post.description ? ` — ${post.description}` : ''}`,
    ),
  ].join('\n')
  return `\n## Journal\n\n${journalLines}\n`
}

function formatRuLlmsDynamicSection(content: LlmsDynamicContent, siteOrigin: string): string {
  const publishedCaseStudies = content.caseStudies ?? []
  const publishedPosts = content.posts ?? []
  const parts: string[] = []
  if (publishedCaseStudies.length > 0) {
    const lines = publishedCaseStudies.map(
      (study) =>
        `- [${study.title}](${siteOrigin}${study.path})${study.description ? ` — ${study.description}` : ''} (на английском)`,
    )
    parts.push(`### Опубликованные кейсы\n\n${lines.join('\n')}`)
  }
  if (publishedPosts.length > 0) {
    const lines = publishedPosts.map(
      (post) =>
        `- [${post.title}](${siteOrigin}${post.path})${post.description ? ` — ${post.description}` : ''} (на английском)`,
    )
    parts.push(`### Опубликованные статьи журнала\n\n${lines.join('\n')}`)
  }
  return parts.length > 0 ? `\n\n${parts.join('\n\n')}` : ''
}

export function formatLlmsFullProductsBlock(
  products: readonly ProductCard[],
  siteOrigin: string,
): string {
  if (products.length === 0) {
    return (
      '*(Live reference catalog is updated in real time via database query; 40+ manufactured reference garments with 3D models are viewable at ' +
      `${siteOrigin}/products)*`
    )
  }

  return products
    .map((product) => {
      const lines = [
        `### ${product.productCode || product.slug.toUpperCase()} — ${product.productName}`,
        `- **Category:** ${product.category}${product.garmentType ? ` · ${product.garmentType}` : ''}`,
        // A garment live on its pictures while its 3D file is redone ("3D coming soon",
        // 2026-10-08) has no model, and must not be described to an AI as interactive 3D.
        `- **${product.model ? 'Interactive 3D URL' : 'Product page (3D view coming soon)'}:** ${siteOrigin}/products/${product.slug}/${product.defaultColourSlug}`,
      ]
      if (product.shortDescription) lines.push(`- **Description:** ${product.shortDescription}`)
      if (product.fabricComposition)
        lines.push(`- **Fabric Composition:** ${product.fabricComposition}`)
      if (product.gsm) lines.push(`- **Fabric Weight:** ${product.gsm}`)
      if (product.garmentFit) lines.push(`- **Fit:** ${product.garmentFit}`)
      if (product.colourNames.length > 0) {
        lines.push(`- **Colorways Available:** ${product.colourNames.join(', ')}`)
      }
      const productionType =
        product.category === SPORTS_ACCESSORIES_CATEGORY
          ? `Made to order from ${FIRST_ORDER_MINIMUM} pieces per style under customer’s private label.`
          : `Made to order from ${STANDARD_MINIMUM} pieces per style (${FIRST_ORDER_MINIMUM}-piece first-order test run) under customer’s private label.`
      lines.push(`- **Production Type:** ${productionType}`)
      return lines.join('\n')
    })
    .join('\n\n')
}

export function formatLlmsFullCaseStudiesBlock(
  caseStudies: readonly CaseStudyView[],
  siteOrigin: string,
): string {
  if (caseStudies.length === 0) {
    return `- [${CASE_STUDIES_HUB.title}](${siteOrigin}${CASE_STUDIES_PATH}) — written-up orders: what we made, for whom, how many and how long, added as each is published.`
  }

  const hubLine = `- [${CASE_STUDIES_HUB.title}](${siteOrigin}${CASE_STUDIES_PATH}) — ${CASE_STUDIES_HUB.description}`
  const entries = caseStudies
    .map((study) => {
      const lines = [
        `### [${study.title}](${siteOrigin}${study.path})`,
        `- **Published:** ${study.publishedAt.slice(0, 10)}`,
      ]
      if (study.description) lines.push(`- **Summary:** ${study.description}`)
      for (const fact of study.facts) {
        lines.push(`- **${fact.label}:** ${fact.value}`)
      }
      if (study.clientName) lines.push(`- **Client:** ${study.clientName}`)
      if (study.quote) {
        const attribution = study.quote.attribution ? ` — ${study.quote.attribution}` : ''
        lines.push(`> "${study.quote.text}"${attribution}`)
      }
      return lines.join('\n')
    })
    .join('\n\n')

  return `${hubLine}\n\n${entries}`
}

export function formatLlmsFullJournalBlock(
  posts: readonly JournalPostView[],
  siteOrigin: string,
): string {
  const hubLine = `- [${JOURNAL_HUB.title}](${siteOrigin}${JOURNAL_PATH}) — ${JOURNAL_HUB.description}`
  if (posts.length === 0) return hubLine

  const entries = posts
    .map((post) => {
      const lines = [
        `### [${post.title}](${siteOrigin}${post.path})`,
        `- **Published:** ${post.publishedAt.slice(0, 10)}${post.cluster ? ` · **Topic:** ${post.cluster.label}` : ''}`,
      ]
      if (post.description) lines.push(`- **Summary:** ${post.description}`)
      return lines.join('\n')
    })
    .join('\n\n')

  return `${hubLine}\n\n${entries}`
}

export function formatProductsTwinCatalogBody(
  products: readonly ProductCard[],
  siteOrigin: string,
  locale: Locale,
): string {
  const pagePath = locale === 'ru' ? ruPath('/products') : '/products'
  const pageUrl = `${siteOrigin}${pagePath}`
  if (products.length === 0) {
    return locale === 'ru'
      ? `*Каталог эталонных изделий обновляется в реальном времени; все 3D-модели доступны на ${pageUrl}.*`
      : `*(Live reference catalog is updated in real time via database query; reference garments with 3D models are viewable at ${pageUrl}.)*`
  }

  return products
    .map((product) => {
      const productPath = `/products/${product.slug}/${product.defaultColourSlug}`
      const productUrl = `${siteOrigin}${locale === 'ru' ? ruPath(productPath) : productPath}`
      const category =
        locale === 'ru' ? (FAMILY_NAMES_RU[product.category] ?? product.category) : product.category
      const lines = [
        `### ${product.productCode || product.slug.toUpperCase()} — ${product.productName}`,
        `- **${locale === 'ru' ? 'Категория' : 'Category'}:** ${category}${product.garmentType ? ` · ${product.garmentType}` : ''}`,
        `- **${
          product.model
            ? locale === 'ru'
              ? 'Интерактивная 3D-модель'
              : 'Interactive 3D URL'
            : locale === 'ru'
              ? 'Страница изделия (3D скоро)'
              : 'Product page (3D view coming soon)'
        }:** ${productUrl}`,
      ]
      if (product.shortDescription) {
        const desc =
          locale === 'ru'
            ? russianDescription(product.slug, product.shortDescription)
            : product.shortDescription
        lines.push(`- **${locale === 'ru' ? 'Описание' : 'Description'}:** ${desc}`)
      }
      if (product.fabricComposition) {
        lines.push(
          `- **${locale === 'ru' ? 'Состав ткани' : 'Fabric Composition'}:** ${product.fabricComposition}`,
        )
      }
      if (product.gsm) {
        lines.push(`- **${locale === 'ru' ? 'Плотность' : 'Fabric Weight'}:** ${product.gsm}`)
      }
      if (product.garmentFit) {
        lines.push(`- **${locale === 'ru' ? 'Посадка' : 'Fit'}:** ${product.garmentFit}`)
      }
      if (product.colourNames.length > 0) {
        lines.push(
          `- **${locale === 'ru' ? 'Расцветки' : 'Colorways Available'}:** ${product.colourNames.join(', ')}`,
        )
      }
      const productionType =
        locale === 'ru'
          ? product.category === SPORTS_ACCESSORIES_CATEGORY
            ? `Под заказ от ${FIRST_ORDER_MINIMUM} изделий на модель под брендом заказчика.`
            : `Под заказ от ${STANDARD_MINIMUM} изделий на модель (пробный первый заказ от ${FIRST_ORDER_MINIMUM} изделий) под брендом заказчика.`
          : product.category === SPORTS_ACCESSORIES_CATEGORY
            ? `Made to order from ${FIRST_ORDER_MINIMUM} pieces per style under customer’s private label.`
            : `Made to order from ${STANDARD_MINIMUM} pieces per style (${FIRST_ORDER_MINIMUM}-piece first-order test run) under customer’s private label.`
      lines.push(
        `- **${locale === 'ru' ? 'Формат производства' : 'Production Type'}:** ${productionType}`,
      )
      return lines.join('\n')
    })
    .join('\n\n')
}

export type LlmsTemplate = {
  beforeCaseStudies: string
  betweenCaseStudiesAndJournal: string
  afterJournal: string
}

export type RuLlmsTemplate = {
  beforeDynamic: string
  afterDynamic: string
}

export type LlmsFullTemplate = {
  beforeProducts: string
  betweenProductsAndCaseStudies: string
  betweenCaseStudiesAndJournal: string
  afterJournal: string
}

export type ProductsTwinTemplate = {
  beforeCatalog: string
  afterCatalog: string
}

export function renderLlmsFromTemplate(
  template: LlmsTemplate,
  siteOrigin: string,
  content: LlmsDynamicContent = {},
): string {
  const caseStudies = formatLlmsCaseStudiesBlock(content.caseStudies ?? [], siteOrigin)
  const journal = formatLlmsJournalBlock(content.posts ?? [], siteOrigin)
  return `${template.beforeCaseStudies}${caseStudies}${template.betweenCaseStudiesAndJournal}${journal}${template.afterJournal}`
}

export function renderRuLlmsFromTemplate(
  template: RuLlmsTemplate,
  siteOrigin: string,
  content: LlmsDynamicContent = {},
): string {
  const dynamic = formatRuLlmsDynamicSection(content, siteOrigin)
  return `${template.beforeDynamic}${dynamic}${template.afterDynamic}`
}

export function renderLlmsFullFromTemplate(
  template: LlmsFullTemplate,
  siteOrigin: string,
  products: readonly ProductCard[] = [],
  content: LlmsDynamicContent = {},
): string {
  const productsBlock = formatLlmsFullProductsBlock(products, siteOrigin)
  const caseStudiesBlock = formatLlmsFullCaseStudiesBlock(content.caseStudies ?? [], siteOrigin)
  const journalBlock = formatLlmsFullJournalBlock(content.posts ?? [], siteOrigin)
  return (
    template.beforeProducts +
    productsBlock +
    template.betweenProductsAndCaseStudies +
    caseStudiesBlock +
    template.betweenCaseStudiesAndJournal +
    journalBlock +
    template.afterJournal
  )
}

export function renderProductsTwinFromTemplate(
  template: ProductsTwinTemplate,
  siteOrigin: string,
  locale: Locale,
  products: readonly ProductCard[] = [],
): string {
  return `${template.beforeCatalog}${formatProductsTwinCatalogBody(products, siteOrigin, locale)}${template.afterCatalog}`
}

import { ABOUT_PAGE, FACTORY_PAGE } from './aboutPages'
import { ABOUT_PAGE_RU, FACTORY_PAGE_RU } from './aboutPages.ru'
import { authorName, bylineFor } from './bylines'
import {
  CERTIFICATION,
  CERTIFICATION_LINES,
  CERTIFICATION_PROMISE,
  FACTS,
  LINEAGE,
  RELATIONSHIP,
  SHIPS_TO,
  STANDARD_MINIMUM,
} from './companyFacts'
import {
  CERTIFICATION_LINES_RU,
  CERTIFICATION_PROMISE_RU,
  FACTS_RU,
  LINEAGE_RU,
  RELATIONSHIP_RU,
  SHIPS_TO_RU,
} from './companyFacts.ru'
import { FAMILIES } from './families'
import { FAMILY_NAMES_RU, FAMILY_TEXT_RU } from './families.ru'
import { FAMILY_PAGES, type FamilyPage, familyHref, familyOf } from './familyPages'
import { FAMILY_PAGES_RU } from './familyPages.ru'
import { DIAGRAM_WORDS } from './guideDiagrams'
import { DIAGRAM_WORDS_RU } from './guideDiagrams.ru'
import { LIBRARY_GUIDES_RU } from './guideLibrary.ru'
import {
  GUIDES,
  type Guide,
  type GuideBlock,
  type GuideTool,
  guideLegalDate,
  legalBlocksShown,
  legalLine,
} from './guides'
import { GUIDES_RU } from './guides.ru'
import { BALL_WORDS, CBM_WORDS, GSM_WORDS, YARN_WORDS } from './guideTools'
import { BALL_WORDS_RU, CBM_WORDS_RU, GSM_WORDS_RU, YARN_WORDS_RU } from './guideTools.ru'
import { legalLineRu } from './i18n/ruNames'
import { type Locale, ruPath } from './locale'
import { ORDER_PHASES } from './orderProcess'
import { ORDER_PHASE_NAMES_RU, ORDER_PHASES_RU } from './orderProcess.ru'
import { PRODUCTS_DESCRIPTION } from './pageDescriptions'
import { PRODUCTS_DESCRIPTION_RU } from './pageDescriptions.ru'
import { russianDescription } from './productDescriptions.ru'
import type { ProductCard } from './projectPublic'

const FIRST_ORDER_MINIMUM =
  FACTS.find((fact) => fact.label.startsWith('Minimum order'))?.value ?? ''
const SPORTS_ACCESSORIES_CATEGORY =
  FAMILIES.find((family) => family.slug === 'sports-accessories')?.name ?? ''

const TOOL_WORDS_EN: Record<
  GuideTool,
  { heading: string; lead: string; notes: readonly string[] }
> = {
  'gsm-converter': {
    heading: GSM_WORDS.heading,
    lead: GSM_WORDS.lead,
    notes: [GSM_WORDS.rounding, GSM_WORDS.credit],
  },
  'cbm-calculator': {
    heading: CBM_WORDS.heading,
    lead: CBM_WORDS.lead,
    notes: [CBM_WORDS.rounding, CBM_WORDS.closing, CBM_WORDS.credit],
  },
  'ball-size-lookup': {
    heading: BALL_WORDS.heading,
    lead: BALL_WORDS.lead,
    notes: [BALL_WORDS.range, BALL_WORDS.credit],
  },
  'yarn-count-converter': {
    heading: YARN_WORDS.heading,
    lead: YARN_WORDS.lead,
    notes: [YARN_WORDS.rounding, YARN_WORDS.credit],
  },
}

const TOOL_WORDS_RU: Record<
  GuideTool,
  { heading: string; lead: string; notes: readonly string[] }
> = {
  'gsm-converter': {
    heading: GSM_WORDS_RU.heading,
    lead: GSM_WORDS_RU.lead,
    notes: [GSM_WORDS_RU.rounding, GSM_WORDS_RU.credit],
  },
  'cbm-calculator': {
    heading: CBM_WORDS_RU.heading,
    lead: CBM_WORDS_RU.lead,
    notes: [CBM_WORDS_RU.rounding, CBM_WORDS_RU.closing, CBM_WORDS_RU.credit],
  },
  'ball-size-lookup': {
    heading: BALL_WORDS_RU.heading,
    lead: BALL_WORDS_RU.lead,
    notes: [BALL_WORDS_RU.range, BALL_WORDS_RU.credit],
  },
  'yarn-count-converter': {
    heading: YARN_WORDS_RU.heading,
    lead: YARN_WORDS_RU.lead,
    notes: [YARN_WORDS_RU.rounding, YARN_WORDS_RU.credit],
  },
}

const ALL_GUIDES_RU: readonly Guide[] = [...GUIDES_RU, ...LIBRARY_GUIDES_RU]

const localizedPath = (path: string, locale: Locale): string =>
  locale === 'ru' ? ruPath(path) : path

/** Render a single GuideBlock into clean Markdown for English or Russian `.md` twins. */
function renderGuideBlock(block: GuideBlock, locale: Locale): string {
  switch (block.kind) {
    case 'text':
      return `${block.text}\n`
    case 'legal':
      return `*${locale === 'ru' ? legalLineRu(block.checked) : legalLine(block.checked)}*\n`
    case 'label':
      return `\n*${block.text}*\n`
    case 'point':
      return `- **${block.title}:** ${block.text}`
    case 'list':
      return block.items
        .map((item, index) => (block.ordered ? `${index + 1}. ${item}` : `- ${item}`))
        .join('\n')
    case 'orderSteps': {
      const phases = locale === 'ru' ? ORDER_PHASES_RU : ORDER_PHASES
      return phases
        .flatMap((phase) => {
          const name = locale === 'ru' ? ORDER_PHASE_NAMES_RU[phase.name] : phase.name
          const prefix = locale === 'ru' ? 'Этап' : 'Phase'
          return [
            `\n#### ${prefix}: ${name}`,
            ...phase.steps.map((step) => `- [${step.actor}] **${step.title}:** ${step.body}`),
          ]
        })
        .join('\n')
    }
    case 'download':
      return ''
    case 'chart':
      return ''
    case 'diagram': {
      const words = locale === 'ru' ? DIAGRAM_WORDS_RU[block.diagram] : DIAGRAM_WORDS[block.diagram]
      const panels = words.panels.map(
        (panel) =>
          `- **${[panel.tag, ...panel.heading].filter(Boolean).join(' ')}:** ${panel.note.join(' ')}`,
      )
      return `\n${panels.join('\n')}\n\n*${words.caption}*\n`
    }
    case 'tool': {
      const words = locale === 'ru' ? TOOL_WORDS_RU[block.tool] : TOOL_WORDS_EN[block.tool]
      return `\n**${words.heading}.** ${words.lead}\n\n${words.notes.join(' ')}\n`
    }
    case 'table': {
      const header = `| ${block.columns.join(' | ')} |`
      const divider = `| ${block.columns.map(() => '---').join(' | ')} |`
      const rows = block.rows.map((row) => `| ${row.join(' | ')} |`).join('\n')
      return `\n**${block.caption}**\n\n${header}\n${divider}\n${rows}\n`
    }
  }
}

/** Render a complete Buyer Guide as standalone Markdown (`/guides/<slug>.md` or `/ru/guides/<slug>.md`). */
function renderGuideMarkdown(guide: Guide, siteOrigin: string, locale: Locale = 'en'): string {
  const pageUrl = `${siteOrigin}${localizedPath(guide.path, locale)}`
  const legalDate = guideLegalDate(guide)
  const sections = guide.sections
    .map((section) => {
      const blocksText = legalBlocksShown(section.blocks, legalDate)
        .map((block) => renderGuideBlock(block, locale))
        .filter(Boolean)
        .join('\n')
      return `## ${section.heading}\n\n${blocksText}`
    })
    .join('\n\n')

  const byline = bylineFor(guide.path)
  const bylineLine = byline
    ? locale === 'ru'
      ? `\nАвтор: ${authorName(byline.author)} · обновлено ${byline.changed.on.slice(0, 10)}`
      : `\nWritten by: ${authorName(byline.author)} · last checked ${byline.changed.on.slice(0, 10)}`
    : ''
  const legalNote = legalDate
    ? `*${locale === 'ru' ? legalLineRu(legalDate) : legalLine(legalDate)}*\n\n`
    : ''
  const sourcesHeading = locale === 'ru' ? 'Источники' : 'Sources'
  const sources = guide.sources?.length
    ? `\n\n## ${sourcesHeading}\n\n${guide.sources
        .map((source) => `- [${source.name}](${source.url}) (${source.kind} ${source.date})`)
        .join('\n')}`
    : ''

  return `# ${guide.title}

URL: ${pageUrl}${bylineLine}

${legalNote}> ${guide.lede}

${sections}${sources}
`
}

/** Render a commercial family page as standalone Markdown (`/<slug>.md` or `/ru/<slug>.md`). */
function renderFamilyPageMarkdown(
  page: FamilyPage,
  siteOrigin: string,
  locale: Locale = 'en',
): string {
  const pageUrl = `${siteOrigin}${localizedPath(page.path, locale)}`
  const englishFamily = familyOf(page)
  const familyName =
    locale === 'ru'
      ? (FAMILY_NAMES_RU[englishFamily.name] ?? englishFamily.name)
      : englishFamily.name

  const makes = page.makes.map((entry) => `- **${entry.group}:** ${entry.garments}`).join('\n')
  const questions = page.questions
    .map((entry) => `### ${entry.question}\n\n${entry.answer}`)
    .join('\n\n')

  const facts =
    locale === 'ru'
      ? FACTS_RU.map((fact) => `- ${fact.label}: ${fact.value}`).join('\n')
      : FACTS.map((fact) => `- ${fact.label}: ${fact.value}`).join('\n')

  const labels =
    locale === 'ru'
      ? {
          family: 'Категория',
          whatWeMake: 'Что мы производим',
          numbers: 'Подтверждённые цифры',
          certification: 'Сертификация и проверки',
          faq: 'Частые вопросы',
          contact: `Запросить расчёт: [${siteOrigin}/ru/contact](${siteOrigin}/ru/contact)`,
        }
      : {
          family: 'Family',
          whatWeMake: 'What we make',
          numbers: 'Confirmed numbers',
          certification: 'Certification',
          faq: 'Questions and answers',
          contact: `Request a quote: [${siteOrigin}/contact](${siteOrigin}/contact)`,
        }

  const certBlock =
    locale === 'ru'
      ? `${CERTIFICATION_LINES_RU.map((line) => `- ${line}`).join('\n')}\n\n${CERTIFICATION_PROMISE_RU}`
      : CERTIFICATION

  return `# ${page.title}

URL: ${pageUrl}
${labels.family}: ${familyName}

> ${page.lede}

${page.description}

## ${labels.whatWeMake}

${makes}

## ${labels.numbers}

${facts}

## ${labels.certification}

${certBlock}

## ${labels.faq}

${questions}

---

${labels.contact}
`
}

/** Render `/about.md` or `/ru/about.md`. */
function renderAboutMarkdown(siteOrigin: string, locale: Locale = 'en'): string {
  const page = locale === 'ru' ? ABOUT_PAGE_RU : ABOUT_PAGE
  const pageUrl = `${siteOrigin}${localizedPath(page.path, locale)}`
  const lineage = locale === 'ru' ? LINEAGE_RU : LINEAGE
  const relationship = locale === 'ru' ? RELATIONSHIP_RU : RELATIONSHIP
  const timeline = page.timeline.entries
    .map((entry) => `- **${entry.year} — ${entry.title}** ${entry.body}`)
    .join('\n')
  const generations = page.people.generations
    .map((gen) => `- **${gen.generation} (${gen.when}) — ${gen.name}:** ${gen.line}`)
    .join('\n')
  const certLines = (locale === 'ru' ? CERTIFICATION_LINES_RU : CERTIFICATION_LINES)
    .map((line) => `- ${line}`)
    .join('\n')
  const certPromise = locale === 'ru' ? CERTIFICATION_PROMISE_RU : CERTIFICATION_PROMISE

  return `# ${page.title}

URL: ${pageUrl}

> ${page.quickAnswer}

${lineage}

${relationship}

## ${page.timeline.heading}

${timeline}

## ${page.people.heading}

${generations}

## ${page.certificates.heading}

${certLines}

${certPromise}
`
}

/** Render `/inside-the-factory.md` or `/ru/inside-the-factory.md`. */
function renderFactoryMarkdown(siteOrigin: string, locale: Locale = 'en'): string {
  const page = locale === 'ru' ? FACTORY_PAGE_RU : FACTORY_PAGE
  const pageUrl = `${siteOrigin}${localizedPath(page.path, locale)}`
  const stages = page.walkthrough.stages
    .map((stage, index) => `${index + 1}. **${stage.title}:** ${stage.body} *(${stage.badge})*`)
    .join('\n')
  const facts =
    locale === 'ru'
      ? FACTS_RU.map((fact) => `- ${fact.label}: ${fact.value}`).join('\n')
      : FACTS.map((fact) => `- ${fact.label}: ${fact.value}`).join('\n')
  const numbersHeading = locale === 'ru' ? 'Подтверждённые цифры' : 'Confirmed numbers'
  const shipsLabel = locale === 'ru' ? 'География поставок' : 'Where we ship'
  const shipsValue = locale === 'ru' ? SHIPS_TO_RU : SHIPS_TO

  return `# ${page.title}

URL: ${pageUrl}

> ${page.hero.subtitle}

${page.description}

## ${page.walkthrough.heading}

${stages}

## ${numbersHeading}

${facts}

- ${shipsLabel}: ${shipsValue}
`
}

/** Render `/products.md` or `/ru/products.md` from live CMS product projections. */
function renderProductsMarkdown(
  products: readonly ProductCard[],
  siteOrigin: string,
  locale: Locale = 'en',
): string {
  const pageUrl = `${siteOrigin}${localizedPath('/products', locale)}`
  const title =
    locale === 'ru'
      ? 'Спортивная одежда под вашим брендом в 3D — RUN APPAREL'
      : 'Private Label Sportswear Reference Catalog (3D) — RUN APPAREL'
  const description = locale === 'ru' ? PRODUCTS_DESCRIPTION_RU : PRODUCTS_DESCRIPTION

  const familiesHeading = locale === 'ru' ? 'Категории продукции' : 'Product families'
  const families = FAMILIES.map((family) => {
    const name = locale === 'ru' ? (FAMILY_NAMES_RU[family.name] ?? family.name) : family.name
    const body = locale === 'ru' ? (FAMILY_TEXT_RU[family.slug]?.body ?? family.body) : family.body
    const href = localizedPath(familyHref(family), locale)
    return `- [${name}](${siteOrigin}${href}) — ${body}`
  }).join('\n')

  const catalogHeading = locale === 'ru' ? 'Эталонные изделия' : 'Reference garments'
  const catalogBody =
    products.length === 0
      ? locale === 'ru'
        ? `*(Каталог эталонных изделий обновляется в реальном времени; все 3D-модели доступны на ${pageUrl}.)*`
        : `*(Live reference catalog is updated in real time via database query; reference garments with 3D models are viewable at ${pageUrl}.)*`
      : products
          .map((product) => {
            const productUrl = `${siteOrigin}${localizedPath(`/products/${product.slug}/${product.defaultColourSlug}`, locale)}`
            const category =
              locale === 'ru'
                ? (FAMILY_NAMES_RU[product.category] ?? product.category)
                : product.category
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

  return `# ${title}

URL: ${pageUrl}

> ${description}

## ${familiesHeading}

${families}

## ${catalogHeading}

${catalogBody}
`
}

/**
 * Resolve a rewritten `/md/<locale>/<...path>` request into its Markdown document, or null when
 * no twin exists for the requested segments.
 */
export function resolveMarkdownTwin(
  locale: Locale,
  segments: readonly string[],
  siteOrigin: string,
  products: readonly ProductCard[] = [],
): string | null {
  if (segments.length === 1) {
    const slug = segments[0]
    if (slug === 'about') return renderAboutMarkdown(siteOrigin, locale)
    if (slug === 'inside-the-factory') return renderFactoryMarkdown(siteOrigin, locale)
    if (slug === 'products') return renderProductsMarkdown(products, siteOrigin, locale)
    const pages = locale === 'ru' ? FAMILY_PAGES_RU : FAMILY_PAGES
    const familyPage = pages.find((page) => page.path === `/${slug}`)
    return familyPage ? renderFamilyPageMarkdown(familyPage, siteOrigin, locale) : null
  }
  if (segments.length === 2 && segments[0] === 'guides') {
    const guidePath = `/guides/${segments[1]}`
    const guides = locale === 'ru' ? ALL_GUIDES_RU : GUIDES
    const guide = guides.find((entry) => entry.path === guidePath)
    return guide ? renderGuideMarkdown(guide, siteOrigin, locale) : null
  }
  return null
}

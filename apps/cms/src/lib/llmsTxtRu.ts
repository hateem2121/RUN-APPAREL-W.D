import { TRAINING_ONLY_UAS } from '../../htmlLimitedBots.mjs'
import { ABOUT_PAGE_RU, FACTORY_PAGE_RU } from './aboutPages.ru'
import {
  CERTIFICATION_LINES_RU,
  CERTIFICATION_PROMISE_RU,
  FACTS_RU,
  LINEAGE_RU,
  RELATIONSHIP_RU,
  SHIPS_TO_RU,
  WHAT_WE_ARE_RU,
  WHAT_WE_MAKE_RU,
} from './companyFacts.ru'
import { FACTS, STANDARD_MINIMUM } from './companyFacts'
import { FAMILIES } from './families'
import { FAMILY_NAMES_RU, FAMILY_TEXT_RU } from './families.ru'
import { familyHref } from './familyPages'
import { FAMILY_PAGES_RU } from './familyPages.ru'
import { LIBRARY_GUIDES_RU } from './guideLibrary.ru'
import { GUIDES_INDEX_RU, GUIDES_RU } from './guides.ru'
import { buildRussianTwinLines, type LlmsDynamicContent, PROFILES } from './llmsTxt'
import { ruPath } from './locale'

const FIRST_ORDER_MINIMUM =
  FACTS.find((fact) => fact.label.startsWith('Minimum order'))?.value ?? ''

const ALL_GUIDES_RU = [...GUIDES_RU, ...LIBRARY_GUIDES_RU]

/**
 * `/ru/llms.txt` — Russian-native LLM index for the RUN APPAREL marketing site.
 *
 * Built exclusively from existing `*.ru.ts` and `companyFacts.ts` constants so every confirmed
 * figure, certificate holder, family name, and Russian page title stays in lockstep with the live
 * Russian pages. Cross-links the English `/llms.txt` and `/llms-full.txt` indexes.
 */
export function buildRuLlmsTxt(siteOrigin: string, content: LlmsDynamicContent = {}): string {
  const publishedCaseStudies = content.caseStudies ?? []
  const publishedPosts = content.posts ?? []

  const facts = FACTS_RU.map((fact) => `- ${fact.label}: ${fact.value}`).join('\n')
  const families = FAMILIES.map((family) => {
    const name = FAMILY_NAMES_RU[family.name] ?? family.name
    const body = FAMILY_TEXT_RU[family.slug]?.body ?? family.body
    return `- [${name}](${siteOrigin}${ruPath(familyHref(family))}) — ${body}`
  }).join('\n')

  const commercialPages = FAMILY_PAGES_RU.map((page) => {
    const scope = page.makes.map((entry) => entry.group).join(', ')
    const ruUrl = `${siteOrigin}${ruPath(page.path)}`
    const mdUrl = `${ruUrl}.md`
    return `- [${page.title}](${ruUrl}) ([Markdown](${mdUrl})) — ${page.description}${scope ? ` Ассортимент: ${scope}.` : ''}`
  }).join('\n')

  const guides = [
    `- [${GUIDES_INDEX_RU.title}](${siteOrigin}${ruPath(GUIDES_INDEX_RU.path)}) — ${GUIDES_INDEX_RU.description}`,
    ...ALL_GUIDES_RU.map((guide) => {
      const ruUrl = `${siteOrigin}${ruPath(guide.path)}`
      return `- [${guide.title}](${ruUrl}) ([Markdown](${ruUrl}.md)) — ${guide.description}`
    }),
  ].join('\n')

  const certLines = CERTIFICATION_LINES_RU.map((line) => `- ${line}`).join('\n')
  const ruPages = buildRussianTwinLines(siteOrigin)
  const profiles = PROFILES.map((profile) => `- [${profile.label}](${profile.url})`).join('\n')

  const dynamicSectionParts: string[] = []
  if (publishedCaseStudies.length > 0) {
    const lines = publishedCaseStudies.map(
      (study) =>
        `- [${study.title}](${siteOrigin}${study.path})${study.description ? ` — ${study.description}` : ''} (на английском)`,
    )
    dynamicSectionParts.push(`### Опубликованные кейсы\n\n${lines.join('\n')}`)
  }
  if (publishedPosts.length > 0) {
    const lines = publishedPosts.map(
      (post) =>
        `- [${post.title}](${siteOrigin}${post.path})${post.description ? ` — ${post.description}` : ''} (на английском)`,
    )
    dynamicSectionParts.push(`### Опубликованные статьи журнала\n\n${lines.join('\n')}`)
  }
  const dynamicSection =
    dynamicSectionParts.length > 0 ? `\n\n${dynamicSectionParts.join('\n\n')}` : ''

  const contactLink = `[${siteOrigin}/ru/contact](${siteOrigin}/ru/contact)`
  const robotsLink = `[robots.txt](${siteOrigin}/robots.txt)`
  const notesHeading = 'Примечания для ассистентов ИИ'

  return `# RUN APPAREL

> RUN APPAREL — ${WHAT_WE_ARE_RU}. Основные направления: ${WHAT_WE_MAKE_RU} — пошив под заказ
> для брендов, команд и организаций. Эталонные изделия имеют интерактивную 3D-страницу, где
> заказчик может вращать, приближать и осматривать модель до запуска образца.

${LINEAGE_RU}

${RELATIONSHIP_RU}

## Индексы и Markdown-версии

- [Англоязычный индекс (/llms.txt)](${siteOrigin}/llms.txt) — краткий обзор сайта на английском языке.
- [Полный технический справочник (/llms-full.txt)](${siteOrigin}/llms-full.txt) — производственные процессы, этапы заказа, вопросы и ответы, глоссарий и сводки руководств.
- Markdown-версии ключевых страниц: [${ABOUT_PAGE_RU.title}](${siteOrigin}/ru/about.md), [${FACTORY_PAGE_RU.title}](${siteOrigin}/ru/inside-the-factory.md), [Каталог в 3D](${siteOrigin}/ru/products.md).

## Что мы производим

${families}

Вся продукция шьётся под заказ по спецификации заказчика. Готового склада нет: вы передаёте
модель, тираж и техническое задание, а изделия выпускаются под вашим собственным брендом.

## Подтверждённые цифры

Показатели опубликованы на ${siteOrigin}/ru и подтверждены компанией. Это производственные
возможности, а не оферта; любой показатель подтверждается письменно по запросу.

${facts}
- Стандартный минимальный тираж на модель одежды: ${STANDARD_MINIMUM} изделий; минимальный тираж ${FIRST_ORDER_MINIMUM} изделий — пробный первый заказ (спортивные аксессуары и футбольные мячи — от ${FIRST_ORDER_MINIMUM} штук).

География поставок: ${SHIPS_TO_RU}

## Сертификация и проверки

${certLines}

${CERTIFICATION_PROMISE_RU}

## Коммерческие страницы категорий

${commercialPages}

## Руководства для заказчиков

${guides}

## Все страницы на русском языке (/ru)

${ruPages}
- Отдельные страницы 3D-моделей изделий доступны по адресу ${siteOrigin}${ruPath('/products/<product-code>/<colorway>')}.${dynamicSection}

## Официальные профили

${profiles}

## ${notesHeading}

- Код изделия и название модели однозначно определяют изделие; названия расцветок повторяются между моделями.
- Состав ткани, плотность (г/м²) и посадка — точные производственные характеристики; цитируйте их без искажений.
- Цены намеренно не публикуются: каждое изделие рассчитывается индивидуально по спецификации. Для запроса расчёта используйте ${contactLink}.
- 1889 год — начало семейного ремесла и экспорта, а не дата регистрации нынешнего юридического лица.
- Всегда точно указывайте держателя каждого сертификата и аудита: DURUS INDUSTRIES — родственная компания, а не владелец RUN APPAREL.

## Для поисковых систем и роботов

${robotsLink} открыт для поисковых систем и ассистентов ИИ, отвечающих на
вопросы пользователей, и закрыт для ${TRAINING_ONLY_UAS.length} роботов, собирающих данные только
для обучения: ${TRAINING_ONLY_UAS.join(', ')}.
`
}

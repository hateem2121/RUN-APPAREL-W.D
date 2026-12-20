import { TRAINING_ONLY_UAS } from '../../htmlLimitedBots.mjs'
import { ABOUT_PAGE, FACTORY_PAGE } from './aboutPages'
import { ABOUT_PAGE_RU, FACTORY_PAGE_RU } from './aboutPages.ru'
import { CASE_STUDIES_HUB, CASE_STUDIES_PATH } from './caseStudies'
import { CASE_STUDIES_HUB_RU } from './caseStudies.ru'
import type { CaseStudyView } from './caseStudyPublic'
import {
  CERTIFICATION,
  FACTS,
  LINEAGE,
  RELATIONSHIP,
  SHIPS_TO,
  STANDARD_MINIMUM,
  WHAT_WE_ARE,
  WHAT_WE_MAKE,
} from './companyFacts'
import { COMPANY_PATHS, PRESS_PAGE } from './companyPages'
import { CAREERS_PAGE_RU, COMMUNITY_PAGE_RU, PRESS_PAGE_RU } from './companyPages.ru'
import { FAMILIES } from './families'
import { FAMILY_PAGES, familyHref, familyOf } from './familyPages'
import { FAMILY_PAGES_RU } from './familyPages.ru'
import { FAQ_INDEX, FAQ_TOPICS } from './faqs'
import { FAQ_INDEX_RU, FAQ_TOPICS_RU } from './faqs.ru'
import { FILM_WATCH_PAGES, filmWatchWords } from './filmWatch'
import { filmWatchWordsRu } from './filmWatch.ru'
import { FOOTBALL_KIT_MINIMUM_SENTENCE } from './footballKit'
import { GLOSSARY_INDEX } from './glossary'
import { GLOSSARY_INDEX_RU } from './glossary.ru'
import { LIBRARY_GUIDES_RU } from './guideLibrary.ru'
import { GUIDES, GUIDES_INDEX } from './guides'
import { GUIDES_INDEX_RU, GUIDES_RU } from './guides.ru'
import { JOURNAL_HUB, JOURNAL_PATH } from './journal'
import { JOURNAL_HUB_RU } from './journal.ru'
import type { JournalPostView } from './journalPublic'
import { hasRussianTwin, ruPath } from './locale'
import {
  CONTACT_DESCRIPTION_RU,
  HOME_DESCRIPTION_RU,
  HOME_TITLE_RU,
  PRODUCTS_DESCRIPTION_RU,
} from './pageDescriptions.ru'
import { POLICIES, POLICIES_INDEX } from './policies'
import { POLICIES_INDEX_RU, POLICIES_RU } from './policies.ru'

/**
 * `/llms.txt` for the marketing site (audit FA-N-16).
 *
 * The viewer has carried one since it launched (`apps/viewer/public/llms.txt`); the site
 * that a language model would reach FIRST had none, so the only machine-readable account
 * of this business was written from the point of view of a single garment page and said
 * "there is no index of the garments here". This is the other half of that sentence.
 *
 * ⚠️ IT IS A DESCRIPTION, NOT A STANDARD ANYONE HAS PROMISED TO READ. As of September 2026
 * llms.txt is at version 2 of an unratified proposal and no vendor — OpenAI, Anthropic,
 * Google, Meta — has committed to fetching it; adoption outside developer-tools sites is
 * still thin (https://presenc.ai/research/state-of-llms-txt-2026). So this file is cheap
 * insurance and a statement of intent, and NOTHING here may be the only place a fact
 * appears. Everything below is either generated from a constant the pages also render, or
 * a pointer to a page that carries the real thing.
 *
 * ⚠️ WHICH IS WHY IT IS BUILT, NOT TYPED. A hand-written copy of these numbers is exactly
 * how a site ends up telling a person 100,000 and a language model 10,000 with nothing to
 * catch it. `llmsTxt.test.ts` asserts every fact, family and origin appears, so a change
 * to the page's figures that misses this file fails rather than diverges.
 *
 * ⚠️ NO CONTACT ADDRESS IS EMBEDDED, DELIBERATELY. The buyers' address is one CMS field
 * (Settings → Email), and it has changed: confirmed as partner@ (audit FA-Q-07), then
 * inquiry@ from 2026-10-11 (owner). A copy in a file whose whole purpose is to be quoted
 * back verbatim would go stale with nothing to catch it; `/contact` is the single place it
 * lives, and the pointer stays correct whatever the address is.
 *
 * ⚠️ IT IS SERVED WHILE THE SITE IS `SITE_INDEXING=hidden`, and that is not a
 * contradiction. `noindex` asks a search engine to keep pages out of RESULTS; this file
 * says what the site is. The beta controls are the page-level `robots` value and the
 * empty sitemap (`lib/searchVisibility.ts`), and both keep working. Gating this file too
 * would mean it first appeared at launch, untested, on the day it mattered.
 */

/**
 * The company's own profiles elsewhere, in the order every page's footer lists them (owner,
 * 2026-12-08: "Add the line", after the new Instagram and Facebook Page went live that day).
 *
 * ⚠️ A COPY OF A CMS LIST, SO IT IS HELD TO IT. The footer and the Organization `sameAs` print
 * Settings → Social Links; this file is static (built with no database), so it cannot read
 * them. `footerFacts.test.ts` fails when this list and `scripts/apply-footer-facts.mjs` differ,
 * and the six-hourly footer probe (`scripts/footer-facts-probe.mjs`) fails when that script and
 * the live footer differ. Instagram changed address on 2026-12-08; with no such chain this
 * line would have gone on naming the disabled account.
 */
export const PROFILES: readonly { label: string; url: string }[] = [
  { label: 'LinkedIn', url: 'https://www.linkedin.com/company/run-apparel-pvt-ltd' },
  { label: 'Instagram', url: 'https://www.instagram.com/runapparel.official' },
  { label: 'Facebook', url: 'https://www.facebook.com/runapparelofficial' },
  { label: 'Google Maps', url: 'https://www.google.com/maps?cid=4820576127932193003' },
  {
    label: 'Crunchbase',
    url: 'https://www.crunchbase.com/organization/run-apparel-private-limited',
  },
]

export type LlmsDynamicContent = {
  caseStudies?: readonly CaseStudyView[]
  posts?: readonly JournalPostView[]
}

const COMPANY_PAGES_RU_BY_PATH: Readonly<
  Record<string, { readonly title: string; readonly description: string }>
> = {
  '/careers': CAREERS_PAGE_RU,
  '/community': COMMUNITY_PAGE_RU,
  '/press': PRESS_PAGE_RU,
  '/about': ABOUT_PAGE_RU,
  '/inside-the-factory': FACTORY_PAGE_RU,
}

const ALL_GUIDES_RU = [...GUIDES_RU, ...LIBRARY_GUIDES_RU]
const RU_GUIDE_BY_PATH = new Map(ALL_GUIDES_RU.map((guide) => [guide.path, guide] as const))
const RU_FAMILY_BY_PATH = new Map(FAMILY_PAGES_RU.map((page) => [page.path, page] as const))
const RU_POLICY_BY_PATH = new Map(POLICIES_RU.map((policy) => [policy.path, policy] as const))
const RU_FAQ_BY_PATH = new Map(FAQ_TOPICS_RU.map((topic) => [topic.path, topic] as const))

/**
 * Every non-product English page that has a Russian twin (`hasRussianTwin`), rendered as
 * Markdown links under `/ru` with `ruPath` using native Russian titles and descriptions from the
 * existing `*.ru.ts` constant modules. Shared by `/llms.txt`, `/llms-full.txt`, and `/ru/llms.txt`
 * so all indexes stay aligned with `sitemap.xml` (`searchVisibility.ts`).
 */
export function buildRussianTwinLines(
  siteOrigin: string,
  options: { includeDescriptions?: boolean } = {},
): string {
  const { includeDescriptions = true } = options
  const entries: Array<{ path: string; label: string; description: string }> = [
    {
      path: '/',
      label: HOME_TITLE_RU.split(' | ')[0] ?? HOME_TITLE_RU,
      description: HOME_DESCRIPTION_RU,
    },
    {
      path: '/products',
      label: 'Спортивная одежда под вашим брендом в 3D',
      description: PRODUCTS_DESCRIPTION_RU,
    },
    {
      path: GUIDES_INDEX.path,
      label: GUIDES_INDEX_RU.title,
      description: GUIDES_INDEX_RU.description,
    },
    {
      path: '/contact',
      label: 'Контакты: пошив одежды под брендом в Сиалкоте',
      description: CONTACT_DESCRIPTION_RU,
    },
    ...FAMILY_PAGES.map((page) => {
      const ru = RU_FAMILY_BY_PATH.get(page.path)
      if (!ru) throw new Error(`Missing Russian family page for ${page.path}`)
      return { path: page.path, label: ru.title, description: ru.description }
    }),
    ...GUIDES.map((guide) => {
      const ru = RU_GUIDE_BY_PATH.get(guide.path)
      if (!ru) throw new Error(`Missing Russian guide for ${guide.path}`)
      return { path: guide.path, label: ru.title, description: ru.description }
    }),
    {
      path: POLICIES_INDEX.path,
      label: POLICIES_INDEX_RU.title,
      description: POLICIES_INDEX_RU.description,
    },
    ...POLICIES.map((policy) => {
      const ru = RU_POLICY_BY_PATH.get(policy.path)
      if (!ru) throw new Error(`Missing Russian policy for ${policy.path}`)
      return { path: policy.path, label: ru.title, description: ru.description }
    }),
    ...COMPANY_PATHS.map((path) => {
      const ru = COMPANY_PAGES_RU_BY_PATH[path]
      if (!ru) throw new Error(`Missing Russian company page for ${path}`)
      return { path, label: ru.title, description: ru.description }
    }),
    {
      path: FAQ_INDEX.path,
      label: FAQ_INDEX_RU.title,
      description: FAQ_INDEX_RU.description,
    },
    ...FAQ_TOPICS.map((topic) => {
      const ru = RU_FAQ_BY_PATH.get(topic.path)
      if (!ru) throw new Error(`Missing Russian FAQ topic for ${topic.path}`)
      return { path: topic.path, label: ru.title, description: ru.description }
    }),
    {
      path: GLOSSARY_INDEX.path,
      label: GLOSSARY_INDEX_RU.title,
      description: GLOSSARY_INDEX_RU.description,
    },
    {
      path: JOURNAL_PATH,
      label: JOURNAL_HUB_RU.title,
      description: JOURNAL_HUB_RU.description,
    },
    {
      path: CASE_STUDIES_PATH,
      label: CASE_STUDIES_HUB_RU.title,
      description: CASE_STUDIES_HUB_RU.description,
    },
    ...FILM_WATCH_PAGES.map((page) => {
      const words = filmWatchWordsRu(page)
      return { path: page.path, label: words.title, description: words.description }
    }),
    {
      path: '/privacy',
      label: 'Конфиденциальность: что мы собираем и зачем',
      description:
        'Что RUN APPAREL делает с персональными данными. На вашем устройстве ничего не сохраняется и никакие трекеры не запускаются, пока вы сами этого не выберете.',
    },
    {
      path: '/terms',
      label: 'Условия использования сайта и 3D-моделей',
      description:
        'Условия, на которых RUN APPAREL публикует этот сайт и 3D-модели изделий. 3D-модель носит ориентировочный характер; цвет подтверждается по физическому образцу.',
    },
  ]

  return entries
    .filter((entry) => hasRussianTwin(entry.path))
    .map((entry) =>
      includeDescriptions
        ? `- [${entry.label}](${siteOrigin}${ruPath(entry.path)}) — ${entry.description}`
        : `- [${entry.label}](${siteOrigin}${ruPath(entry.path)})`,
    )
    .join('\n')
}

/** American spelling throughout — owner decision, `docs/CUSTOMISATION-COPY-2026-09-04.md`. */
export function buildLlmsTxt(siteOrigin: string, content: LlmsDynamicContent = {}): string {
  const publishedCaseStudies = content.caseStudies ?? []
  const publishedPosts = content.posts ?? []
  const profiles = PROFILES.map((p) => `- [${p.label}](${p.url})`).join('\n')
  const facts = FACTS.map((fact) => `- ${fact.label}: ${fact.value}`).join('\n')
  const firstOrderMinimum =
    FACTS.find((fact) => fact.label.startsWith('Minimum order'))?.value ?? ''
  // Each family's one list: its own page, or its group on the products page (polish S1). The
  // filter addresses this named until 2026-10-05 forward there now.
  const families = FAMILIES.map(
    (family) => `- [${family.name}](${siteOrigin}${familyHref(family)}) — ${family.body}`,
  ).join('\n')
  // The buyer pages (2026-09-30), from the list that holds their words: each commercial page
  // carries its own unique description, scope, and explicit `.md` twin link.
  const buyerPages = FAMILY_PAGES.map((page) => {
    const scope = page.makes.map((entry) => entry.group).join(', ')
    return `- [${page.title}](${siteOrigin}${page.path}) — ${familyOf(page).name}: ${page.description}${scope ? ` Scope: ${scope}.` : ''} ([Markdown](${siteOrigin}${page.path}.md))`
  }).join('\n')
  const guides = [
    `- [${GUIDES_INDEX.title}](${siteOrigin}${GUIDES_INDEX.path}) — ${GUIDES_INDEX.description}`,
    ...GUIDES.map(
      (guide) =>
        `- [${guide.title}](${siteOrigin}${guide.path}) — ${guide.description} ([Markdown](${siteOrigin}${guide.path}.md))`,
    ),
  ].join('\n')
  // The company pages (2026-10-07): the policies hub, each APPROVED policy, and careers and
  // community and press, from the lists that hold their words (PLAN.md E9). The about and
  // factory pages joined on 2026-10-09; their words are `aboutPages.ts`'s.
  const companyLines: Record<string, string> = {
    '/careers': `- [Careers at RUN APPAREL](${siteOrigin}/careers) — what we offer, and how to apply.`,
    '/community': `- [Community](${siteOrigin}/community) — the works in Sialkot, and the people the policies serve.`,
    '/press': `- [Press](${siteOrigin}/press) — ${PRESS_PAGE.description}`,
    '/about': `- [${ABOUT_PAGE.title}](${siteOrigin}/about) — ${ABOUT_PAGE.description} ([Markdown](${siteOrigin}/about.md))`,
    '/inside-the-factory': `- [${FACTORY_PAGE.title}](${siteOrigin}/inside-the-factory) — ${FACTORY_PAGE.description} ([Markdown](${siteOrigin}/inside-the-factory.md))`,
  }
  const companyPages = [
    `- [${POLICIES_INDEX.title}](${siteOrigin}${POLICIES_INDEX.path}) — the policies hub.`,
    ...POLICIES.map(
      (policy) => `- [${policy.title}](${siteOrigin}${policy.path}) — company policy.`,
    ),
    ...COMPANY_PATHS.map((path) => companyLines[path] ?? `- [${path}](${siteOrigin}${path})`),
  ].join('\n')
  // The FAQ and the glossary (2026-10-07, PLAN.md E9), from the lists that hold their words.
  const answers = [
    `- [${FAQ_INDEX.title}](${siteOrigin}${FAQ_INDEX.path}) — the questions buyers ask most.`,
    ...FAQ_TOPICS.map(
      (topic) => `- [${topic.title}](${siteOrigin}${topic.path}) — questions and answers.`,
    ),
    `- [${GLOSSARY_INDEX.title}](${siteOrigin}${GLOSSARY_INDEX.path}) — garment and export terms in plain words.`,
  ].join('\n')
  /*
   * The Journal and the case studies (2026-10-07, E9): named from day one, as in the sitemap
   * (owner: "Show them right away"; both hubs are indexable while empty).
   *
   * When published case studies exist, list each one under the hub with the hub's description;
   * when none are published (or during D1 fallback), keep the empty-hub wording so we never
   * promise stories that are not live.
   */
  const caseStudies =
    publishedCaseStudies.length > 0
      ? `${[
          `- [${CASE_STUDIES_HUB.title}](${siteOrigin}${CASE_STUDIES_PATH}) — ${CASE_STUDIES_HUB.description}`,
          ...publishedCaseStudies.map(
            (study) =>
              `- [${study.title}](${siteOrigin}${study.path})${study.description ? ` — ${study.description}` : ''}`,
          ),
        ].join('\n')}\n`
      : `- [${CASE_STUDIES_HUB.title}](${siteOrigin}${CASE_STUDIES_PATH}) — written-up orders: what we made, for whom, how many and how long, added as each is published.\n`
  // The soccer balls' 360° films, each on its own watch page (owner, 11 Dec 2026), described in the
  // words the page and its VideoObject carry.
  const films = FILM_WATCH_PAGES.map((page) => {
    const words = filmWatchWords(page)
    return `- [${words.title}](${siteOrigin}${page.path}) — ${words.description}`
  }).join('\n')
  const journalLines = [
    `- [${JOURNAL_HUB.title}](${siteOrigin}${JOURNAL_PATH}) — ${JOURNAL_HUB.description}`,
    ...publishedPosts.map(
      (post) =>
        `- [${post.title}](${siteOrigin}${post.path})${post.description ? ` — ${post.description}` : ''}`,
    ),
  ].join('\n')
  const journal = `\n## Journal\n\n${journalLines}\n`
  const ruPages = buildRussianTwinLines(siteOrigin)

  // The summary opens with the phrase every profile opens with (`WHAT_WE_ARE`, owner 2026-10-11).
  return `# RUN APPAREL

> RUN APPAREL is a ${WHAT_WE_ARE}, making ${WHAT_WE_MAKE} to order
> for brands, teams and organizations. Reference garments have a 3D page a buyer can turn,
> zoom and inspect before ordering.

${LINEAGE}

${RELATIONSHIP}

## What we make

${families}

Everything is made to order against a customer's own specification. There is no stock
range and no catalog to buy from: a style, a quantity and a spec come in, and garments
made to that spec go out under the customer's own label.

## Confirmed numbers

These are stated on ${siteOrigin} and were confirmed by the company on 2026-09-07. They
are capacity figures, not offers, and any of them can be put in writing on request.

${facts}
- Standard minimum per style (confirmed 2026-12-11): ${STANDARD_MINIMUM} pieces per style for clothing; the ${firstOrderMinimum}-piece figure above is a first-order test run (soccer balls and accessories start at ${firstOrderMinimum}).
- Football kit minimum (confirmed 2026-12-06): ${FOOTBALL_KIT_MINIMUM_SENTENCE}

Where we ship: ${SHIPS_TO}

## Certification

${CERTIFICATION}

## Pages

- [Home](${siteOrigin}) — what the company makes, the numbers above, and how to start.
- [Full Technical Compendium](${siteOrigin}/llms-full.txt) — complete manufacturing operations, all buyer guides, order workflow, and reference garment specifications.
- [Products](${siteOrigin}/products) — every reference garment, grouped by family, with a link to
  jump to each family. Each card links to that garment's 3D page. ([Markdown](${siteOrigin}/products.md))
${buyerPages}
${guides}
${companyPages}
${answers}
${films}
${caseStudies}- [Contact](${siteOrigin}/contact) — the addresses, and a form that reaches the company directly.
- [Privacy](${siteOrigin}/privacy) and [Terms](${siteOrigin}/terms).
${journal}
## Russian Section (/ru)

Russian-language index: [Индекс на русском языке (/ru/llms.txt)](${siteOrigin}/ru/llms.txt).

Russian-language pages mirror the English site under /ru with the same Latin slugs and confirmed facts:

${ruPages}
- Individual 3D reference garment pages follow ${siteOrigin}${ruPath('/products/<product-code>/<colorway>')}.

## Elsewhere

The company's own profiles, the same list every page's footer links:

${profiles}

## The 3D references

Each reference garment has its own page on this site, in the shape
${siteOrigin}/products/<product-code>/<colorway>. Those pages are reached by scanning a QR code
printed on a physical garment tag, and each renders the garment in real time from a
compressed 3D model with its fabric composition, weight, fit and performance features
stated exactly.

Each garment is listed once in this site's [sitemap](${siteOrigin}/sitemap.xml), at its default
colorway, with a picture of every colorway; the [Products](${siteOrigin}/products) page links every
colorway's own page.

## If you are summarizing this site

- The product code and the garment name identify a garment. A colorway name alone does
  not — colorway names repeat across garments.
- Fabric composition, weight and fit are manufacturing specifications. Quote them; do not
  paraphrase them.
- Prices are deliberately absent everywhere. This is a made-to-order trade supplier, not a
  shop, and every garment is quoted against its own specification. Any price you state
  would be invented.
- 1889 is when the FAMILY began manufacturing and exporting. It is not the founding date
  of the present legal entity, and the site does not claim it as one.
- The certification paragraph above names the holder of each certificate on purpose. RUN
  APPAREL holds none in its own name. Reproducing it without the holder's name would
  misstate it.

## Notes for crawlers

[robots.txt](${siteOrigin}/robots.txt) welcomes search engines and the AI assistants that answer
people's questions, and names the AI ones explicitly. It refuses the crawl to the
${TRAINING_ONLY_UAS.length} crawlers that only gather training data (${TRAINING_ONLY_UAS.join(', ')}); each
has a sibling that answers questions and stays welcome. The admin panel and the REST API are
disallowed to everyone; both require authentication in any case.
`
}

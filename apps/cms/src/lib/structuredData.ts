import {
  BALL_FILM_COVER,
  BALL_FILM_DURATION,
  BALL_FILM_PATH,
  BALL_FILM_STEPS,
  BALL_FILM_STEPS_END,
  BALL_FILM_UPLOADED,
  BALL_FILM_YOUTUBE,
  ballFilmWords,
  YOUTUBE_ORIGIN,
} from './ballFilm'
import { formatPhoneForDisplay, normalizeWhatsAppNumber, POSTAL_ADDRESS } from '@run-apparel/shared'
import { FACTS, LEGAL_NAME, RELATIONSHIP, STANDARD_MINIMUM, WHAT_WE_ARE } from './companyFacts'
import { AREA_SERVED_RU, ORGANIZATION_DESCRIPTION_RU, RELATIONSHIP_RU } from './companyFacts.ru'
import type { ProductCard, PublicSiteSettings } from './projectPublic'
import { AUTHORS, authorProfilePath, bylineFor } from './bylines'
import { AUTHOR_JOB_TITLES_RU } from './bylines.ru'
import { GARMENT_TYPE_RU } from './garmentTypes.ru'
import type { GuideBlock, GuideTool } from './guides'
import { BALL_WORDS, CBM_WORDS, GSM_WORDS, YARN_WORDS } from './guideTools'
import { BALL_WORDS_RU, CBM_WORDS_RU, GSM_WORDS_RU, YARN_WORDS_RU } from './guideTools.ru'
import { type Locale, ruPath } from './locale'
import { ORDER_PHASES } from './orderProcess'
import { ORDER_PHASES_RU } from './orderProcess.ru'
import { SITE_NAME, SITE_ORIGIN, garmentPagesFor, metaTitleOf } from './seo'
import { SHARE_IMAGE, shareCardFor, shareImageUrl } from './shareImages'
import { TEMPLATE_CATALOG, type TemplateId } from './templateCatalog'
import { TEMPLATE_FORM_ID } from './templateDownload'

/**
 * JSON-LD builders for the public marketing site.
 *
 * WHY THIS MATTERS MORE HERE THAN ON A CONSUMER SITE. These pages exist to be found by
 * buyers and, increasingly, by AI search — and an AI reader takes a company's name,
 * location and contact details from structured data far more reliably than from prose.
 * The audit scored findability 5/10 with this missing entirely.
 *
 * PURE ON PURPOSE. Every function here takes plain data and returns a plain object, so
 * the shape can be unit-tested without a browser, a database or a render. The pages do
 * nothing but stringify the result.
 *
 * ⚠️ SCHEMA IS A CLAIM ABOUT A REAL BUSINESS. Everything below has to be true — the
 * address, the founding year, the contact route. Google treats structured data that
 * contradicts the visible page as a spam signal, so nothing is asserted here that the
 * page does not also say. The owner is the authority on whether these facts are
 * correct; see docs/OWNER-CHECKLIST.md.
 */

/**
 * The postal address lives in `@run-apparel/shared` (`company.ts`) since the viewer's
 * footer prints it too. Re-exported here so the pages and tests that import it from this
 * file keep working unchanged.
 */
export { formatAddress, POSTAL_ADDRESS } from '@run-apparel/shared'

/**
 * The company's other names, for both the Organization and the WebSite node: Google's
 * Organization guide asks for "the same name and alternateName that you're using for your site
 * name". The short form the pages print (CMS `companyName`) first, then the registered name;
 * neither is repeated, and neither is the site name itself.
 */
/** A phrase that starts a sentence, with its first letter capitalized. */
const capitalized = (phrase: string): string => phrase.charAt(0).toUpperCase() + phrase.slice(1)

const factValue = (prefix: string): string => {
  const found = FACTS.find((entry) => entry.label.startsWith(prefix))
  if (!found) throw new Error(`structuredData.ts: no fact "${prefix}"`)
  return found.value
}
const FIRST_ORDER_MINIMUM = factValue('Minimum order')
const MONTHLY_CAPACITY = factValue('Pieces per month')

const SCHEMA_DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

function schemaDaysOfWeek(firstDay: number, lastDay: number): string[] {
  if (
    !Number.isInteger(firstDay) ||
    !Number.isInteger(lastDay) ||
    firstDay < 0 ||
    firstDay > 6 ||
    lastDay < 0 ||
    lastDay > 6
  ) {
    return []
  }
  const days: string[] = []
  for (let i = 0; i < 7; i += 1) {
    const day = (firstDay + i) % 7
    const name = SCHEMA_DAYS[day]
    if (name) days.push(name)
    if (day === lastDay) break
  }
  return days
}

function alternateNames(settings: PublicSiteSettings): { alternateName?: string[] } {
  const names = [settings.companyName.trim(), LEGAL_NAME].filter(
    (name, index, all) => name !== '' && name !== SITE_NAME && all.indexOf(name) === index,
  )
  return names.length > 0 ? { alternateName: names } : {}
}

/**
 * Verified third-party B2B directory profiles for RUN APPAREL (PVT) LTD (e.g., Kompass,
 * ImportYeti, Fibre2Fashion, Crunchbase) to merge into `Organization.sameAs` once confirmed live.
 * Kept empty until verified URLs exist; DURUS INDUSTRIES URLs are always excluded so schema.org
 * never conflates the two separate legal entities.
 */
export const VERIFIED_DIRECTORY_URLS: readonly string[] = []

/**
 * The organisation itself — rendered on every page via the layout.
 *
 * `@id` is a stable identifier so the ItemList and ContactPage below can point at this
 * node rather than repeating it. Without it, each page declares an unrelated company
 * and a crawler has no reason to treat them as one entity.
 */
export function organizationJsonLd(settings: PublicSiteSettings, locale: Locale = 'en') {
  /*
   * The company's other profiles, from the ONE list the footer prints ("Elsewhere"), so
   * the page and its structured data cannot name different places. Measured live
   * 2026-09-30: the footer linked LinkedIn and Instagram while `sameAs` held only
   * WhatsApp, and `sameAs` is how a search engine ties this site to those profiles.
   * `projectFooter` has already kept only `https://` addresses.
   *
   * ⚠️ NO `wa.me` LINK SINCE 2026-10-08. Google's Organization guide (updated 2026-09-08)
   * defines `sameAs` as "a page on another website with additional information about your
   * organization"; a WhatsApp chat link is a way to send a message, not such a page. The
   * number itself is in `telephone` below.
   */
  /*
   * ⚠️ NEVER A DURUS INDUSTRIES PAGE (owner's plan, 2026-12-06). schema.org reads `sameAs` as "a
   * reference Web page that unambiguously indicates the item's identity", so one there would say
   * RUN APPAREL is DURUS INDUSTRIES. The footer may link the sister company; this node may not.
   */
  const sameAs: string[] = []
  for (const link of settings.footer.socialLinks) {
    if (!sameAs.includes(link.url) && !/durus/i.test(link.url)) sameAs.push(link.url)
  }
  for (const url of VERIFIED_DIRECTORY_URLS) {
    if (url.startsWith('https://') && !sameAs.includes(url) && !/durus/i.test(url)) {
      sameAs.push(url)
    }
  }

  /*
   * The company's one number, the CMS one the Contact page shows for calls and WhatsApp
   * (owner, 2026-10-26). Google's Organization guide (updated 2026-09-08) reads `telephone` as
   * "the primary contact method", so it is one string, not a list. Left out when the CMS has
   * none: Google's policy (updated 2026-07-10) is not to mark up what a visitor cannot see.
   */
  const telephone = normalizeWhatsAppNumber(settings.whatsappNumber)
    ? formatPhoneForDisplay(settings.whatsappNumber)
    : undefined
  const hours = settings.footer.capacity.hours
  const openingDays = hours ? schemaDaysOfWeek(hours.firstDay, hours.lastDay) : []
  const openingHoursSpecification =
    hours && openingDays.length > 0 && hours.open && hours.close
      ? [
          {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: openingDays,
            opens: hours.open,
            closes: hours.close,
          },
        ]
      : undefined
  const contactPoint =
    settings.email || telephone
      ? [
          {
            '@type': 'ContactPoint',
            contactType: 'sales',
            ...(settings.email ? { email: settings.email } : {}),
            ...(telephone ? { telephone } : {}),
          },
        ]
      : undefined

  return {
    '@context': 'https://schema.org',
    /*
     * ALSO A LocalBusiness (owner, 2026-11-16). The site had no local-business data, which the
     * Health Audit's rules count. Google's LocalBusiness guide (read 2026-11-16) requires only
     * `name` and `address`, both below, says LocalBusiness is a subtype of Organization, and takes
     * several types as an array. So this ONE node carries both: a second node would declare a
     * second company, which `structuredData.test.ts` refuses on the About and Factory pages.
     * Organization stays first for the logo and the `@id` links. The opening hours are the footer's
     * own (`capacity.hours`), left out when the CMS has none. No `geo`: Google asks for at least 5
     * decimal places (its LocalBusiness guide, read 22 Dec 2026) and the footer shows 2.
     */
    '@type': ['Organization', 'LocalBusiness'],
    '@id': `${SITE_ORIGIN}/#organization`,
    /*
     * The site's name, as Google's Organization guide asks ("use the same name and
     * alternateName that you're using for your site name"), the full registered name as
     * `legalName`, and the short form the pages print as `alternateName` (owner, 2026-10-08).
     */
    name: SITE_NAME,
    legalName: LEGAL_NAME,
    ...alternateNames(settings),
    url: SITE_ORIGIN,
    // The logo field is the owner's upload when set, and the shipped mark otherwise —
    // the same precedence the browser tab icon uses. The shipped mark here is the solid square
    // (`public/logo-square.png`, 480px), not the tab's `icon.svg`: Google asks for a logo that
    // looks right "on a purely white background", and the SVG is see-through and changes with the
    // viewer's theme. On 4 Dec 2026 Google showed it as pale volt letters (owner, 2026-12-04).
    logo: settings.logoUrl ? `${SITE_ORIGIN}${settings.logoUrl}` : `${SITE_ORIGIN}/logo-square.png`,
    // The home page's share picture (polish X14): `og-default.png` showed the old address.
    image: shareImageUrl(shareCardFor('/', locale), SITE_ORIGIN),
    email: settings.email,
    ...(telephone ? { telephone } : {}),
    ...(contactPoint ? { contactPoint } : {}),
    address: {
      '@type': 'PostalAddress',
      streetAddress: POSTAL_ADDRESS.street,
      addressLocality: POSTAL_ADDRESS.locality,
      postalCode: POSTAL_ADDRESS.postalCode,
      addressCountry: POSTAL_ADDRESS.country,
    },
    ...(openingHoursSpecification ? { openingHoursSpecification } : {}),
    /*
     * ⚠️ CONFIRMED FACTS ONLY, AND NO `foundingDate`. The owner's 1889 claim is a FAMILY
     * trade — "company names have changed over the years, the roots have not"
     * (2026-09-07) — so stamping 1889 as this legal entity's founding date would be a
     * false statement in machine-readable form, which is the one place a wrong claim
     * travels furthest. It is stated in prose on the home page, where it can be
     * qualified, and asserted nowhere a crawler will read it as a date.
     *
     * The rest are the owner's confirmed numbers of 2026-09-07 and exist here because
     * this is what an AI search answer is assembled from: a description that names the
     * capability, the markets served, and the size of the works.
     *
     * ⚠️ CORRECTED 2026-09-29. This said "Every garment ships with a 3D reference"; the owner
     * confirmed that day a 3D reference is available ON REQUEST, not part of every order. And
     * `areaServed` listed four regions until the owner said buyers "can be new and from
     * anywhere". `structuredData.test.ts` pins both.
     *
     * REWORDED 2026-10-11 (owner): it opens with `WHAT_WE_ARE`, the phrase every profile opens
     * with. Since 24 Dec 2026 (owner) it splits the families of `WHAT_WE_MAKE` by their minimum: balls
     * and accessories start at 50.
     */
    /*
     * A Russian page says it in Russian (owner, 2026-11-16: the node carried the English sentence,
     * seen live on /ru/contact). ⚠️ NO `inLanguage`: schema.org's Organization has no such property
     * (it is on CreativeWork, WebPage, WebSite and the like, where the Russian pages set it).
     */
    description:
      locale === 'ru'
        ? ORGANIZATION_DESCRIPTION_RU
        : `${SITE_NAME} is a ${WHAT_WE_ARE}. Teamwear, activewear, casual wear and outerwear, made to order ` +
          `from ${STANDARD_MINIMUM} pieces per style (${FIRST_ORDER_MINIMUM}-piece first-order test run), and ` +
          `soccer balls and sports accessories from ${FIRST_ORDER_MINIMUM} pieces per style, with capacity for ${MONTHLY_CAPACITY} pieces a month. A 3D reference a customer ` +
          'can turn and inspect before a sample is cut is available on request.',
    /*
     * How RUN APPAREL and DURUS INDUSTRIES relate, in the sentence the pages say (`RELATIONSHIP`;
     * owner's plan, 2026-12-06: Claude had called RUN "a division of Durus Industries"). schema.org
     * V30.1 has no sister-company property for an organisation; this one is "a short description of
     * the item used to disambiguate from other, similar items". Google's Organization guide
     * (updated 2026-09-08) does not read it; any other program gets the page's own words.
     */
    disambiguatingDescription: locale === 'ru' ? RELATIONSHIP_RU : RELATIONSHIP,
    numberOfEmployees: { '@type': 'QuantitativeValue', value: 200 },
    areaServed: locale === 'ru' ? AREA_SERVED_RU : 'Worldwide',
    // ⚠️ NO `parentOrganization` (removed 2026-11-04). It said DURUS INDUSTRIES, which is not RUN
    // APPAREL's holding company (`RELATIONSHIP` in companyFacts.ts), and schema.org defines it as "the
    // larger organization that this organization is a subOrganization of". The comment that added
    // it said Google's Organization guide recommends it; that guide (updated 2026-09-08) never
    // names the property. schema.org has no sister-company property, so the relationship is
    // stated in words only. `structuredData.test.ts` refuses it coming back.
    ...(sameAs.length > 0 ? { sameAs } : {}),
  }
}

/**
 * The website itself, on the home page only (audit FI-10).
 *
 * Search engines read a `WebSite` node on the home page when choosing the site name to show
 * in results; without one they guess from the title, which here carries a strapline as well
 * as the name. Measured live 2026-09-16: the site emitted Organization only. `publisher`
 * points at the Organization node by `@id` rather than declaring a second company.
 * No `SearchAction`: the site has no search.
 */
export function websiteJsonLd(settings: PublicSiteSettings, locale: Locale = 'en') {
  const ru = locale === 'ru'
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': ru ? `${SITE_ORIGIN}/ru#website` : `${SITE_ORIGIN}/#website`,
    // "RUN APPAREL", as the home page's <title> and og:site_name say it. Until 2026-10-08 this
    // was the CMS company name, "RUN APPAREL (PVT) LTD", so the three disagreed; Google's
    // site-name guide (updated 2025-12-10) reads them together and prefers the short name.
    name: SITE_NAME,
    ...alternateNames(settings),
    url: ru ? `${SITE_ORIGIN}/ru` : `${SITE_ORIGIN}/`,
    inLanguage: locale,
    publisher: { '@id': `${SITE_ORIGIN}/#organization` },
  }
}

/**
 * The gallery, as an ordered list of garments.
 *
 * ⚠️ EACH ITEM'S URL POINTS AT THE VIEWER HOST, not at this one. That is where the
 * garment actually is; claiming these URLs on wear-run.help would advertise pages this
 * site does not serve. Same reason sitemap.ts lists three pages and no garments.
 *
 * Deliberately NOT `Product` schema. A Product without price or availability is an
 * incomplete claim, and this is a B2B reference catalogue with no prices anywhere — the
 * viewer's e2e suite asserts the absence of retail language. `ItemList` describes what
 * this page IS: a list of references.
 */
export function productListJsonLd(
  products: ProductCard[],
  name = 'RUN APPAREL 3D garment references',
  locale: Locale = 'en',
  pagePath?: string,
) {
  const ru = locale === 'ru'
  const pageUrl = pagePath ? `${SITE_ORIGIN}${ru ? ruPath(pagePath) : pagePath}` : undefined
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    ...(pageUrl ? { mainEntityOfPage: { '@id': `${pageUrl}#page` } } : {}),
    numberOfItems: products.length,
    itemListElement: products.map((product, index) => {
      const ruType = ru && product.garmentType ? GARMENT_TYPE_RU[product.garmentType] : undefined
      return {
        '@type': 'ListItem',
        position: index + 1,
        name: ruType ? `${product.productName} — ${ruType}` : product.productName,
        url: `${garmentPagesFor(locale)}/${product.slug}/${product.defaultColourSlug}`,
      }
    }),
  }
}

/**
 * Where a buyer page sits in the site: Home, then the page (2026-09-30).
 *
 * Two levels, because that is the truth: the page is reached from the home page's family
 * cards, not from inside `/products`. A search result shows this trail in place of the raw
 * address.
 */
export function breadcrumbJsonLd(page: { title: string; path: string }, locale: Locale = 'en') {
  // A Russian page's trail is Russian, on its /ru addresses (Russian section, 2026-11-15).
  if (locale === 'ru') {
    return {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Главная', item: `${SITE_ORIGIN}/ru` },
        {
          '@type': 'ListItem',
          position: 2,
          name: page.title,
          item: `${SITE_ORIGIN}${ruPath(page.path)}`,
        },
      ],
    }
  }
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: page.title, item: `${SITE_ORIGIN}${page.path}` },
    ],
  }
}

/** Where a guide sits: Home, then Guides, then the guide. */
export function guideBreadcrumbJsonLd(
  guide: { title: string; path: string },
  locale: Locale = 'en',
) {
  // A Russian guide's trail is Russian, on its /ru addresses (Russian section, 2026-11-15).
  if (locale === 'ru') {
    return {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Главная', item: `${SITE_ORIGIN}/ru` },
        { '@type': 'ListItem', position: 2, name: 'Руководства', item: `${SITE_ORIGIN}/ru/guides` },
        {
          '@type': 'ListItem',
          position: 3,
          name: guide.title,
          item: `${SITE_ORIGIN}${ruPath(guide.path)}`,
        },
      ],
    }
  }
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Guides', item: `${SITE_ORIGIN}/guides` },
      { '@type': 'ListItem', position: 3, name: guide.title, item: `${SITE_ORIGIN}${guide.path}` },
    ],
  }
}

/**
 * A breadcrumb trail of any depth: Home, then each step; the last step is the page itself.
 * Replaces nothing: `breadcrumbJsonLd` and `guideBreadcrumbJsonLd` stay for the pages that use
 * them. The trail must match the visible breadcrumb on the page.
 */
export function breadcrumbTrailJsonLd(
  trail: ReadonlyArray<{ name: string; path: string }>,
  locale: Locale = 'en',
) {
  // A Russian trail starts at «Главная» and every step is on its /ru address (2026-11-15).
  if (locale === 'ru') {
    const ruSteps = [{ name: 'Главная', path: '/' }, ...trail]
    return {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: ruSteps.map((step, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: step.name,
        item: `${SITE_ORIGIN}${ruPath(step.path)}`,
      })),
    }
  }
  const steps = [{ name: 'Home', path: '/' }, ...trail]
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: steps.map((step, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: step.name,
      item: step.path === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${step.path}`,
    })),
  }
}

/**
 * The questions a buyer page answers, as data.
 *
 * ⚠️ ONLY QUESTIONS THE PAGE SHOWS, WORD FOR WORD. Google treats question data that the
 * visible page does not carry as spam, so the page and this block are built from the ONE
 * list (`familyPages.ts`) and cannot differ. It earns no special result box for a site like
 * this one (Google limited those in 2023); it is here because an AI answer is assembled
 * from exactly this shape.
 */
export function faqJsonLd(
  questions: ReadonlyArray<{ question: string; answer: string }>,
  locale: Locale = 'en',
  pagePath?: string,
) {
  const pageUrl = pagePath
    ? `${SITE_ORIGIN}${locale === 'ru' ? ruPath(pagePath) : pagePath}`
    : undefined
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage: locale,
    ...(pageUrl
      ? {
          isPartOf: { '@id': `${pageUrl}#page` },
          about: { '@id': `${SITE_ORIGIN}/#organization` },
        }
      : {}),
    mainEntity: questions.map((entry) => ({
      '@type': 'Question',
      name: entry.question,
      acceptedAnswer: { '@type': 'Answer', text: entry.answer },
    })),
  }
}

/**
 * The Journal, as every post names what it is part of. Self-contained for `websiteRef`'s reason: the
 * full node is on /journal alone, so a bare `@id` left each post pointing at nothing (24 Dec 2026).
 */
const JOURNAL_REF = {
  '@type': 'Blog',
  '@id': `${SITE_ORIGIN}/journal#blog`,
  name: 'RUN APPAREL Journal',
  url: `${SITE_ORIGIN}/journal`,
} as const

/** The Journal as a blog: its newest posts by address (PLAN.md E2). */
/**
 * On the Russian hub (2026-11-15) the node is the Russian page: its own address and name, in
 * Russian, listing the posts, which are English (`inLanguage: 'en'` on each). Until the language
 * audit of that day the Russian hub described the English one.
 */
export function blogJsonLd(
  posts: ReadonlyArray<{ path: string; headline: string }>,
  ru?: { name: string },
) {
  const path = ru ? ruPath('/journal') : '/journal'
  return {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    '@id': `${SITE_ORIGIN}${path}#blog`,
    name: ru ? ru.name : JOURNAL_REF.name,
    url: `${SITE_ORIGIN}${path}`,
    inLanguage: ru ? 'ru' : 'en',
    publisher: { '@id': `${SITE_ORIGIN}/#organization` },
    blogPost: posts.map((post) => ({
      '@type': 'BlogPosting',
      headline: post.headline,
      url: `${SITE_ORIGIN}${post.path}`,
      inLanguage: 'en',
    })),
  }
}

export type ArticleAuthorInput = {
  '@id'?: string | null
  name: string
  url?: string | null
  jobTitle?: string | null
  worksFor?: { readonly '@id': string } | null
  sameAs?: readonly string[]
}

type ArticleInput = {
  path: string
  headline: string
  description: string
  /** The page's own short answer, where it has one (a guide's "In short"). */
  abstract?: string
  /** The share picture; null when the post has none a visitor can load, and then none is stated. */
  image: { url: string; width: number; height: number } | null
  datePublished: string
  dateModified: string
  inLanguage?: Locale
  author: ArticleAuthorInput | null
}

/**
 * Resolves a CMS Journal post author against canonical `AUTHORS` entries so known team authors
 * (such as M. Hateem Jamshaid) link to their canonical `@id`, profile `url`, `jobTitle`, and
 * `worksFor` Organization node. Authors not in `AUTHORS` keep their post `name`, `role` (as
 * `jobTitle`), and `url` without fabricating an `/about` anchor `@id`.
 */
export function journalAuthorJsonLdInput(
  author: {
    readonly name: string
    readonly role?: string | null
    readonly url?: string | null
  } | null,
): ArticleAuthorInput | null {
  if (!author) return null
  const normalized = author.name.trim().toLowerCase()
  const known = Object.values(AUTHORS).find(
    (entry): entry is Extract<(typeof AUTHORS)[keyof typeof AUTHORS], { kind: 'person' }> =>
      entry.kind === 'person' && entry.name.trim().toLowerCase() === normalized,
  )
  if (known) {
    const profileUrl = `${SITE_ORIGIN}${authorProfilePath(known, 'en')}`
    const sameAs: string[] = []
    if ('sameAs' in known && Array.isArray(known.sameAs)) {
      for (const href of known.sameAs) {
        if (href.startsWith('https://') && !sameAs.includes(href)) sameAs.push(href)
      }
    }
    if (author.url?.startsWith('https://') && !sameAs.includes(author.url)) {
      sameAs.push(author.url)
    }
    return {
      '@id': `${SITE_ORIGIN}${known.path}`,
      name: known.name,
      jobTitle: known.jobTitle,
      url: profileUrl,
      worksFor: { '@id': `${SITE_ORIGIN}/#organization` },
      ...(sameAs.length > 0 ? { sameAs } : {}),
    }
  }
  const role = author.role?.trim() || undefined
  return {
    name: author.name,
    ...(role ? { jobTitle: role } : {}),
    ...(author.url ? { url: author.url } : {}),
  }
}

/**
 * One article's data (Google's Article guide, updated 2026-09-08: headline, image,
 * datePublished, dateModified, author with name and url). A piece with no named author is the
 * company's, by its `@id`, so it is not a second, unrelated company.
 */
function articleData(type: 'BlogPosting' | 'Article', article: ArticleInput) {
  const url = `${SITE_ORIGIN}${article.path}`
  return {
    '@context': 'https://schema.org',
    '@type': type,
    '@id': `${url}#article`,
    mainEntityOfPage: url,
    headline: article.headline,
    description: article.description,
    ...(article.abstract ? { abstract: article.abstract } : {}),
    inLanguage: article.inLanguage ?? 'en',
    ...(article.image
      ? {
          image: [
            {
              '@type': 'ImageObject',
              url: article.image.url,
              width: article.image.width,
              height: article.image.height,
            },
          ],
        }
      : {}),
    datePublished: article.datePublished,
    dateModified: article.dateModified,
    author: article.author
      ? {
          '@type': 'Person',
          ...(article.author['@id'] ? { '@id': article.author['@id'] } : {}),
          name: article.author.name,
          ...(article.author.jobTitle ? { jobTitle: article.author.jobTitle } : {}),
          ...(article.author.url ? { url: article.author.url } : {}),
          ...(article.author.worksFor ? { worksFor: article.author.worksFor } : {}),
          ...(article.author.sameAs && article.author.sameAs.length > 0
            ? { sameAs: [...article.author.sameAs] }
            : {}),
        }
      : {
          '@type': 'Organization',
          '@id': `${SITE_ORIGIN}/#organization`,
          // The Organization node's own name (2026-10-08): one `@id`, one name.
          name: SITE_NAME,
          url: SITE_ORIGIN,
        },
    publisher: { '@id': `${SITE_ORIGIN}/#organization` },
  }
}

/** One Journal post, part of the Journal's Blog node. */
export function blogPostingJsonLd(post: ArticleInput) {
  return { ...articleData('BlogPosting', post), isPartOf: JOURNAL_REF }
}

/** One case study (Task 5.3): the post's shape as an `Article`, part of no blog. */
export function articleJsonLd(article: ArticleInput) {
  return articleData('Article', article)
}

function authorJobTitle(jobTitle: string, locale: Locale): string {
  if (locale === 'en') return jobTitle
  const localized = AUTHOR_JOB_TITLES_RU[jobTitle]
  if (!localized) {
    throw new Error(`bylines.ru.ts: no Russian for the author job title "${jobTitle}"`)
  }
  return localized
}

/**
 * A buyer guide as an `Article` (findability audit, 2026-10-08), from the facts its byline prints
 * (`bylines.ts`): first published, last changed, and who wrote it. Google's Article guide (updated
 * 2026-09-08) puts only a name in `author.name` and a job in `jobTitle`; a byline that is a role
 * ("Merchandiser, RUN APPAREL") names no person, so that guide's author is the company itself.
 * The picture is the guide's own share card.
 */
export function guideArticleJsonLd(
  guide: { path: string; title: string; metaTitle?: string; description: string; answer: string },
  locale: Locale = 'en',
) {
  // The byline is keyed by the English path; `locale` selects its English or Russian modified date.
  const byline = bylineFor(guide.path, locale)
  return articleJsonLd({
    path: locale === 'ru' ? ruPath(guide.path) : guide.path,
    headline: metaTitleOf(guide),
    description: guide.description,
    // The guide's own "In short", as the page prints it (D69).
    abstract: guide.answer,
    inLanguage: locale,
    image: {
      url: shareImageUrl(shareCardFor(guide.path, locale), SITE_ORIGIN),
      width: SHARE_IMAGE.width,
      height: SHARE_IMAGE.height,
    },
    datePublished: byline?.published ?? '',
    dateModified: byline?.changed.on ?? '',
    author:
      byline?.author.kind === 'person'
        ? {
            '@id': `${SITE_ORIGIN}${byline.author.path}`,
            name: byline.author.name,
            jobTitle: authorJobTitle(byline.author.jobTitle, locale),
            url: `${SITE_ORIGIN}${authorProfilePath(byline.author, locale)}`,
            worksFor: { '@id': `${SITE_ORIGIN}/#organization` },
            sameAs: byline.author.sameAs,
          }
        : null,
  })
}

/**
 * Named leadership profile on `/about` and `/ru/about`, aligned with the `author.@id` and
 * `author.url` emitted on buyer guides and Journal posts attributed to M. Hateem Jamshaid
 * (`AUTHORS.hateem`). `@id` stays canonical (`/about#m-hateem-jamshaid`) across locales while
 * `url` localizes to the page being rendered, linking back to the site-wide Organization node by
 * `@id` rather than declaring a second company.
 */
export function aboutPersonJsonLd(locale: Locale = 'en') {
  const person = AUTHORS.hateem
  const url = `${SITE_ORIGIN}${authorProfilePath(person, locale)}`
  const sameAs =
    'sameAs' in person && Array.isArray(person.sameAs)
      ? person.sameAs.filter((href) => href.startsWith('https://'))
      : []
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    '@id': `${SITE_ORIGIN}${person.path}`,
    name: person.name,
    jobTitle: authorJobTitle(person.jobTitle, locale),
    url,
    worksFor: { '@id': `${SITE_ORIGIN}/#organization` },
    ...(sameAs.length > 0 ? { sameAs } : {}),
  }
}

/**
 * Step-by-step ordered list or order-process steps inside a guide, as a `HowTo` node (2026-12-15,
 * top-guides upgrade; extended to `orderSteps` blocks). Returns `null` for guides without an
 * ordered `howTo` list block or an `orderSteps` block. Reads the section heading and step copy
 * directly from the guide and order-process data so structured data cannot drift from the page.
 */
export function guideHowToJsonLd(
  guide: {
    readonly path: string
    readonly description: string
    readonly sections: readonly {
      readonly heading: string
      readonly blocks: readonly GuideBlock[]
    }[]
  },
  locale: Locale = 'en',
) {
  let match: {
    heading: string
    steps: readonly { readonly name?: string; readonly text: string }[]
  } | null = null
  for (const section of guide.sections) {
    if (section.blocks.some((block) => block.kind === 'orderSteps')) {
      const phases = locale === 'ru' ? ORDER_PHASES_RU : ORDER_PHASES
      const steps = phases.flatMap((phase) =>
        phase.steps.map((step) => ({ name: step.title, text: step.body })),
      )
      if (steps.length > 0) {
        match = { heading: section.heading, steps }
        break
      }
    }
    const listBlock = section.blocks.find(
      (block): block is Extract<GuideBlock, { kind: 'list' }> =>
        block.kind === 'list' && block.ordered === true && block.howTo === true,
    )
    if (listBlock && listBlock.items.length > 0) {
      match = { heading: section.heading, steps: listBlock.items.map((text) => ({ text })) }
      break
    }
  }
  if (!match) return null
  const pageUrl = `${SITE_ORIGIN}${locale === 'ru' ? ruPath(guide.path) : guide.path}`
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    '@id': `${pageUrl}#howto`,
    name: match.heading,
    description: guide.description,
    url: pageUrl,
    step: match.steps.map((step, index) => ({
      '@type': 'HowToStep',
      position: index + 1,
      ...(step.name ? { name: step.name } : {}),
      text: step.text,
    })),
    publisher: { '@id': `${SITE_ORIGIN}/#organization` },
    isPartOf: { '@id': `${pageUrl}#article` },
    inLanguage: locale,
  }
}

const TOOL_COPY: Readonly<
  Record<
    GuideTool,
    { en: { heading: string; lead: string }; ru: { heading: string; lead: string } }
  >
> = {
  'gsm-converter': { en: GSM_WORDS, ru: GSM_WORDS_RU },
  'cbm-calculator': { en: CBM_WORDS, ru: CBM_WORDS_RU },
  'ball-size-lookup': { en: BALL_WORDS, ru: BALL_WORDS_RU },
  'yarn-count-converter': { en: YARN_WORDS, ru: YARN_WORDS_RU },
}

/**
 * Interactive calculator or lookup tool embedded in a guide, as a `WebApplication` node
 * (2026-12-12, GSC low-CTR guide audit). Returns `null` for guides without a `tool` block.
 * Reads the tool's visible heading and lead from `guideTools.ts` / `guideTools.ru.ts` so
 * structured data cannot drift from the rendered widget.
 */
export function guideToolJsonLd(
  guide: {
    readonly path: string
    readonly sections: readonly { readonly blocks: readonly GuideBlock[] }[]
  },
  locale: Locale = 'en',
) {
  const toolBlock = guide.sections
    .flatMap((section) => section.blocks)
    .find((block): block is { kind: 'tool'; tool: GuideTool } => block.kind === 'tool')
  if (!toolBlock) return null
  const words = TOOL_COPY[toolBlock.tool][locale]
  const pageUrl = `${SITE_ORIGIN}${locale === 'ru' ? ruPath(guide.path) : guide.path}`
  const toolUrl = `${pageUrl}#${toolBlock.tool}`
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    '@id': toolUrl,
    name: words.heading,
    description: words.lead,
    url: toolUrl,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any',
    isAccessibleForFree: true,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    publisher: { '@id': `${SITE_ORIGIN}/#organization` },
    isPartOf: { '@id': `${pageUrl}#article` },
    inLanguage: locale,
  }
}

const TEMPLATE_NAMES_RU: Readonly<Record<TemplateId, string>> = {
  'tech-pack': 'Шаблон техпакета',
  'size-chart': 'Шаблон размерной сетки и градации',
  'costing-sheet': 'Калькуляция себестоимости',
  'factory-checklist': 'Чек-лист проверки фабрики',
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/**
 * Free spreadsheet template offered on a guide, as a `DigitalDocument` node (2026-12-12, GSC
 * low-CTR guide audit; aligned with manual review on 2026-12-14). Returns `null` for guides
 * without a `download` block. Reads metadata and descriptions from `templateCatalog.ts` so file
 * names, template names, and email-after-review wording stay in sync with `templateRequest.ts`.
 * `isAccessibleForFree` is intentionally omitted because `#template-download` is a manual request
 * form, not a direct unauthenticated file download.
 */
export function guideTemplateJsonLd(
  guide: {
    readonly path: string
    readonly description: string
    readonly sections: readonly { readonly blocks: readonly GuideBlock[] }[]
  },
  locale: Locale = 'en',
) {
  const downloadBlock = guide.sections
    .flatMap((section) => section.blocks)
    .find((block): block is { kind: 'download'; template: TemplateId } => block.kind === 'download')
  if (!downloadBlock) return null
  const entry = TEMPLATE_CATALOG[downloadBlock.template]
  const pageUrl = `${SITE_ORIGIN}${locale === 'ru' ? ruPath(guide.path) : guide.path}`
  return {
    '@context': 'https://schema.org',
    '@type': 'DigitalDocument',
    '@id': `${pageUrl}#${downloadBlock.template}`,
    name: locale === 'ru' ? TEMPLATE_NAMES_RU[downloadBlock.template] : capitalized(entry.name),
    alternateName: entry.fileName,
    description: locale === 'ru' ? entry.descriptionRu : entry.description,
    url: `${pageUrl}#${TEMPLATE_FORM_ID}`,
    encodingFormat: XLSX_MIME,
    publisher: { '@id': `${SITE_ORIGIN}/#organization` },
    isPartOf: { '@id': `${pageUrl}#article` },
    inLanguage: locale,
  }
}

/**
 * The guides hub (`/guides` and `/ru/guides`), as a `CollectionPage` whose `mainEntity` is an
 * `ItemList` of every guide in displayed order. Matches `caseStudiesJsonLd` (`#page`, `publisher`
 * by `@id`, `inLanguage: 'ru'` on Russian) and `productListJsonLd` (`ItemList` with 1-indexed
 * `ListItem` entries).
 */
export function guidesCollectionJsonLd(
  page: { path: string; title: string; metaTitle?: string; description: string },
  guides: ReadonlyArray<{ path: string; title: string }>,
  locale: Locale = 'en',
) {
  const ru = locale === 'ru'
  const pagePath = ru ? ruPath(page.path) : page.path
  const url = `${SITE_ORIGIN}${pagePath}`
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${url}#page`,
    url,
    name: metaTitleOf(page),
    description: page.description,
    inLanguage: locale,
    publisher: { '@id': `${SITE_ORIGIN}/#organization` },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: guides.length,
      itemListElement: guides.map((guide, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: guide.title,
        url: `${SITE_ORIGIN}${ru ? ruPath(guide.path) : guide.path}`,
      })),
    },
  }
}

/**
 * The case-study hub once at least one is published (Part C): a CollectionPage of its articles.
 * With none, the hub carries `noindex` and no data at all (T5).
 */
/** As `blogJsonLd`: on the Russian hub, the Russian page, listing English case studies. */
export function caseStudiesJsonLd(
  studies: ReadonlyArray<{ path: string; headline: string }>,
  ru?: { name: string },
) {
  const path = ru ? ruPath('/case-studies') : '/case-studies'
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${SITE_ORIGIN}${path}#page`,
    url: `${SITE_ORIGIN}${path}`,
    name: ru ? ru.name : 'Case studies',
    inLanguage: ru ? 'ru' : 'en',
    publisher: { '@id': `${SITE_ORIGIN}/#organization` },
    hasPart: studies.map((study) => ({
      '@type': 'Article',
      headline: study.headline,
      url: `${SITE_ORIGIN}${study.path}`,
      inLanguage: 'en',
    })),
  }
}

/** The contact page, tied back to the organisation node rather than redescribing it. */
export function contactPageJsonLd(settings: PublicSiteSettings, locale: Locale = 'en') {
  return {
    '@context': 'https://schema.org',
    '@type': 'ContactPage',
    url: `${SITE_ORIGIN}${locale === 'ru' ? ruPath('/contact') : '/contact'}`,
    inLanguage: locale,
    mainEntity: {
      '@id': `${SITE_ORIGIN}/#organization`,
      '@type': 'Organization',
      name: SITE_NAME,
      email: settings.email,
    },
  }
}

/**
 * The glossary as a defined-term set (schema.org `DefinedTermSet`, read 2026-10-07): each term
 * with its visible definition and its anchor on /glossary, linked back with `inDefinedTermSet`.
 * Built from the list the page draws, so the two cannot differ.
 */
export function definedTermSetJsonLd(
  set: { name: string; path: string },
  terms: ReadonlyArray<{ id: string; name: string; definition: string }>,
  locale: Locale = 'en',
) {
  const url = `${SITE_ORIGIN}${locale === 'ru' ? ruPath(set.path) : set.path}`
  return {
    '@context': 'https://schema.org',
    '@type': 'DefinedTermSet',
    '@id': `${url}#terms`,
    name: set.name,
    url,
    inLanguage: locale,
    hasDefinedTerm: terms.map((term) => ({
      '@type': 'DefinedTerm',
      '@id': `${url}#${term.id}`,
      name: term.name,
      description: term.definition,
      url: `${url}#${term.id}`,
      inDefinedTermSet: `${url}#terms`,
    })),
  }
}

/*
 * The about-factory build (2026-10-09): the two new pages' own nodes. Both point at the
 * organization the layout's `organizationJsonLd` already emits on every page, by `@id` — never a
 * second Organization — and neither states a `foundingDate`: 1889 is the family's start in
 * manufacturing, not this legal entity's founding, and machine-readable form is the one place a
 * wrong claim travels furthest.
 */

/**
 * Self-contained `WebSite` reference for subpage `isPartOf` fields: `websiteJsonLd` runs on home
 * pages only (audit FI-10), so a bare `@id` on `/about` or `/inside-the-factory` leaves an
 * unresolved node.
 */
function websiteRef(locale: Locale) {
  const ru = locale === 'ru'
  return {
    '@type': 'WebSite',
    '@id': ru ? `${SITE_ORIGIN}/ru#website` : `${SITE_ORIGIN}/#website`,
    name: SITE_NAME,
    url: ru ? `${SITE_ORIGIN}/ru` : `${SITE_ORIGIN}/`,
  }
}

/** Generic WebPage anchor tying a utility or landing page to the WebSite and Organization. */
export function webPageJsonLd(
  page: { title: string; metaTitle?: string; description: string; path: string },
  locale: Locale = 'en',
  options?: { mainEntityFragment?: string },
) {
  const url = `${SITE_ORIGIN}${locale === 'ru' ? ruPath(page.path) : page.path}`
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${url}#page`,
    url,
    name: metaTitleOf(page),
    description: page.description,
    inLanguage: locale,
    isPartOf: websiteRef(locale),
    about: { '@id': `${SITE_ORIGIN}/#organization` },
    ...(options?.mainEntityFragment
      ? { mainEntity: { '@id': `${url}#${options.mainEntityFragment}` } }
      : {}),
  }
}

/**
 * Manufacturing service node for commercial buyer landing pages (`FamilyLanding`). Connects the
 * page's `#page` WebPage, FAQPage, and ItemList to the site-wide Organization without adding
 * `Product` or `Offer` markup (preserving D10/D38 price-free guardrails).
 */
export function serviceJsonLd(
  page: { title: string; metaTitle?: string; description: string; path: string },
  serviceType: string,
  locale: Locale = 'en',
) {
  const url = `${SITE_ORIGIN}${locale === 'ru' ? ruPath(page.path) : page.path}`
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    '@id': `${url}#service`,
    name: metaTitleOf(page),
    description: page.description,
    serviceType,
    url,
    // No `inLanguage`: schema.org has it on the page, not on a Service or an ItemList (its validator, 23 Dec 2026).
    provider: { '@id': `${SITE_ORIGIN}/#organization` },
    areaServed: locale === 'ru' ? AREA_SERVED_RU : 'Worldwide',
    mainEntityOfPage: { '@id': `${url}#page` },
  }
}

/** /about, as an `AboutPage` about the existing organization node. */
export function aboutPageJsonLd(
  page: { title: string; description: string; path: string },
  locale: Locale = 'en',
) {
  const url = `${SITE_ORIGIN}${locale === 'ru' ? ruPath(page.path) : page.path}`
  return {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    '@id': `${url}#page`,
    url,
    name: page.title,
    description: page.description,
    about: { '@id': `${SITE_ORIGIN}/#organization` },
    mainEntity: { '@id': `${SITE_ORIGIN}/#organization` },
    isPartOf: websiteRef(locale),
    inLanguage: locale,
  }
}

/** One photo the factory page shows, as an `ImageObject` whose description is its alt text. */
export type FactoryPagePhoto = {
  /** Root-relative, as the page's `<img>` names it. */
  readonly src: string
  readonly width: number
  readonly height: number
  readonly alt: string
}

/** /inside-the-factory, a `WebPage` about the organization with the photos it shows. */
export function factoryPageJsonLd(
  page: { title: string; description: string; path: string },
  photos: readonly FactoryPagePhoto[],
  locale: Locale = 'en',
) {
  const url = `${SITE_ORIGIN}${locale === 'ru' ? ruPath(page.path) : page.path}`
  const image = photos.map((photo) => ({
    '@type': 'ImageObject',
    url: `${SITE_ORIGIN}${photo.src}`,
    width: photo.width,
    height: photo.height,
    description: photo.alt,
  }))
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${url}#page`,
    url,
    name: page.title,
    description: page.description,
    about: { '@id': `${SITE_ORIGIN}/#organization` },
    ...(image.length > 0 ? { primaryImageOfPage: image[0], image } : {}),
    isPartOf: websiteRef(locale),
    inLanguage: locale,
  }
}

/**
 * The buyer-questions guide's counts as a Dataset (C7 draft, editorial call 4, owner approved as written
 * 2026-11-06). Google's Dataset page (read 2026-11-07): `description` 50 to 5,000 characters, `license`
 * a versioned URL, `temporalCoverage` an ISO 8601 interval, the file as a `DataDownload` with
 * `encodingFormat` and `contentUrl`. Name and description ARE the guide's, so the markup cannot drift
 * from the page. `temporalCoverage` is left out until the count day is known: a window with no end would
 * claim counts nobody has made yet (COUNT_DATE_ISO is owed with COUNT_DATE).
 */
export function buyerQuestionsDatasetJsonLd(
  guide: { path: string; title: string; description: string },
  window: { start: string; end: string | null },
  csvPath: string,
  locale: Locale = 'en',
) {
  const path = locale === 'ru' ? ruPath(guide.path) : guide.path
  return {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    '@id': `${SITE_ORIGIN}${path}#dataset`,
    name: guide.title,
    description: guide.description,
    url: `${SITE_ORIGIN}${path}`,
    inLanguage: locale,
    creator: { '@id': `${SITE_ORIGIN}/#organization` },
    license: 'https://creativecommons.org/licenses/by/4.0/',
    isAccessibleForFree: true,
    ...(window.end ? { temporalCoverage: `${window.start}/${window.end}` } : {}),
    distribution: [
      {
        '@type': 'DataDownload',
        encodingFormat: 'text/csv',
        contentUrl: `${SITE_ORIGIN}${csvPath}`,
      },
    ],
  }
}

/**
 * The long ORBX film as a VideoObject with its 12 steps as Clips (Google's video guide: key moments), or
 * null while the film has no YouTube address: a video nobody can fetch is not declared.
 */
export function ballFilmJsonLd(locale: Locale) {
  const id = BALL_FILM_YOUTUBE[locale]
  if (!id) return null
  const words = ballFilmWords(locale)
  const url = `${SITE_ORIGIN}${locale === 'ru' ? ruPath(BALL_FILM_PATH) : BALL_FILM_PATH}`
  return {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    '@id': `${url}#video`,
    name: words.title,
    description: words.description,
    inLanguage: locale,
    thumbnailUrl: [`${SITE_ORIGIN}${BALL_FILM_COVER[locale]}`],
    uploadDate: BALL_FILM_UPLOADED[locale],
    duration: BALL_FILM_DURATION,
    embedUrl: `${YOUTUBE_ORIGIN}/embed/${id}`,
    url,
    publisher: { '@id': `${SITE_ORIGIN}/#organization` },
    hasPart: words.steps.map(({ name }, index) => ({
      '@type': 'Clip',
      name,
      startOffset: Math.floor(BALL_FILM_STEPS[index] ?? 0),
      endOffset: Math.floor(BALL_FILM_STEPS[index + 1] ?? BALL_FILM_STEPS_END),
      url: `${url}?t=${Math.floor(BALL_FILM_STEPS[index] ?? 0)}`,
    })),
  }
}

/**
 * A film on its own watch page (`/videos/<ball>-360`, owner, 11 Dec 2026), as a VideoObject.
 *
 * Google's video guide (updated 2025-12-18) requires `name`, `thumbnailUrl` and `uploadDate`, and
 * recommends `contentUrl`, `description` and `duration`; all six are here, and every one is also on
 * the page: the title, the poster, the caption's length, the file the `<video>` plays. `contentUrl`
 * is the H.264 file, which every browser and crawler can decode (the AV1 file is the first source
 * only for the browsers that prefer it). `publisher` points at the site's Organization node, as the
 * articles do. Pure, like every builder here: `filmWatch.test.ts` checks the values.
 */
export function videoObjectJsonLd(
  video: {
    name: string
    description: string
    thumbnailUrl: string
    contentUrl: string
    uploadDate: string
    duration: string
    /** The English path of the watch page. */
    path: string
  },
  locale: Locale = 'en',
) {
  const ru = locale === 'ru'
  const path = ru ? ruPath(video.path) : video.path
  return {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    '@id': `${SITE_ORIGIN}${path}#video`,
    name: video.name,
    description: video.description,
    inLanguage: locale,
    thumbnailUrl: [video.thumbnailUrl],
    uploadDate: video.uploadDate,
    duration: video.duration,
    contentUrl: video.contentUrl,
    url: `${SITE_ORIGIN}${path}`,
    publisher: { '@id': `${SITE_ORIGIN}/#organization` },
  }
}
